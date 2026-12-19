import prisma from '../config/prisma.js';
import { awardComment, setVoided } from '../services/rewards.service.js';

const MAX = 1000;
const author = { select: { id: true, username: true, displayName: true, avatarUrl: true, isBot: true } };
const visibleReview = (id) => ({ id, isPublished: true, isHidden: false, movie: { isPublished: true } });

// คอมเมนต์ที่ถูกลบแต่ยังมีคนตอบอยู่ = content ว่าง → ไม่ส่งชื่อเจ้าของออกไป
const present = (c) => (c.content ? c : { id: c.id, reviewId: c.reviewId, parentId: c.parentId, content: '', createdAt: c.createdAt, user: null, replies: c.replies });

async function recount(reviewId) {
  const commentCount = await prisma.comment.count({ where: { reviewId, isHidden: false, content: { not: '' } } });
  await prisma.review.update({ where: { id: reviewId }, data: { commentCount, updatedAt: (await prisma.review.findUnique({ where: { id: reviewId }, select: { updatedAt: true } })).updatedAt } });
  return commentCount;
}

export async function listForReview(req, res, next) {
  try {
    const { reviewId } = req.params;
    const review = await prisma.review.findFirst({ where: visibleReview(reviewId), select: { id: true } });
    if (!review) return res.status(404).json({ error: 'not_found' });
    const items = await prisma.comment.findMany({
      where: { reviewId, isHidden: false, parentId: null },
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: {
        user: author,
        replies: { where: { isHidden: false }, orderBy: { createdAt: 'asc' }, include: { user: author } },
      },
    });
    res.json({ items: items.filter((c) => c.content || c.replies.length).map(present) });
  } catch (err) { next(err); }
}

export async function create(req, res, next) {
  try {
    const { reviewId, parentId } = req.body;
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content) return res.status(400).json({ error: 'content_required' });
    if ([...content].length > MAX) return res.status(400).json({ error: 'too_long' });
    if (typeof reviewId !== 'string') return res.status(400).json({ error: 'review_required' });

    const review = await prisma.review.findFirst({
      where: visibleReview(reviewId),
      select: { id: true, userId: true, user: { select: { isBot: true } }, movie: { select: { slug: true, mediaType: true, posterUrl: true, title: true, titleTh: true } } },
    });
    if (!review) return res.status(404).json({ error: 'not_found' });

    // ตอบได้ชั้นเดียว: ตอบ "คำตอบ" = ไปอยู่ใต้คอมเมนต์หลักอันเดียวกัน
    let parent = null;
    if (parentId) {
      parent = await prisma.comment.findFirst({
        where: { id: String(parentId), reviewId, isHidden: false, content: { not: '' } },
        select: { id: true, parentId: true, userId: true, user: { select: { isBot: true } } },
      });
      if (!parent) return res.status(404).json({ error: 'parent_not_found' });
    }

    // กันสแปม: 5 ข้อความต่อนาทีต่อคน
    const recent = await prisma.comment.count({ where: { userId: req.user.id, createdAt: { gte: new Date(Date.now() - 60_000) } } });
    if (recent >= 5) return res.status(429).json({ error: 'too_fast' });

    const comment = await prisma.comment.create({
      data: { reviewId, parentId: parent ? (parent.parentId || parent.id) : null, content, userId: req.user.id },
      include: { user: author },
    });
    const commentCount = await recount(reviewId);

    // แจ้งเตือน: คนที่ถูกตอบ และเจ้าของรีวิว (ไม่แจ้งตัวเอง ไม่แจ้งบอท ไม่แจ้งซ้ำคนเดียวกัน)
    const m = review.movie;
    const targets = new Map();
    if (!review.user.isBot) targets.set(review.userId, 'แสดงความคิดเห็นในรีวิวของคุณ');
    if (parent && !parent.user.isBot) targets.set(parent.userId, 'ตอบกลับความคิดเห็นของคุณ');
    targets.delete(req.user.id);
    if (targets.size) {
      await prisma.notification.createMany({
        data: [...targets].map(([userId, what]) => ({
          userId,
          key: `comment:${comment.id}`,
          title: `${req.user.displayName} ${what}`,
          body: `${m.titleTh || m.title}: ${[...content].slice(0, 80).join('')}`,
          url: `${m.mediaType === 'tv' ? '/series' : '/movies'}/${m.slug}#review-${reviewId}`,
          imageUrl: m.posterUrl,
        })),
        skipDuplicates: true,
      }).catch((err) => console.warn(`[comment] แจ้งเตือนไม่สำเร็จ: ${err.message}`));
    }
    const coins = await awardComment(req, 'review', reviewId, content, review.userId === req.user.id);
    res.status(201).json({ ...comment, replies: [], commentCount, coins });
  } catch (err) { next(err); }
}

export async function remove(req, res, next) {
  try {
    const { id } = req.params;
    const c = await prisma.comment.findUnique({ where: { id }, include: { _count: { select: { replies: true } } } });
    if (!c || !c.content) return res.status(404).json({ error: 'not_found' });
    if (c.userId !== req.user.id && req.user.role === 'USER') {
      return res.status(403).json({ error: 'forbidden' });
    }
    if (c._count.replies) {
      // มีคนตอบอยู่ → ลบเฉพาะข้อความ คำตอบของคนอื่นยังอยู่
      await prisma.comment.update({ where: { id }, data: { content: '' } });
    } else {
      await prisma.comment.delete({ where: { id } });
      // คำตอบสุดท้ายหายไป และคอมเมนต์หลักถูกลบไปก่อนแล้ว → เก็บกวาด
      if (c.parentId) await prisma.comment.deleteMany({ where: { id: c.parentId, content: '', replies: { none: {} } } });
    }
    await prisma.notification.deleteMany({ where: { key: `comment:${id}` } });
    // ไม่เหลือคอมเมนต์ในรีวิวนี้แล้ว → ยกเลิกเหรียญ
    if (!await prisma.comment.count({ where: { reviewId: c.reviewId, userId: c.userId, content: { not: '' } } })) await setVoided(c.userId, `comment:review:${c.reviewId}`);
    res.json({ ok: true, commentCount: await recount(c.reviewId) });
  } catch (err) { next(err); }
}
