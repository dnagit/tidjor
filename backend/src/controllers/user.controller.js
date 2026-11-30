import fs from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import prisma from '../config/prisma.js';
import { recomputeMovieStats } from '../services/movieStats.service.js';

export async function publicProfile(req, res, next) {
  try {
    const { username } = req.params;
    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true, username: true, displayName: true, avatarUrl: true, bio: true, isBot: true,
        createdAt: true,
      },
    });
    if (!user) return res.status(404).json({ error: 'not_found' });

    // รีวิว = มีข้อความ · คะแนน = ทุกเรื่องที่ให้คะแนน (รวมแบบกดดาวอย่างเดียว) — ไม่นับเรื่องที่ซ่อนไปแล้ว
    const rated = { userId: user.id, isPublished: true, isHidden: false, movie: { isPublished: true } };
    const written = { ...rated, content: { not: '' } };
    const [reviews, reviewCount, ratings, commentCount] = await Promise.all([
      prisma.review.findMany({
        where: written,
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: {
          movie: { select: { id: true, slug: true, title: true, titleTh: true, posterUrl: true, mediaType: true } },
        },
      }),
      prisma.review.count({ where: written }),
      prisma.review.aggregate({ where: rated, _count: { _all: true }, _avg: { rating: true } }),
      prisma.comment.count({ where: { userId: user.id, isHidden: false, content: { not: '' } } }),
    ]);

    // รีวิวสปอยล์: ไม่ส่งข้อความออกไปในรายการ (อ่านได้ในหน้าเรื่อง)
    for (const r of reviews) { if (r.hasSpoiler) { r.content = ''; r.title = null; } }
    res.json({
      user, reviews,
      stats: { reviews: reviewCount, ratings: ratings._count._all, average: ratings._avg.rating || 0, comments: commentCount },
    });
  } catch (err) { next(err); }
}

const meSelect = { id: true, username: true, displayName: true, bio: true, avatarUrl: true, email: true, role: true };
const NAME_MAX = 40;
const BIO_MAX = 200;
// ชื่อที่ทำให้เข้าใจว่าเป็นทีมงาน — ใช้ได้เฉพาะทีมงาน
const RESERVED = /ติดจอ|tid\s*-?\s*jor|admin|แอดมิน|moderator|ทีมงาน/i;
// ตัดอักขระควบคุม/อักขระที่มองไม่เห็นหรือกลับทิศข้อความ
const cleanText = (v) => String(v).normalize('NFC').replace(/[\p{Cc}​-‏‪-‮⁠-⁩﻿]/gu, (c) => (c === '\n' ? '\n' : ''));

// แก้ชื่อที่แสดง / แนะนำตัว (รูปเปลี่ยนผ่าน /me/avatar เท่านั้น ไม่รับ URL จากภายนอก)
export async function updateMe(req, res, next) {
  try {
    const data = {};
    if (req.body.displayName !== undefined) {
      const name = cleanText(req.body.displayName).replace(/\s+/g, ' ').trim();
      if ([...name].length < 2 || [...name].length > NAME_MAX) return res.status(400).json({ error: 'invalid_name' });
      const me = await prisma.user.findUnique({ where: { id: req.user.id }, select: { displayName: true } });
      if (name !== me.displayName && req.user.role === 'USER' && RESERVED.test(name)) return res.status(400).json({ error: 'reserved_name' });
      data.displayName = name;
    }
    if (req.body.bio !== undefined) {
      const bio = cleanText(req.body.bio ?? '').replace(/\n{3,}/g, '\n\n').trim();
      if ([...bio].length > BIO_MAX) return res.status(400).json({ error: 'bio_too_long' });
      data.bio = bio || null;
    }
    res.json(await prisma.user.update({ where: { id: req.user.id }, data, select: meSelect }));
  } catch (err) { next(err); }
}

const AVATAR_DIR = 'uploads/avatars';
// ลบไฟล์รูปเดิมที่อัปโหลดไว้ (รูปจาก Google/Facebook/LINE เป็น URL ภายนอก ไม่แตะ)
async function removeAvatarFile(url) {
  const file = /^\/uploads\/avatars\/([\w-]+\.webp)$/.exec(url || '')?.[1];
  if (file) await fs.unlink(path.join(AVATAR_DIR, file)).catch(() => {});
}

export async function uploadAvatar(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'no_file' });
    let webp;
    try {
      const image = sharp(req.file.buffer, { limitInputPixels: 40_000_000 });
      const { format } = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(format)) return res.status(400).json({ error: 'invalid_image' });
      webp = await image.rotate().resize(256, 256, { fit: 'cover' }).webp({ quality: 85 }).toBuffer(); // ไม่เก็บ metadata (เช่น พิกัด GPS)
    } catch {
      return res.status(400).json({ error: 'invalid_image' });
    }
    const old = await prisma.user.findUnique({ where: { id: req.user.id }, select: { avatarUrl: true } });
    await fs.mkdir(AVATAR_DIR, { recursive: true });
    const file = `${randomUUID()}.webp`;
    await fs.writeFile(path.join(AVATAR_DIR, file), webp);
    const user = await prisma.user.update({ where: { id: req.user.id }, data: { avatarUrl: `/${AVATAR_DIR}/${file}` }, select: meSelect });
    await removeAvatarFile(old?.avatarUrl);
    res.json(user);
  } catch (err) { next(err); }
}

export async function removeAvatar(req, res, next) {
  try {
    const old = await prisma.user.findUnique({ where: { id: req.user.id }, select: { avatarUrl: true } });
    const user = await prisma.user.update({ where: { id: req.user.id }, data: { avatarUrl: null }, select: meSelect });
    await removeAvatarFile(old?.avatarUrl);
    res.json(user);
  } catch (err) { next(err); }
}

// ลบบัญชีตัวเอง (PDPA) — ยืนยันด้วยชื่อผู้ใช้ และรหัสผ่านถ้าบัญชีมีรหัสผ่าน
// ลบ: บัญชี, รีวิว, คะแนน, คอมเมนต์, ถูกใจ, Watchlist, แจ้งเตือน, การเชื่อม Google/Facebook/LINE (cascade)
// แล้วคำนวณสถิติที่เกี่ยวข้องใหม่ (คะแนนหนัง, จำนวนถูกใจ/คอมเมนต์ของรีวิวคนอื่น)
export async function deleteMe(req, res, next) {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(404).json({ error: 'not_found' });
    if (user.role === 'ADMIN') return res.status(403).json({ error: 'admin_cannot_delete' });

    const { username, password } = req.body || {};
    if ((username || '').trim() !== user.username) return res.status(400).json({ error: 'username_mismatch' });
    if (user.passwordHash) {
      const ok = password && await bcrypt.compare(password, user.passwordHash);
      if (!ok) return res.status(400).json({ error: 'invalid_password' });
    }

    const [reviews, likes, comments, watchlist] = await Promise.all([
      prisma.review.findMany({ where: { userId: user.id }, select: { movieId: true } }),
      prisma.reviewLike.findMany({ where: { userId: user.id }, select: { reviewId: true } }),
      prisma.comment.findMany({ where: { userId: user.id }, select: { reviewId: true } }),
      prisma.watchlist.findMany({ where: { userId: user.id }, select: { movieId: true } }),
    ]);

    await prisma.user.delete({ where: { id: user.id } });
    await removeAvatarFile(user.avatarUrl);

    // รีวิวของคนอื่นที่ผู้ใช้นี้เคยกดถูกใจ/คอมเมนต์ (รีวิวของตัวเองถูกลบไปแล้ว)
    const touched = [...new Set([...likes, ...comments].map((x) => x.reviewId))];
    const existing = await prisma.review.findMany({ where: { id: { in: touched } }, select: { id: true } });
    for (const { id } of existing) {
      const [likeCount, commentCount] = await Promise.all([
        prisma.reviewLike.count({ where: { reviewId: id } }),
        prisma.comment.count({ where: { reviewId: id, isHidden: false, content: { not: '' } } }),
      ]);
      await prisma.review.update({ where: { id }, data: { likeCount, commentCount } });
    }
    for (const movieId of new Set(reviews.map((r) => r.movieId))) await recomputeMovieStats(movieId);
    for (const { movieId } of watchlist) {
      const watchlistCount = await prisma.watchlist.count({ where: { movieId } });
      await prisma.movie.update({ where: { id: movieId }, data: { watchlistCount } }).catch(() => {});
    }

    res.clearCookie('tj_refresh', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    console.log(`[account] ลบบัญชี ${user.username} (${user.id}) ตามคำขอของผู้ใช้`);
    res.json({ ok: true });
  } catch (err) { next(err); }
}
