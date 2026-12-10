import './loadEnv.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// ============================================================
// ดูข้อมูล Google Search Console ผ่าน API (service account, อ่านอย่างเดียว) — ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
//
//   node scripts/gsc.js summary [วัน=28]     # คลิก / การแสดงผล / CTR / อันดับเฉลี่ย รายสัปดาห์
//   node scripts/gsc.js queries [วัน=28]     # คำค้น 30 อันดับแรก
//   node scripts/gsc.js pages [วัน=28]       # หน้า 30 อันดับแรก
//   node scripts/gsc.js sitemaps             # sitemap ที่ส่ง + จำนวน URL / error
//   node scripts/gsc.js inspect <url>        # สถานะการจัดทำดัชนีของหน้านั้น
//   node scripts/gsc.js sample [จำนวน=20]    # สุ่มหน้าใน sitemap มาตรวจสถานะดัชนี (ประมาณสัดส่วนที่ติด)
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

const b64url = (x) => Buffer.from(x).toString('base64url');

async function token() {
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
      console.error('คำสั่ง: summary | queries | pages | sitemaps | inspect <url> | sample [n]');
      process.exitCode = 1;
  }
}

main().catch((err) => { console.error('❌', err.message); process.exitCode = 1; });
