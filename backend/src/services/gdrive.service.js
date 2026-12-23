import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';

// ============================================================
// อ่านไฟล์จาก Google Drive ด้วย service account (อ่านอย่างเดียว) — ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
//   ใช้ไฟล์ key เดียวกับ Search Console (gsc-key.json) ได้ — ห้าม commit
//   แชร์โฟลเดอร์ใน Drive ให้อีเมล service account (client_email ในไฟล์ key) สิทธิ์ "ผู้มีสิทธิ์อ่าน"
//   และเปิด Google Drive API ในโปรเจกต์ Google Cloud เดียวกับ key
// env:
//   GDRIVE_KEY_FILE=./gsc-key.json
// ============================================================

const here = path.dirname(fileURLToPath(import.meta.url));
const KEY_FILE = path.resolve(here, '../..', process.env.GDRIVE_KEY_FILE || process.env.GSC_KEY_FILE || 'gsc-key.json');
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const API = 'https://www.googleapis.com/drive/v3';

export const driveConfigured = () => fs.existsSync(KEY_FILE);
export function driveAccount() {
  try { return JSON.parse(fs.readFileSync(KEY_FILE, 'utf8')).client_email || null; } catch { return null; }
}

let cached = { token: null, exp: 0 };
async function token() {
  if (cached.token && cached.exp > Date.now() + 60_000) return cached.token;
  if (!driveConfigured()) throw new Error(`ไม่พบไฟล์ key ของ Google (${path.basename(KEY_FILE)}) ในโฟลเดอร์ backend`);
  const key = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: SCOPE, aud: key.token_uri, iat: now, exp: now + 3600 })}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const res = await fetch(key.token_uri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  const j = await res.json();
  if (!j.access_token) throw new Error(`ขอสิทธิ์ Google ไม่สำเร็จ: ${j.error_description || j.error || res.status}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}

async function call(url) {
  const res = await fetch(url, { headers: { authorization: `Bearer ${await token()}` } });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    const msg = j.error?.message || res.statusText;
    if (res.status === 403 && /has not been used|disabled/i.test(msg)) throw new Error('ยังไม่ได้เปิด Google Drive API ในโปรเจกต์ Google Cloud');
    if (res.status === 404) throw new Error(`ไม่พบโฟลเดอร์/ไฟล์ — แชร์โฟลเดอร์ให้ ${driveAccount()} แล้วหรือยัง?`);
    throw new Error(`Google Drive: ${msg}`);
  }
  return res;
}

// ไฟล์ทั้งหมดในโฟลเดอร์ (ไม่รวมถังขยะ, ไม่รวมโฟลเดอร์ย่อย)
export async function listFolder(folderId) {
  const out = [];
  let pageToken = '';
  do {
    const q = new URLSearchParams({
      q: `'${folderId.replace(/'/g, '')}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`,
      fields: 'nextPageToken, files(id, name, mimeType, size, createdTime)',
      orderBy: 'createdTime',
      pageSize: '200',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      ...(pageToken && { pageToken }),
    });
    const j = await (await call(`${API}/files?${q}`)).json();
    out.push(...(j.files || []));
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}

export async function readText(fileId, max = 4000) {
  const res = await call(`${API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`);
  return (await res.text()).slice(0, max);
}

// ดาวน์โหลดลงไฟล์ (stream — ไม่โหลดทั้งไฟล์เข้าหน่วยความจำ)
export async function download(fileId, dest) {
  const res = await call(`${API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(dest, { mode: 0o600 }));
  return fs.statSync(dest).size;
}
