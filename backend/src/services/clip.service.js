import axios from 'axios';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';

// ============================================================
// คลิปจาก TikTok / YouTube — แปลงลิงก์ → platform + id, ดึงชื่อ/ภาพปกจาก oEmbed
// ภาพปก TikTok เป็นลิงก์มีลายเซ็นที่หมดอายุ → ดาวน์โหลดเก็บไว้เอง (webp เล็ก ๆ)
// ============================================================

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; TidjorBot/1.0)' };

export function parseClipUrl(raw) {
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  if (host.endsWith('tiktok.com')) {
    const id = u.pathname.match(/\/video\/(\d+)/)?.[1];
    return id ? { platform: 'tiktok', videoId: id, url: `https://www.tiktok.com${u.pathname.replace(/\/$/, '')}` } : null;
  }
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0];
    return id ? { platform: 'youtube', videoId: id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (host.endsWith('youtube.com')) {
    const id = u.searchParams.get('v') || u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1];
    return id ? { platform: 'youtube', videoId: id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  return null;
}

// ลิงก์ย่อ (vt.tiktok.com/xxx, tiktok.com/t/xxx) → ตามไปหา URL จริง
async function expand(raw) {
  const res = await axios.get(raw, { headers: UA, maxRedirects: 5, timeout: 10000, validateStatus: () => true });
  return res.request?.res?.responseUrl || raw;
}

async function oembed(info) {
  const endpoint = info.platform === 'tiktok'
    ? 'https://www.tiktok.com/oembed'
    : 'https://www.youtube.com/oembed';
  const { data } = await axios.get(endpoint, { params: { url: info.url, format: 'json' }, headers: UA, timeout: 10000 });
  return data;
}

async function saveThumb(remote, info) {
  if (!remote) return null;
  // YouTube: ลิงก์ภาพถาวร ใช้ตรงได้ — เลือกภาพ 16:9 (hqdefault เป็น 4:3 มีแถบดำบน-ล่าง)
  if (info.platform === 'youtube') {
    for (const size of ['hq720', 'maxresdefault']) {
      const u = `https://i.ytimg.com/vi/${info.videoId}/${size}.jpg`;
      const ok = await axios.head(u, { timeout: 5000 }).then((r) => r.status === 200).catch(() => false);
      if (ok) return u;
    }
    return `https://i.ytimg.com/vi/${info.videoId}/hqdefault.jpg`;
  }
  try {
    const { data } = await axios.get(remote, { responseType: 'arraybuffer', headers: UA, timeout: 15000 });
    const dir = 'uploads/clips';
    await fs.mkdir(dir, { recursive: true });
    const file = `${info.platform}-${info.videoId}.webp`;
    await sharp(Buffer.from(data)).resize({ width: 540, withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(dir, file));
    return `/uploads/clips/${file}`;
  } catch {
    return null;
  }
}

// ลิงก์ที่ผู้ใช้วาง → ข้อมูลพร้อมบันทึก
export async function resolveClip(raw) {
  let info = parseClipUrl(raw);
  if (!info && /tiktok\.com|youtu/.test(raw)) info = parseClipUrl(await expand(raw));
  if (!info) throw Object.assign(new Error('unsupported_url'), { status: 400 });

  let meta = {};
  try { meta = await oembed(info); } catch { /* คลิปส่วนตัว/ถูกลบ — ยังบันทึกได้แต่ไม่มีชื่อ/ภาพ */ }
  return {
    ...info,
    title: (meta.title || '').trim().slice(0, 300) || (info.platform === 'tiktok' ? 'คลิป TikTok จากติดจอ' : 'คลิปจากติดจอ'),
    authorName: meta.author_name || null,
    thumbnailUrl: await saveThumb(meta.thumbnail_url, info),
  };
}
