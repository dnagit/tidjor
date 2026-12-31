import './loadEnv.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// ============================================================
// ดูข้อมูล Google Search Console ผ่าน API (service account, อ่านอย่างเดียว) — ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
//
//   node scripts/gsc.js sites                # property ที่เข้าถึงได้
//   node scripts/gsc.js summary [วัน=28]     # คลิก / การแสดงผล / CTR / อันดับเฉลี่ย รายสัปดาห์
//   node scripts/gsc.js daily [วัน=28]       # รายวัน
//   node scripts/gsc.js queries [วัน=28]     # คำค้น 30 อันดับแรก
//   node scripts/gsc.js pages [วัน=28]       # หน้า 30 อันดับแรก
//   node scripts/gsc.js ideas                # ไอเดียคอนเทนต์: คำค้นมาแรง 7 วัน + คนเห็นเยอะแต่คลิกน้อย (อันดับ 4-20)
//   node scripts/gsc.js sitemaps             # sitemap ที่ส่ง + จำนวน URL / error
//   node scripts/gsc.js inspect <url>        # สถานะการจัดทำดัชนีของหน้านั้น
//   node scripts/gsc.js sample [จำนวน=20]    # สุ่มหน้าใน sitemap มาตรวจสถานะดัชนี (ประมาณสัดส่วนที่ติด)
//
// การเข้าสู่ระบบ (เลือกอย่างใดอย่างหนึ่ง):
//   ก) บัญชี Google ของเจ้าของเว็บ (OAuth) — วาง gsc-oauth-client.json (OAuth client แบบ Desktop app) แล้วรัน
//        node scripts/gsc.js login    → เปิดลิงก์ที่ได้ในเบราว์เซอร์ กดอนุญาต → เก็บ gsc-token.json (ห้าม commit)
//   ข) service account — วาง gsc-key.json และเพิ่มอีเมล service account เป็นผู้ใช้ใน Search Console
//
// env:
//   GSC_KEY_FILE=./gsc-key.json         # ไฟล์ key ของ service account (ห้าม commit)
//   GSC_SITE=sc-domain:tid-jor.com      # หรือ https://tid-jor.com/ ถ้าเพิ่ม property แบบ URL prefix
// ============================================================

const here = path.dirname(fileURLToPath(import.meta.url));
const KEY_FILE = path.resolve(here, '..', process.env.GSC_KEY_FILE || 'gsc-key.json');
const SITE = process.env.GSC_SITE || 'sc-domain:tid-jor.com';
const SITE_URL = process.env.SITE_URL || 'https://tid-jor.com';
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';

const CLIENT_FILE = path.resolve(here, '..', 'gsc-oauth-client.json');
const TOKEN_FILE = path.resolve(here, '..', 'gsc-token.json');
const LOGIN_PORT = Number(process.env.GSC_LOGIN_PORT || 53682);
const b64url = (x) => Buffer.from(x).toString('base64url');

function oauthClient() {
  if (!fs.existsSync(CLIENT_FILE)) throw new Error(`ไม่พบ ${CLIENT_FILE} (ดาวน์โหลด OAuth client แบบ Desktop app จาก Google Cloud)`);
  const j = JSON.parse(fs.readFileSync(CLIENT_FILE, 'utf8'));
  return j.installed || j.web;
}

// ล็อกอินด้วยบัญชี Google ครั้งเดียว → เก็บ refresh token (อ่านอย่างเดียว)
async function login() {
  const c = oauthClient();
  const redirect = `http://127.0.0.1:${LOGIN_PORT}`;
  const verifier = crypto.randomBytes(32).toString('base64url');
  const state = crypto.randomBytes(8).toString('hex');
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: c.client_id, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', state,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  })}`;
  console.log(`เปิดลิงก์นี้ในเบราว์เซอร์ที่ล็อกอินบัญชีเจ้าของ Search Console แล้วกดอนุญาต:\n\n${url}\n`);
  const http = await import('http');
  const code = await new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const q = new URL(req.url, redirect).searchParams;
      if (!q.get('code') && !q.get('error')) { res.end(); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(q.get('code') ? '<h2>เชื่อมต่อสำเร็จ ปิดหน้านี้ได้เลย</h2>' : `<h2>ไม่สำเร็จ: ${q.get('error')}</h2>`);
      srv.close();
      if (q.get('state') !== state) reject(new Error('state ไม่ตรง'));
      else if (q.get('error')) reject(new Error(q.get('error')));
      else resolve(q.get('code'));
    }).listen(LOGIN_PORT, '127.0.0.1');
    setTimeout(() => { srv.close(); reject(new Error('หมดเวลา (20 นาที)')); }, 1200000).unref();
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: c.client_id, client_secret: c.client_secret || '', redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier }),
  });
  const j = await res.json();
  if (!j.refresh_token) throw new Error(`ขอ token ไม่สำเร็จ: ${j.error_description || j.error || 'ไม่มี refresh_token'}`);
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ refresh_token: j.refresh_token }), { mode: 0o600 });
  console.log(`✅ บันทึก ${TOKEN_FILE} แล้ว — ลอง node scripts/gsc.js sites`);
}

async function token() {
  if (fs.existsSync(TOKEN_FILE)) {
    const c = oauthClient();
    const { refresh_token } = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ refresh_token, client_id: c.client_id, client_secret: c.client_secret || '', grant_type: 'refresh_token' }),
    });
    const j = await res.json();
    if (!j.access_token) throw new Error(`token หมดอายุหรือถูกยกเลิก (${j.error}) → รัน node scripts/gsc.js login ใหม่`);
    return j.access_token;
  }
  return serviceAccountToken();
}

async function serviceAccountToken() {
  if (!fs.existsSync(KEY_FILE)) throw new Error(`ไม่พบไฟล์ key: ${KEY_FILE}`);
  const key = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: key.token_uri, iat: now, exp: now + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(key.private_key, 'base64url');
  const res = await fetch(key.token_uri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }),
  });
  const j = await res.json();
  if (!j.access_token) throw new Error(`ขอ token ไม่สำเร็จ: ${JSON.stringify(j)}`);
  return j.access_token;
}

let tk;
async function api(method, url, body) {
  tk ||= await token();
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${tk}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = j.error?.message || res.statusText;
    if (res.status === 403) throw new Error(`${msg}\n→ เพิ่มอีเมล service account เป็นผู้ใช้ใน Search Console (property ${SITE}) แล้วหรือยัง?`);
    throw new Error(msg);
  }
  return j;
}

const site = encodeURIComponent(SITE);
const ymd = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const n = (x) => Math.round(x).toLocaleString('en-US');
const pct = (x) => `${(x * 100).toFixed(1)}%`;

function query(days, dimensions, rowLimit = 30) {
  // ข้อมูล Search Console ช้ากว่าจริง ~2-3 วัน
  return api('POST', `https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`, {
    startDate: ymd(days + 2), endDate: ymd(2), dimensions, rowLimit, dataState: 'all',
  });
}

function table(rows, label) {
  if (!rows?.length) { console.log('(ยังไม่มีข้อมูล)'); return; }
  console.log(`คลิก\tแสดงผล\tCTR\tอันดับ\t${label}`);
  for (const r of rows) console.log(`${n(r.clicks)}\t${n(r.impressions)}\t${pct(r.ctr)}\t${r.position.toFixed(1)}\t${r.keys.join(' ')}`);
}

async function inspect(url) {
  const j = await api('POST', 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { inspectionUrl: url, siteUrl: SITE });
  const r = j.inspectionResult?.indexStatusResult || {};
  return { url, verdict: r.verdict, coverage: r.coverageState, lastCrawl: r.lastCrawlTime?.slice(0, 10) || '-', canonical: r.googleCanonical };
}

async function main() {
  const [, , cmd = 'summary', arg] = process.argv;
  const days = Number(arg) || 28;
  switch (cmd) {
    case 'login':
      await login();
      break;
    case 'sites': {
      const j = await api('GET', 'https://www.googleapis.com/webmasters/v3/sites');
      for (const x of j.siteEntry || []) console.log(`${x.siteUrl}\t${x.permissionLevel}`);
      if (!j.siteEntry?.length) console.log('(ไม่เห็น property ไหนเลย)');
      break;
    }
    case 'summary': {
      const j = await query(Math.max(days, 90), ['date'], 1000);
      const weeks = new Map();
      for (const r of j.rows || []) {
        const d = new Date(r.keys[0]);
        const mon = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
        const w = weeks.get(mon) || { clicks: 0, impressions: 0, pos: 0 };
        w.clicks += r.clicks; w.impressions += r.impressions; w.pos += r.position * r.impressions;
        weeks.set(mon, w);
      }
      console.log(`${SITE} — รายสัปดาห์ (เริ่มวันจันทร์)\nสัปดาห์\t\tคลิก\tแสดงผล\tCTR\tอันดับเฉลี่ย`);
      for (const [k, w] of [...weeks].sort()) {
        console.log(`${k}\t${n(w.clicks)}\t${n(w.impressions)}\t${pct(w.impressions ? w.clicks / w.impressions : 0)}\t${w.impressions ? (w.pos / w.impressions).toFixed(1) : '-'}`);
      }
      break;
    }
    case 'drop': {
      // หน้าที่การแสดงผลหายไปมากที่สุด: ช่วง A (from..mid) เทียบช่วง B (mid..to) + สถานะหน้าปัจจุบัน (HTTP / robots)
      const [, , , from, mid, to] = process.argv;
      const get = (a, b) => api('POST', `https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`,
        { startDate: a, endDate: b, dimensions: ['page'], rowLimit: 5000, dataState: 'all' });
      const dayDiff = (a, b) => (new Date(b) - new Date(a)) / 864e5 + 1;
      const midPrev = new Date(new Date(mid) - 864e5).toISOString().slice(0, 10);
      const [A, B] = await Promise.all([get(from, midPrev), get(mid, to)]);
      const da = dayDiff(from, midPrev); const db = dayDiff(mid, to);
      const bMap = new Map((B.rows || []).map((r) => [r.keys[0], r.impressions / db]));
      const bClick = new Map((B.rows || []).map((r) => [r.keys[0], r.clicks / db]));
      const rows = (A.rows || []).map((r) => ({ url: r.keys[0], a: r.impressions / da, b: bMap.get(r.keys[0]) || 0, ca: r.clicks / da, cb: bClick.get(r.keys[0]) || 0 }))
        .sort((x, y) => (process.env.SORT === 'clicks' ? (y.ca - y.cb) - (x.ca - x.cb) : (y.a - y.b) - (x.a - x.b)));
      const sum = (f) => rows.reduce((t, r) => t + f(r), 0);
      console.log(`การแสดงผลเฉลี่ย/วัน: ช่วงแรก ${n(sum((r) => r.a))} → ช่วงหลัง ${n([...bMap.values()].reduce((t, v) => t + v, 0))} (หน้าในช่วงแรก ${rows.length}, ช่วงหลัง ${bMap.size})`);
      const kinds = {};
      for (const r of rows) { const k = r.url.replace(/^https?:\/\/[^/]+/, '').split('/')[1] || 'home'; kinds[k] = kinds[k] || { a: 0, b: 0, ca: 0, cb: 0 }; kinds[k].a += r.a; kinds[k].b += r.b; kinds[k].ca += r.ca; kinds[k].cb += r.cb; }
      console.log('แยกตามประเภทหน้า (ต่อวัน):', Object.entries(kinds).sort((x, y) => y[1].a - x[1].a).map(([k, v]) => `${k} แสดงผล ${n(v.a)}→${n(v.b)} คลิก ${v.ca.toFixed(1)}→${v.cb.toFixed(1)}`).join(' · '));
      console.log('\nแสดงผล/วัน ก่อน→หลัง\tHTTP\trobots\tหน้า');
      for (const r of rows.filter((x) => !process.env.ONLY || x.url.includes(process.env.ONLY)).slice(0, Number(process.env.TOP || 40))) {
        const res = await fetch(r.url, { redirect: 'manual' }).catch(() => null);
        const html = res && res.status === 200 ? await res.text() : '';
        const robots = (html.match(/<meta name="robots" content="([^"]*)"/) || [])[1] || '-';
        console.log(`${n(r.a)}→${n(r.b)} (คลิก ${r.ca.toFixed(1)}→${r.cb.toFixed(1)})\t${res?.status || 'ERR'}\t${robots}\t${r.url}`);
      }
      break;
    }
    case 'ideas': {
      // ไอเดียคอนเทนต์: (1) คำค้นที่มาแรง 7 วันล่าสุด เทียบ 7 วันก่อนหน้า (2) คำค้นที่คนเห็นเยอะแต่คลิกน้อย อันดับ 4-20 (ต่อยอดหน้าเดิม)
      const range = (from, to) => api('POST', `https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`,
        { startDate: ymd(from), endDate: ymd(to), dimensions: ['query'], rowLimit: 5000, dataState: 'all' });
      const [now, prev, month] = await Promise.all([
        range(9, 2), range(16, 9),
        api('POST', `https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`,
          { startDate: ymd(30), endDate: ymd(2), dimensions: ['query', 'page'], rowLimit: 5000, dataState: 'all' }),
      ]);
      const before = new Map((prev.rows || []).map((r) => [r.keys[0], r.impressions]));
      const rising = (now.rows || []).map((r) => ({ q: r.keys[0], now: r.impressions, was: before.get(r.keys[0]) || 0, pos: r.position, clicks: r.clicks }))
        .filter((r) => r.now >= Number(process.env.MIN || 15) && r.now >= r.was * 2)
        .sort((a, b) => (b.now - b.was) - (a.now - a.was)).slice(0, Number(process.env.TOP || 25));
      console.log('🔥 คำค้นมาแรง (แสดงผล 7 วันล่าสุด เทียบ 7 วันก่อน)');
      console.log('ก่อน→ตอนนี้	คลิก	อันดับ	คำค้น');
      for (const r of rising) console.log(`${n(r.was)}→${n(r.now)}	${n(r.clicks)}	${r.pos.toFixed(1)}	${r.q}`);
      const chance = (month.rows || []).filter((r) => r.impressions >= Number(process.env.MIN_IMP || 50) && r.position >= 4 && r.position <= 20 && r.ctr < 0.05)
        .sort((a, b) => b.impressions - a.impressions).slice(0, Number(process.env.TOP || 25));
      console.log('\n📈 คนเห็นเยอะแต่คลิกน้อย อันดับ 4-20 (30 วัน) — ปรับ/ต่อยอดหน้าเดิมให้ขึ้นหน้าแรก');
      console.log('แสดงผล	คลิก	อันดับ	คำค้น	หน้า');
      for (const r of chance) console.log(`${n(r.impressions)}	${n(r.clicks)}	${r.position.toFixed(1)}	${r.keys[0]}	${r.keys[1].replace(/^https?:\/\/[^/]+/, '')}`);
      break;
    }
    case 'daily': {
      const j = await query(days, ['date'], 1000);
      console.log('วันที่\tคลิก\tแสดงผล\tอันดับ');
      for (const r of j.rows || []) console.log(`${r.keys[0]}\t${n(r.clicks)}\t${n(r.impressions)}\t${r.position.toFixed(1)}`);
      break;
    }
    case 'queries':
      console.log(`คำค้น ${days} วันล่าสุด`); table((await query(days, ['query'])).rows, 'คำค้น'); break;
    case 'pages':
      console.log(`หน้า ${days} วันล่าสุด`); table((await query(days, ['page'])).rows, 'หน้า'); break;
    case 'sitemaps': {
      const j = await api('GET', `https://www.googleapis.com/webmasters/v3/sites/${site}/sitemaps`);
      for (const s of j.sitemap || []) {
        const c = (s.contents || []).map((x) => `${x.type}: ส่ง ${x.submitted}`).join(', ');
        console.log(`${s.path}\tอ่านล่าสุด ${s.lastDownloaded?.slice(0, 10) || '-'}\t${c}\terror ${s.errors || 0} warning ${s.warnings || 0}`);
      }
      break;
    }
    case 'inspect': {
      if (!arg) throw new Error('ใส่ URL ด้วย เช่น node scripts/gsc.js inspect https://tid-jor.com/');
      console.log(await inspect(arg));
      break;
    }
    case 'sample': {
      const xml = await (await fetch(`${SITE_URL}/sitemap.xml`)).text();
      const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      const pick = urls.sort(() => Math.random() - 0.5).slice(0, Number(arg) || 20);
      const count = {};
      for (const u of pick) {
        const r = await inspect(u).catch((e) => ({ url: u, coverage: `ERROR ${e.message}` }));
        count[r.coverage] = (count[r.coverage] || 0) + 1;
        console.log(`${r.coverage}\t${r.lastCrawl}\t${u}`);
      }
      console.log(`\nสรุป (สุ่ม ${pick.length} จาก ${urls.length} หน้าใน sitemap):`);
      for (const [k, v] of Object.entries(count).sort((a, b) => b[1] - a[1])) console.log(`  ${v}\t${k}`);
      break;
    }
    default:
      console.error('คำสั่ง: login | sites | summary | daily [วัน] | queries | pages | sitemaps | inspect <url> | sample [n]');
      process.exitCode = 1;
  }
}

main().catch((err) => { console.error('❌', err.message); process.exitCode = 1; });
