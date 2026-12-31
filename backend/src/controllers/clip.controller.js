import prisma from '../config/prisma.js';
import { resolveClip } from '../services/clip.service.js';
import { syncYoutubeChannel } from '../services/youtubeSync.service.js';

const movieSelect = { select: { id: true, slug: true, title: true, titleTh: true, mediaType: true, posterUrl: true } };
const publicSelect = {
  id: true, url: true, platform: true, videoId: true, title: true, authorName: true, thumbnailUrl: true,
  publishedAt: true, movie: movieSelect,
};

// GET /api/clips?movieId=&newsId=&page=&limit=
export async function list(req, res, next) {
  try {
    const take = Math.min(Number(req.query.limit) || 24, 60);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const where = { isPublished: true };
    if (req.query.movieId) where.movieId = String(req.query.movieId);
    if (req.query.newsId) where.newsId = String(req.query.newsId);
    const [items, total] = await Promise.all([
      prisma.clip.findMany({ where, orderBy: { publishedAt: 'desc' }, take, skip: (page - 1) * take, select: publicSelect }),
      prisma.clip.count({ where }),
    ]);
    res.json({ items, total, page, totalPages: Math.ceil(total / take) });
  } catch (err) { next(err); }
}

// GET /api/clips/sitemap — คลิปทั้งหมดสำหรับ video sitemap
export async function sitemap(req, res, next) {
  try {
    const items = await prisma.clip.findMany({ where: { isPublished: true }, orderBy: { publishedAt: 'desc' }, take: 5000, select: publicSelect });
    res.set('Cache-Control', 'public, max-age=3600');
    res.json({ items });
  } catch (err) { next(err); }
}

// GET /api/clips/:id — หน้าคลิปเดี่ยว /clips/:id (+ คลิปอื่น ๆ ของเรื่องเดียวกัน/ล่าสุด)
export async function getOne(req, res, next) {
  try {
    const clip = await prisma.clip.findFirst({ where: { id: req.params.id, isPublished: true }, select: { ...publicSelect, movieId: true, news: { select: { slug: true, title: true } } } });
    if (!clip) return res.status(404).json({ error: 'not_found' });
    // เรื่องเดียวกันก่อน แล้วค่อยคลิปล่าสุด
    const base = { isPublished: true, id: { not: clip.id } };
    const [same, latest] = await Promise.all([
      clip.movieId ? prisma.clip.findMany({ where: { ...base, movieId: clip.movieId }, orderBy: { publishedAt: 'desc' }, take: 10, select: publicSelect }) : [],
      prisma.clip.findMany({ where: base, orderBy: { publishedAt: 'desc' }, take: 10, select: publicSelect }),
    ]);
    const more = [...new Map([...same, ...latest].map((c) => [c.id, c])).values()];
    res.json({ ...clip, more: more.slice(0, 10) });
  } catch (err) { next(err); }
}

// ===== Admin / Moderator =====
export async function adminList(req, res, next) {
  try {
    const items = await prisma.clip.findMany({
      orderBy: { publishedAt: 'desc' }, take: 200,
      include: { movie: movieSelect, news: { select: { id: true, slug: true, title: true } } },
    });
    res.json({ items });
  } catch (err) { next(err); }
}

export async function create(req, res, next) {
  try {
    const { url, movieId, newsId } = req.body || {};
    if (!url?.trim()) return res.status(400).json({ error: 'url_required' });
    const info = await resolveClip(url);
    const exists = await prisma.clip.findUnique({ where: { platform_videoId: { platform: info.platform, videoId: info.videoId } } });
    if (exists) return res.status(409).json({ error: 'clip_exists', clip: exists });
    const clip = await prisma.clip.create({
      data: { ...info, movieId: movieId || null, newsId: newsId || null },
      include: { movie: movieSelect },
    });
    res.status(201).json(clip);
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    const data = {};
    if (typeof req.body.title === 'string') data.title = req.body.title.trim().slice(0, 300);
    if ('movieId' in req.body) data.movieId = req.body.movieId || null;
    if ('newsId' in req.body) data.newsId = req.body.newsId || null;
    if (typeof req.body.isPublished === 'boolean') data.isPublished = req.body.isPublished;
    const clip = await prisma.clip.update({ where: { id: req.params.id }, data, include: { movie: movieSelect } });
    res.json(clip);
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'not_found' });
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    await prisma.clip.delete({ where: { id: req.params.id } });
    res.status(204).end();
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'not_found' });
    next(err);
  }
}

// ดึงคลิปใหม่จากช่อง YouTube ทันที (ปุ่มในหลังบ้าน)
export async function syncYoutube(req, res, next) {
  try {
    if (!process.env.YT_CHANNEL_ID) return res.status(503).json({ error: 'no_channel' });
    const added = await syncYoutubeChannel();
    res.json({ added });
  } catch (err) { next(err); }
}
