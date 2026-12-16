import axios from 'axios';
import prisma from '../config/prisma.js';

// ============================================================
// โพสต์ข่าวใหม่ลงเพจ Facebook ของติดจอ อัตโนมัติ (Graph API ทางการ ด้วย Page access token ของเพจเอง)
//   โพสต์แบบลิงก์ → Facebook ดึงรูปปก/หัวข่าวจาก og:tags ของหน้าข่าวเอง
//   ข่าวที่ AI เรียบเรียง มีบรรทัดบอกในโพสต์ (เหมือนป้ายบนเว็บ)
//
// env:
//   FB_PAGE_ID=...            # id ของเพจ
//   FB_PAGE_TOKEN=...         # Page access token (สิทธิ์ pages_manage_posts) — เก็บใน .env เท่านั้น
//   FB_AUTOPOST=1             # 0 = ปิดโพสต์อัตโนมัติ (ปุ่มในแอดมินยังใช้ได้)
//   FB_DAILY_MAX=4            # โพสต์อัตโนมัติสูงสุดต่อวัน
//   FB_GRAPH_VERSION=v23.0
// ============================================================

const VERSION = process.env.FB_GRAPH_VERSION || 'v23.0';
const SITE = (process.env.SITE_URL || process.env.FRONTEND_URL || 'https://tid-jor.com').replace(/\/+$/, '');
const MAX_TRIES = 3;
const BKK = 7 * 3600 * 1000;
const log = (msg) => console.log(`[facebook] ${msg}`);

export const fbConfigured = () => Boolean(process.env.FB_PAGE_ID && process.env.FB_PAGE_TOKEN);

const graph = (path, params = {}, method = 'get') => axios({
  method,
  url: `https://graph.facebook.com/${VERSION}/${path}`,
  [method === 'get' ? 'params' : 'data']: { ...params, access_token: process.env.FB_PAGE_TOKEN },
  headers: method === 'get' ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' },
  timeout: 30000,
  transformRequest: method === 'get' ? undefined : [(d) => new URLSearchParams(d).toString()],
}).then((r) => r.data);

const fbErr = (err) => {
  const e = err.response?.data?.error;
  return e ? `${e.code}${e.error_subcode ? `/${e.error_subcode}` : ''}: ${e.message}` : err.message;
};
// token หมดอายุ/ถูกเพิกถอน/สิทธิ์ไม่พอ → หยุดทั้งรอบ ไม่นับเป็นความผิดของข่าว
const isAuthError = (err) => [190, 102, 10, 200].includes(err.response?.data?.error?.code);

export function newsMessage(n) {
  const link = `${SITE}/news/${n.slug}?utm_source=facebook&utm_medium=social&utm_campaign=news-auto`;
  const lang = n.movie?.originalLanguage;
  const kind = n.movie?.mediaType === 'tv'
    ? ({ ko: 'ซีรีส์เกาหลี', zh: 'ซีรีส์จีน', th: 'ละครไทย', ja: 'ซีรีส์ญี่ปุ่น' }[lang] || 'ซีรีส์')
    : 'หนังใหม่';
  const tags = ['ข่าวบันเทิง', kind.replace(/\s/g, ''), 'ติดจอ'].map((t) => `#${t}`).join(' ');
  const message = [
    `📰 ${n.title}`,
    '',
    n.excerpt,
    '',
    `👉 อ่านต่อ ${link}`,
    n.isAi ? '\n✨ เรียบเรียงโดย AI จากแหล่งข่าวที่ระบุในหน้าข่าว' : '',
    '',
    tags,
  ].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { message, link };
}

// ตรวจ token: คืนชื่อเพจ
export async function checkPage() {
  if (!fbConfigured()) throw new Error('ยังไม่ได้ตั้ง FB_PAGE_ID / FB_PAGE_TOKEN ใน .env');
  return graph(process.env.FB_PAGE_ID, { fields: 'id,name' });
}

// โพสต์ข่าว 1 ข่าว → { postId } (บันทึกผลลงฐานข้อมูล)
export async function postNews(id, { dryRun = false } = {}) {
  const n = await prisma.newsArticle.findUnique({
    where: { id },
    include: { movie: { select: { mediaType: true, originalLanguage: true } } },
  });
  if (!n) throw new Error('ไม่พบข่าว');
  if (!n.isPublished) throw new Error('ข่าวยังไม่เผยแพร่');
  if (n.fbPostId) return { postId: n.fbPostId, already: true };
  const { message, link } = newsMessage(n);
  if (dryRun) return { dryRun: true, message };
  if (!fbConfigured()) throw new Error('ยังไม่ได้ตั้ง FB_PAGE_ID / FB_PAGE_TOKEN ใน .env');
  try {
    const out = await graph(`${process.env.FB_PAGE_ID}/feed`, { message, link }, 'post');
    await prisma.newsArticle.update({
      where: { id },
      data: { fbPostId: out.id, fbPostedAt: new Date(), fbError: null, updatedAt: n.updatedAt },
    });
    log(`โพสต์แล้ว: ${n.title} → ${out.id}`);
    return { postId: out.id };
  } catch (err) {
    const msg = fbErr(err);
    await prisma.newsArticle.update({
      where: { id },
      data: { fbError: msg.slice(0, 500), ...(isAuthError(err) ? {} : { fbTries: { increment: 1 } }), updatedAt: n.updatedAt },
    });
    const e = new Error(msg);
    e.auth = isAuthError(err);
    throw e;
  }
}

// รอบอัตโนมัติ: ข่าวที่เผยแพร่ใน 24 ชม. ล่าสุดและยังไม่ได้โพสต์ — ครั้งละ 1 ข่าว ไม่เกิน FB_DAILY_MAX ต่อวัน
export async function autoPostNews({ dryRun = false } = {}) {
  if (!fbConfigured() || process.env.FB_AUTOPOST === '0') return { posted: 0 };
  const now = Date.now();
  const dayStart = new Date(Math.floor((now + BKK) / 864e5) * 864e5 - BKK); // 00:00 เวลาไทย
  const today = await prisma.newsArticle.count({ where: { fbPostedAt: { gte: dayStart } } });
  if (today >= Number(process.env.FB_DAILY_MAX || 4)) return { posted: 0 };
  const n = await prisma.newsArticle.findFirst({
    where: {
      isPublished: true,
      fbPostId: null,
      fbTries: { lt: MAX_TRIES },
      publishedAt: { gte: new Date(now - 24 * 3600 * 1000), lte: new Date(now) },
    },
    orderBy: { publishedAt: 'asc' },
    select: { id: true, title: true },
  });
  if (!n) return { posted: 0 };
  try {
    const r = await postNews(n.id, { dryRun });
    if (dryRun) console.log(r.message);
    return { posted: 1 };
  } catch (err) {
    log(`${err.auth ? 'token ใช้ไม่ได้ (ต้องขอ token ใหม่)' : 'โพสต์ไม่สำเร็จ'} — ${n.title}: ${err.message}`);
    return { posted: 0, error: err.message };
  }
}
