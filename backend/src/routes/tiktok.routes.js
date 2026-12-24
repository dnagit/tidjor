import { Router } from 'express';
import prisma from '../config/prisma.js';
import { requireAdmin, requireAuth } from '../middleware/auth.middleware.js';
import {
  authUrl, checkState, cleanTags, connect, disconnect, fullCaption, publishVia, runCycle, sendable, startSend, status, writeCaption,
} from '../services/tiktok.service.js';

// TikTok จาก Google Drive (หน้าแอดมิน /admin/social แท็บ TikTok) — แอดมินเท่านั้น
const r = Router();
const FRONT = (process.env.FRONTEND_URL || 'https://tid-jor.com').replace(/\/+$/, '');
const wrap = (fn) => async (req, res) => {
  try { res.json(await fn(req)); } catch (err) { res.status(400).json({ error: err.message }); }
};
const view = (p) => ({ ...p, size: p.size == null ? null : Number(p.size), text: fullCaption(p), canSend: sendable(p) });

// TikTok ส่งกลับมาที่นี่หลังกดอนุญาต (ไม่มี token ของเว็บ → ตรวจจาก state ที่ลงลายเซ็นไว้)
r.get('/callback', async (req, res) => {
  const back = (q) => res.redirect(`${FRONT}/admin/social?tab=tiktok&tiktok=${q}`);
  try {
    const s = checkState(req.query.state);
    if (!s) return back('expired');
    if (req.query.error || !req.query.code) return back('denied');
    const u = await prisma.user.findUnique({ where: { id: s.u }, select: { role: true } }).catch(() => null);
    if (u?.role !== 'ADMIN') return back('forbidden');
    await connect(String(req.query.code));
    back('connected');
  } catch (err) {
    console.error('[tiktok] callback:', err.message);
    back('error');
  }
});

r.use(requireAuth, requireAdmin);
r.get('/status', wrap(() => status()));
r.get('/connect', wrap((req) => ({ url: authUrl(req.user.id) })));
r.post('/disconnect', wrap(async () => { await disconnect(); return { ok: true }; }));
r.post('/scan', wrap(() => runCycle()));
r.get('/posts', wrap(async () => (await prisma.tiktokPost.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })).map(view)));
r.patch('/posts/:id', wrap(async (req) => {
  const data = {};
  if (req.body.caption !== undefined) data.caption = String(req.body.caption || '').trim().slice(0, 1500) || null;
  if (req.body.hashtags !== undefined) data.hashtags = cleanTags(Array.isArray(req.body.hashtags) ? req.body.hashtags : String(req.body.hashtags).split(/[\s,]+/));
  if (req.body.skip === true) data.status = 'SKIPPED';
  if (req.body.skip === false) data.status = 'READY';
  const row = await prisma.tiktokPost.findUnique({ where: { id: req.params.id } });
  if (!row) throw new Error('ไม่พบคลิป');
  // คลิปที่เคยโพสต์ลง TikTok เองไปแล้ว → ทำเครื่องหมาย ระบบจะไม่ส่งซ้ำ
  if (req.body.alreadyPosted === true) {
    if (['UPLOADING', 'SENT', 'POSTED'].includes(row.status)) throw new Error('คลิปนี้ส่งไปแล้ว');
    return view(await prisma.tiktokPost.update({ where: { id: row.id }, data: { ...data, status: 'POSTED', tiktokState: 'MANUAL', error: null } }));
  }
  if (req.body.alreadyPosted === false) {
    if (row.tiktokState !== 'MANUAL') throw new Error('คลิปนี้ระบบส่งเอง ยกเลิกไม่ได้');
    return view(await prisma.tiktokPost.update({ where: { id: row.id }, data: { ...data, status: (data.caption ?? row.caption) ? 'READY' : 'NEW', tiktokState: null } }));
  }
  if (['UPLOADING', 'SENT', 'POSTED'].includes(row.status) && data.status) throw new Error('คลิปนี้ส่งไปแล้ว');
  if (data.status === 'READY' && !(data.caption ?? row.caption)) data.status = 'NEW';
  if (row.status === 'NEW' && data.caption) data.status ||= 'READY';
  return view(await prisma.tiktokPost.update({ where: { id: row.id }, data }));
}));
r.post('/posts/:id/caption', wrap(async (req) => view(await writeCaption(req.params.id))));
r.post('/posts/:id/send', wrap(async (req) => {
  if (publishVia() !== 'api') throw new Error('โหมด TikTok Studio — อัปโหลดเองใน TikTok Studio แล้วกด "โพสต์แล้ว"');
  return view(await startSend(req.params.id));
}));

export default r;
