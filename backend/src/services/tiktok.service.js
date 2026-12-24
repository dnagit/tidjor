import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import prisma from '../config/prisma.js';
import { writeJson } from './claude.js';
import { download, driveConfigured, listFolder, readText } from './gdrive.service.js';
import { searchMovies } from './search.service.js';

// ============================================================
// คลิป TikTok อัตโนมัติจาก Google Drive (คลิปที่ทีมทำเองเท่านั้น)
//   1) วางคลิป (.mp4 / .mov / .webm) ในโฟลเดอร์ Drive ที่แชร์ให้ service account
//      ตั้งชื่อไฟล์ให้บอกเนื้อหา เช่น "รีวิว Dune Part Three ไม่สปอย.mp4"
//      อยากบอกรายละเอียดเพิ่ม → วางไฟล์ .txt ชื่อเดียวกัน (เช่น "รีวิว Dune Part Three ไม่สปอย.txt")
//   2) ระบบตรวจโฟลเดอร์ → AI เขียนแคปชัน + แฮชแท็ก (แก้ได้ในหน้า /admin/social)
//   3) ส่งเข้า TikTok
//        inbox  (ค่าเริ่มต้น) = เข้ากล่องร่างในแอป TikTok → กดโพสต์เอง (วางแคปชันที่คัดลอกจากหลังบ้าน)
//        direct = โพสต์ทันทีพร้อมแคปชัน (แอปต้องผ่านการตรวจ Content Posting API ของ TikTok ก่อน
//                 ไม่งั้นโพสต์ได้แค่บัญชีส่วนตัว)
//
// env:
//   TIKTOK_CLIENT_KEY= / TIKTOK_CLIENT_SECRET=   # จาก developers.tiktok.com (ห้าม commit)
//   TIKTOK_REDIRECT_URI=https://tid-jor.com/api/tiktok/callback   # ต้องตรงกับที่ลงทะเบียนในแอป
//   TIKTOK_DRIVE_FOLDER=                         # id หรือลิงก์โฟลเดอร์ Drive
//   TIKTOK_MODE=inbox                            # inbox | direct
//   TIKTOK_PRIVACY=SELF_ONLY                     # direct เท่านั้น: PUBLIC_TO_EVERYONE เมื่อแอปผ่านการตรวจแล้ว
//   TIKTOK_AUTO=1                                # 0 = เขียนแคปชันอย่างเดียว ส่งเมื่อกดปุ่มในหลังบ้าน
//   TIKTOK_DAILY=2                               # ส่งอัตโนมัติสูงสุดต่อ 24 ชม. (inbox: TikTok รับร่างค้างได้ไม่เกิน 5)
//   TIKTOK_GAP_HOURS=4                           # เว้นระยะระหว่างคลิปที่ส่งอัตโนมัติ
//   TIKTOK_CRON=*/30 * * * *  (off = ปิด)
//   TIKTOK_PUBLISH=studio                        # studio (ค่าเริ่มต้น) | api — ดูคำอธิบายที่ publishVia()
// ============================================================

const SITE = (process.env.FRONTEND_URL || 'https://tid-jor.com').replace(/\/+$/, '');
const OPEN = 'https://open.tiktokapis.com/v2';
const MODEL = process.env.TIKTOK_AI_MODEL || 'claude-haiku-5-5';
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const MAX_BYTES = Number(process.env.TIKTOK_MAX_MB || 1024) * 1024 * 1024;
const SINGLE_MAX = 64 * 1024 * 1024; // ไฟล์ไม่เกินนี้ส่งก้อนเดียว
const CHUNK = 10_000_000;
const TOKEN_KEY = 'tiktok';
const log = (...a) => console.log('[tiktok]', ...a);

const env = (k, d = '') => (process.env[k] ?? d).trim();
// studio (ค่าเริ่มต้น) = ระบบเตรียมแคปชัน แอดมินอัปโหลด/ตั้งเวลาเองใน TikTok Studio
//   (TikTok ไม่อนุมัติแอปที่ใช้โพสต์ลงบัญชีตัวเองผ่านหลังบ้าน — รีวิว 24 ธ.ค. 2569)
// api = ส่งผ่าน Content Posting API (ใช้ได้เฉพาะแอปที่ผ่านการตรวจ / Sandbox โพสต์ได้แค่ส่วนตัว)
export const publishVia = () => (env('TIKTOK_PUBLISH') === 'api' ? 'api' : 'studio');
export const mode = () => (env('TIKTOK_MODE') === 'direct' ? 'direct' : 'inbox');
export const redirectUri = () => env('TIKTOK_REDIRECT_URI') || `${SITE}/api/tiktok/callback`;
export const appConfigured = () => Boolean(env('TIKTOK_CLIENT_KEY') && env('TIKTOK_CLIENT_SECRET'));
export function folderId() {
  const v = env('TIKTOK_DRIVE_FOLDER');
  return v.match(/folders\/([\w-]+)/)?.[1] || v.match(/[?&]id=([\w-]+)/)?.[1] || v;
}

export class TiktokError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

// ---------- OAuth ----------
const scopes = () => (mode() === 'direct' ? 'user.info.basic,video.upload,video.publish' : 'user.info.basic,video.upload');
const sign = (s) => crypto.createHmac('sha256', env('TIKTOK_CLIENT_SECRET')).update(s).digest('base64url');

// state ลงลายเซ็น (ไม่ต้องเก็บในหน่วยความจำ ใช้ได้แม้มีหลาย process) อายุ 15 นาที
export function authUrl(userId) {
  if (!appConfigured()) throw new TiktokError('ยังไม่ได้ตั้ง TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET ใน .env');
  const body = Buffer.from(JSON.stringify({ u: userId, e: Date.now() + 15 * 60_000, n: crypto.randomBytes(6).toString('hex') })).toString('base64url');
  const state = `${body}.${sign(body)}`;
  return `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({
    client_key: env('TIKTOK_CLIENT_KEY'), response_type: 'code', scope: scopes(), redirect_uri: redirectUri(), state, disable_auto_auth: '1',
  })}`;
}

export function checkState(state) {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig) return null;
  const a = Buffer.from(sign(body)); const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const s = JSON.parse(Buffer.from(body, 'base64url').toString());
  return s.e > Date.now() ? s : null;
}

async function tokenRequest(params) {
  const res = await fetch(`${OPEN}/oauth/token/`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'cache-control': 'no-cache' },
    body: new URLSearchParams({ client_key: env('TIKTOK_CLIENT_KEY'), client_secret: env('TIKTOK_CLIENT_SECRET'), ...params }),
  });
  const j = await res.json().catch(() => ({}));
  if (!j.access_token) throw new TiktokError(`TikTok ไม่ให้ token: ${j.error_description || j.error || res.status}`, j.error);
  return j;
}

async function saveToken(j, extra = {}) {
  const old = await loadToken();
  const data = {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    open_id: j.open_id || old?.open_id,
    scope: j.scope || old?.scope,
    expiresAt: Date.now() + (j.expires_in || 7200) * 1000,
    refreshExpiresAt: Date.now() + (j.refresh_expires_in || 180 * 86400) * 1000,
    displayName: old?.displayName || null,
    ...extra,
  };
  await prisma.appToken.upsert({ where: { key: TOKEN_KEY }, create: { key: TOKEN_KEY, data }, update: { data } });
  return data;
}
const loadToken = async () => (await prisma.appToken.findUnique({ where: { key: TOKEN_KEY } }))?.data || null;

export async function connect(code) {
  const j = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() });
  let t = await saveToken(j, { displayName: null });
  const info = await openApi('GET', '/user/info/?fields=open_id,display_name', null, t.access_token).catch(() => null);
  if (info?.user?.display_name) t = await saveToken(j, { displayName: info.user.display_name });
  log('เชื่อมบัญชีแล้ว:', t.displayName || t.open_id);
  return t;
}

export async function disconnect() {
  const t = await loadToken();
  if (t?.access_token) {
    await fetch(`${OPEN}/oauth/revoke/`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: env('TIKTOK_CLIENT_KEY'), client_secret: env('TIKTOK_CLIENT_SECRET'), token: t.access_token }),
    }).catch(() => {});
  }
  await prisma.appToken.deleteMany({ where: { key: TOKEN_KEY } });
}

// refresh token เปลี่ยนทุกครั้งที่ใช้ → กันเรียกซ้อนกัน (ตัวเก่าจะใช้ไม่ได้)
let refreshing = null;
async function accessToken() {
  const t = await loadToken();
  if (!t) throw new TiktokError('ยังไม่ได้เชื่อมบัญชี TikTok', 'not_connected');
  if (t.expiresAt > Date.now() + 5 * 60_000) return t.access_token;
  if (t.refreshExpiresAt < Date.now()) throw new TiktokError('การเชื่อมบัญชี TikTok หมดอายุ — กดเชื่อมใหม่ในหลังบ้าน', 'not_connected');
  refreshing ||= tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token })
    .then((j) => saveToken(j))
    .finally(() => { refreshing = null; });
  return (await refreshing).access_token;
}

async function openApi(method, p, body, tok) {
  const res = await fetch(`${OPEN}${p}`, {
    method,
    headers: { authorization: `Bearer ${tok || await accessToken()}`, 'content-type': 'application/json; charset=UTF-8' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (j.error?.code && j.error.code !== 'ok') throw new TiktokError(`${j.error.code}: ${j.error.message || res.status}`, j.error.code);
  if (!res.ok) throw new TiktokError(`TikTok ${res.status}`);
  return j.data || {};
}

export async function status() {
  const t = await loadToken().catch(() => null);
  const [counts, sent24] = await Promise.all([
    prisma.tiktokPost.groupBy({ by: ['status'], _count: true }),
    sentInLast24h(),
  ]);
  return {
    appConfigured: appConfigured(),
    driveConfigured: driveConfigured(),
    folderSet: Boolean(folderId()),
    connected: Boolean(t && t.refreshExpiresAt > Date.now()),
    account: t ? (t.displayName || 'บัญชี TikTok') : null,
    connectionExpires: t ? new Date(t.refreshExpiresAt) : null,
    mode: mode(),
    privacy: mode() === 'direct' ? env('TIKTOK_PRIVACY', 'SELF_ONLY') : null,
    publish: publishVia(),
    auto: publishVia() === 'api' && env('TIKTOK_AUTO', '1') !== '0',
    daily: daily(),
    sent24,
    redirectUri: redirectUri(),
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
  };
}

// ---------- Drive → ตาราง ----------
const daily = () => Math.max(0, Number(env('TIKTOK_DAILY', '2')) || 0);
const sentInLast24h = () => prisma.tiktokPost.count({ where: { sentAt: { gte: new Date(Date.now() - 86400_000) } } });
const baseName = (n) => n.replace(/\.[^.]+$/, '');
const tidy = (s) => s.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

export async function scanDrive() {
  const id = folderId();
  if (!id) throw new TiktokError('ยังไม่ได้ตั้ง TIKTOK_DRIVE_FOLDER ใน .env');
  const files = await listFolder(id);
  const texts = new Map(files.filter((f) => f.mimeType === 'text/plain' || /\.txt$/i.test(f.name)).map((f) => [baseName(f.name).toLowerCase(), f]));
  const videos = files.filter((f) => f.mimeType?.startsWith('video/'));
  const known = new Set((await prisma.tiktokPost.findMany({ where: { driveFileId: { in: videos.map((v) => v.id) } }, select: { driveFileId: true } })).map((r) => r.driveFileId));
  let added = 0;
  for (const v of videos) {
    if (known.has(v.id)) continue;
    const txt = texts.get(baseName(v.name).toLowerCase());
    const note = txt ? await readText(txt.id).catch(() => '') : '';
    const hint = [tidy(baseName(v.name)), note.trim()].filter(Boolean).join('\n');
    const size = v.size ? BigInt(v.size) : null;
    const bad = !VIDEO_TYPES.includes(v.mimeType) ? `ไฟล์ชนิด ${v.mimeType} — TikTok รับ MP4 / MOV / WebM`
      : size && size > BigInt(MAX_BYTES) ? `ไฟล์ใหญ่เกิน ${Math.round(MAX_BYTES / 1048576)} MB` : null;
    await prisma.tiktokPost.create({
      data: { driveFileId: v.id, fileName: v.name, mimeType: v.mimeType, size, hint, status: bad ? 'FAILED' : 'NEW', error: bad },
    }).then(() => { added += 1; }).catch((e) => { if (e.code !== 'P2002') throw e; });
  }
  if (added) log(`พบคลิปใหม่ ${added} ไฟล์`);
  return { files: videos.length, added };
}

// ---------- แคปชัน + แฮชแท็ก ----------
const SYSTEM = `คุณเป็นแอดมิน TikTok ของ "ติดจอ" (tid-jor.com) เว็บรีวิวและข่าวหนัง/ซีรีส์ภาษาไทย
หน้าที่: เขียนแคปชันและแฮชแท็กให้คลิปที่ทีมทำเอง จากคำอธิบายคลิปและข้อมูลเรื่องที่ให้มาเท่านั้น

แคปชัน:
- ภาษาไทย เป็นกันเอง 1–3 ประโยค ไม่เกิน 220 ตัวอักษร ประโยคแรกต้องดึงให้หยุดดู (คำถาม ความรู้สึก หรือประเด็นที่คนอยากรู้)
- ชวนคอมเมนต์ได้ 1 คำถามสั้นๆ ใส่อีโมจิได้ไม่เกิน 2 ตัว
- ปิดท้ายได้ว่า "อ่านต่อที่ติดจอ ลิงก์ในโปรไฟล์" ถ้าเข้ากับคลิป (TikTok กดลิงก์ในแคปชันไม่ได้ ห้ามใส่ URL)
- ห้ามแต่งข้อเท็จจริงที่ไม่มีในข้อมูล (วันฉาย นักแสดง รางวัล รายได้ ฯลฯ) ห้ามสปอยถ้าคำอธิบายบอกว่าไม่สปอย
- ห้ามอ้างว่าคุณดูหนังเอง เขียนในนามเพจ ไม่ใช่บุคคล ห้ามคำโฆษณาเกินจริงหรือ clickbait หลอก

แฮชแท็ก: ไม่เกิน 5 อัน (TikTok จำกัด 5) ไม่ต้องใส่ # นำหน้า ไม่มีช่องว่างในแท็ก เรียงจากสำคัญที่สุด
- ต้องมี "ติดจอ" 1 อัน
- ชื่อเรื่อง (ไทยหรืออังกฤษที่คนค้นจริง) 1–2 อัน ถ้ารู้ชื่อเรื่อง
- หมวดที่คนค้นบน TikTok เช่น รีวิวหนัง หนังน่าดู ซีรีส์เกาหลี ซีรีส์จีน หนังใหม่ เลือกให้ตรงกับคลิป
- ไม่ต้องใช้แท็กกว้างอย่าง fyp foryou viral (เปลืองโควตา 5 อัน)`;

export const MAX_TAGS = 5; // TikTok ให้ใส่แฮชแท็กได้ไม่เกิน 5 อัน
const SCHEMA = {
  type: 'object',
  properties: {
    caption: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
  required: ['caption', 'hashtags'],
  additionalProperties: false,
};

async function findMovie(hint) {
  const first = hint.split('\n')[0].replace(/รีวิว|ตัวอย่าง|ไม่สปอย|สปอย|สรุป|ข่าว|ep\.?\s*\d+|ตอนที่\s*\d+|\d{4}/gi, ' ').trim();
  if (first.length < 2) return null;
  const [top] = await searchMovies(first, { limit: 1 });
  if (!top || top.score < 70) return null;
  return prisma.movie.findUnique({
    where: { id: top.id },
    select: { id: true, title: true, titleTh: true, titleEn: true, mediaType: true, releaseDate: true, overviewTh: true, overview: true, genres: { select: { genre: { select: { nameTh: true } } } } },
  });
}

export const cleanTags = (tags) => [...new Set((tags || [])
  .map((t) => String(t).replace(/^#+/, '').replace(/[\s#,]+/g, '').slice(0, 40))
  .filter(Boolean))].slice(0, MAX_TAGS);

export async function writeCaption(id) {
  const row = await prisma.tiktokPost.findUnique({ where: { id } });
  if (!row) throw new TiktokError('ไม่พบคลิป');
  const movie = await findMovie(row.hint || row.fileName);
  const info = movie ? [
    `ชื่อเรื่อง: ${[movie.titleTh, movie.title, movie.titleEn].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' / ')}`,
    `ประเภท: ${movie.mediaType === 'tv' ? 'ซีรีส์' : 'ภาพยนตร์'}${movie.releaseDate ? ` (${new Date(movie.releaseDate).getFullYear()})` : ''}`,
    movie.genres?.length ? `แนว: ${movie.genres.map((g) => g.genre.nameTh).join(', ')}` : '',
    (movie.overviewTh || movie.overview) ? `เรื่องย่อ: ${(movie.overviewTh || movie.overview).slice(0, 600)}` : '',
  ].filter(Boolean).join('\n') : 'ไม่พบข้อมูลเรื่องในฐานข้อมูล — ใช้คำอธิบายคลิปอย่างเดียว';
  const out = await writeJson({
    model: MODEL,
    system: SYSTEM,
    effort: 'low',
    schema: SCHEMA,
    prompt: `คำอธิบายคลิป (จากชื่อไฟล์และโน้ตของทีม):\n${row.hint || row.fileName}\n\nข้อมูลเรื่อง:\n${info}`,
  });
  if (!out?.caption) throw new TiktokError('AI เขียนแคปชันไม่สำเร็จ ลองกดเขียนใหม่');
  const raw = cleanTags(out.hashtags);
  const hashtags = raw.includes('ติดจอ') ? raw : ['ติดจอ', ...raw].slice(0, MAX_TAGS);
  return prisma.tiktokPost.update({
    where: { id },
    data: { caption: out.caption.trim().slice(0, 1500), hashtags, movieId: movie?.id || null, status: row.status === 'NEW' ? 'READY' : row.status, error: row.status === 'NEW' ? null : row.error },
  });
}

export const sendable = (row) => VIDEO_TYPES.includes(row.mimeType) && (row.size == null || Number(row.size) <= MAX_BYTES);
export const fullCaption = (row) => [row.caption?.trim(), (row.hashtags || []).map((t) => `#${t}`).join(' ')].filter(Boolean).join('\n\n').slice(0, 2200);

// ---------- ส่งเข้า TikTok ----------
async function putChunks(uploadUrl, file, size, chunkSize, count, mime) {
  const fh = await fs.promises.open(file, 'r');
  try {
    for (let i = 0; i < count; i += 1) {
      const start = i * chunkSize;
      const end = i === count - 1 ? size - 1 : start + chunkSize - 1;
      const buf = Buffer.alloc(end - start + 1);
      await fh.read(buf, 0, buf.length, start);
      const res = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': mime, 'content-length': String(buf.length), 'content-range': `bytes ${start}-${end}/${size}` },
        body: buf,
      });
      if (![200, 201, 206].includes(res.status)) throw new TiktokError(`อัปโหลดก้อนที่ ${i + 1}/${count} ไม่สำเร็จ (HTTP ${res.status})`);
    }
  } finally { await fh.close(); }
}

// จองแถวก่อน (กันกดซ้ำ / รอบอัตโนมัติชนกับปุ่ม)
async function lockForSend(id) {
  const { count: locked } = await prisma.tiktokPost.updateMany({ where: { id, status: { in: ['READY', 'FAILED'] }, caption: { not: null }, mimeType: { in: VIDEO_TYPES } }, data: { status: 'UPLOADING', error: null, attempts: { increment: 1 } } });
  if (!locked) throw new TiktokError('คลิปนี้ยังไม่พร้อมส่ง (ต้องมีแคปชัน และยังไม่ได้ส่ง)');
  return prisma.tiktokPost.findUnique({ where: { id } });
}

export async function sendPost(id) {
  return upload(await lockForSend(id));
}

// ปุ่มในหลังบ้าน: ตอบกลับทันที แล้วอัปโหลดต่อเบื้องหลัง (คลิปใหญ่ใช้เวลาเกินที่ Cloudflare รอ ~100 วินาที)
export async function startSend(id) {
  const row = await lockForSend(id);
  upload(row).catch((err) => log('ส่งไม่สำเร็จ:', row.fileName, thaiError(err)));
  return row;
}

async function upload(row) {
  const { id } = row;
  const tmp = path.join(os.tmpdir(), `tiktok-${row.id}-${Date.now()}`);
  try {
    const size = await download(row.driveFileId, tmp);
    if (size > MAX_BYTES) throw new TiktokError(`ไฟล์ใหญ่เกิน ${Math.round(MAX_BYTES / 1048576)} MB`);
    const chunkSize = size <= SINGLE_MAX ? size : CHUNK;
    const total = size <= SINGLE_MAX ? 1 : Math.floor(size / CHUNK);
    const source_info = { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunkSize, total_chunk_count: total };
    const m = mode();
    let data;
    if (m === 'direct') {
      const creator = await openApi('POST', '/post/publish/creator_info/query/', {});
      const want = env('TIKTOK_PRIVACY', 'SELF_ONLY');
      const options = creator.privacy_level_options || [];
      if (!options.includes(want)) throw new TiktokError(`บัญชีนี้ตั้ง ${want} ไม่ได้ (ได้: ${options.join(', ') || '-'})`);
      data = await openApi('POST', '/post/publish/video/init/', {
        post_info: {
          title: fullCaption(row), privacy_level: want,
          disable_comment: false, disable_duet: false, disable_stitch: false,
          brand_content_toggle: false, brand_organic_toggle: false, is_aigc: false,
        },
        source_info,
      });
    } else {
      data = await openApi('POST', '/post/publish/inbox/video/init/', { source_info });
    }
    await putChunks(data.upload_url, tmp, size, chunkSize, total, row.mimeType || 'video/mp4');
    log(`ส่งแล้ว (${m}):`, row.fileName);
    return prisma.tiktokPost.update({ where: { id }, data: { status: 'SENT', mode: m, publishId: data.publish_id, tiktokState: 'PROCESSING_UPLOAD', sentAt: new Date() } });
  } catch (err) {
    await prisma.tiktokPost.update({ where: { id }, data: { status: 'FAILED', error: thaiError(err) } });
    throw err;
  } finally {
    fs.promises.rm(tmp, { force: true }).catch(() => {});
  }
}

const ERRORS = {
  spam_risk_too_many_pending_share: 'มีร่างค้างในแอป TikTok ครบ 5 คลิปแล้ว — กดโพสต์หรือลบร่างในแอปก่อน',
  spam_risk_too_many_posts: 'วันนี้โพสต์ผ่านระบบครบโควตาของ TikTok แล้ว ลองพรุ่งนี้',
  unaudited_client_can_only_post_to_private_accounts: 'แอปยังไม่ผ่านการตรวจของ TikTok — โพสต์ตรงได้เฉพาะบัญชีส่วนตัว (ใช้ TIKTOK_MODE=inbox ไปก่อน)',
  privacy_level_option_mismatch: 'ระดับความเป็นส่วนตัว (TIKTOK_PRIVACY) ไม่ตรงกับที่บัญชีอนุญาต',
  access_token_invalid: 'การเชื่อมบัญชี TikTok หมดอายุ — กดเชื่อมใหม่',
  scope_not_authorized: 'บัญชีไม่ได้ให้สิทธิ์โพสต์ — กดเชื่อมบัญชีใหม่แล้วกดอนุญาตทุกข้อ',
  rate_limit_exceeded: 'ส่งถี่เกินไป รอสักครู่แล้วลองใหม่',
  reached_active_user_cap: 'แอปถึงโควตาผู้ใช้ต่อวันของ TikTok ลองพรุ่งนี้',
};
const thaiError = (err) => (err.code && ERRORS[err.code]) || String(err.message || err).slice(0, 500);

// ---------- ติดตามสถานะ ----------
const FAIL = {
  duration_check_failed: 'ความยาวคลิปไม่ผ่านเกณฑ์ TikTok', file_format_check_failed: 'รูปแบบไฟล์ไม่ผ่าน (ใช้ MP4 H.264)',
  frame_rate_check_failed: 'เฟรมเรตไม่ผ่านเกณฑ์', picture_size_check_failed: 'ขนาดภาพไม่ผ่านเกณฑ์', publish_cancelled: 'ยกเลิกการโพสต์',
  auth_removed: 'บัญชียกเลิกสิทธิ์แอปแล้ว', spam_risk: 'TikTok มองว่าเสี่ยงสแปม', spam_risk_text: 'แคปชันโดนมองว่าเสี่ยงสแปม',
};

export async function refreshStatuses() {
  const rows = await prisma.tiktokPost.findMany({
    where: { status: 'SENT', publishId: { not: null }, sentAt: { gte: new Date(Date.now() - 7 * 86400_000) } },
    take: 20, orderBy: { sentAt: 'desc' },
  });
  for (const r of rows) {
    try {
      const d = await openApi('POST', '/post/publish/status/fetch/', { publish_id: r.publishId });
      const data = { tiktokState: d.status || r.tiktokState };
      if (d.status === 'PUBLISH_COMPLETE') data.status = 'POSTED';
      if (d.status === 'FAILED') { data.status = 'FAILED'; data.error = FAIL[d.fail_reason] || d.fail_reason || 'TikTok แจ้งว่าไม่สำเร็จ'; }
      if (data.tiktokState !== r.tiktokState || data.status) await prisma.tiktokPost.update({ where: { id: r.id }, data });
    } catch (err) {
      if (err.code === 'not_connected') return;
    }
  }
  // ค้างสถานะกำลังอัปโหลดเกิน 2 ชม. (เซิร์ฟเวอร์รีสตาร์ตกลางทาง)
  await prisma.tiktokPost.updateMany({ where: { status: 'UPLOADING', updatedAt: { lt: new Date(Date.now() - 2 * 3600_000) } }, data: { status: 'FAILED', error: 'อัปโหลดค้าง — กดลองใหม่' } });
}

// ---------- รอบอัตโนมัติ ----------
export async function runCycle() {
  if (!driveConfigured() || !folderId()) return { skipped: 'ยังไม่ได้ตั้งค่า Drive' };
  const t = await loadToken().catch(() => null);
  if (t) await refreshStatuses();
  const scan = await scanDrive();
  let captioned = 0;
  const fresh = await prisma.tiktokPost.findMany({ where: { status: 'NEW' }, orderBy: { createdAt: 'asc' }, take: 5 });
  for (const r of fresh) {
    try { await writeCaption(r.id); captioned += 1; } catch (err) { log('เขียนแคปชันไม่สำเร็จ:', r.fileName, err.message); }
  }
  let sent = null;
  if (publishVia() === 'api' && t && appConfigured() && env('TIKTOK_AUTO', '1') !== '0' && daily() > 0) {
    const last = await prisma.tiktokPost.findFirst({ where: { sentAt: { not: null } }, orderBy: { sentAt: 'desc' }, select: { sentAt: true } });
    const gapOk = !last || Date.now() - last.sentAt.getTime() >= Number(env('TIKTOK_GAP_HOURS', '4')) * 3600_000;
    if (gapOk && await sentInLast24h() < daily()) {
      const next = await prisma.tiktokPost.findFirst({ where: { status: 'READY' }, orderBy: { createdAt: 'asc' } });
      if (next) sent = await sendPost(next.id).then((r) => r.fileName).catch((err) => { log('ส่งไม่สำเร็จ:', next.fileName, thaiError(err)); return null; });
    }
  }
  return { ...scan, captioned, sent };
}
