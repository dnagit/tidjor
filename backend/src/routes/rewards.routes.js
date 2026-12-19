import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import prisma from '../config/prisma.js';
import { optionalAuth, requireAdmin, requireAuth } from '../middleware/auth.middleware.js';
import {
  RULES, RewardError, adjust, adminOverview, canUse, handleRedemption, history, isPublic, readBeat, readClaim, readStart, redeem, saveReward, summary,
} from '../services/rewards.service.js';

const r = Router();
const wrap = (fn) => async (req, res, next) => {
  try { res.json(await fn(req)); } catch (err) {
    if (err instanceof RewardError) return res.status(err.status).json({ error: err.code });
    next(err);
  }
};
// สัญญาณอ่านส่งบ่อย → โควตาแยกต่อผู้ใช้ (ไม่กินโควตารวมต่อ IP ใน app.js)
const perUser = (max) => rateLimit({ windowMs: 15 * 60_000, max, standardHeaders: true, keyGenerator: (req) => req.user.id, validate: false });

r.get('/', optionalAuth, wrap(async (req) => ({
  enabled: canUse(req.user), public: isPublic(), rules: RULES,
  items: canUse(req.user) ? await prisma.reward.findMany({
    where: { isActive: true }, orderBy: { cost: 'asc' },
    select: { id: true, title: true, description: true, imageUrl: true, cost: true, stock: true, perUser: true, needsAddress: true },
  }) : [],
})));
r.get('/me', requireAuth, wrap((req) => summary(req.user)));
r.get('/history', requireAuth, wrap((req) => history(req.user.id)));

const read = [requireAuth, perUser(150)];
r.post('/read/start', read, wrap((req) => readStart(req, req.body)));
r.post('/read/beat', read, wrap((req) => readBeat(req, req.body)));
r.post('/read/claim', read, wrap((req) => readClaim(req, req.body)));
r.post('/:id/redeem', requireAuth, perUser(20), wrap((req) => redeem(req, req.params.id, req.body)));

// ของรางวัลมีมูลค่าและมีข้อมูลติดต่อผู้ใช้ → เฉพาะ Admin (Moderator ดูไม่ได้)
r.get('/admin/overview', requireAuth, requireAdmin, wrap((req) => adminOverview(['SENT', 'REJECTED'].includes(req.query.status) ? req.query.status : 'PENDING')));
r.post('/admin/items', requireAuth, requireAdmin, wrap((req) => saveReward(null, req.body)));
r.patch('/admin/items/:id', requireAuth, requireAdmin, wrap((req) => saveReward(req.params.id, req.body)));
r.patch('/admin/redemptions/:id', requireAuth, requireAdmin, wrap((req) => handleRedemption(req.params.id, req.body)));
r.post('/admin/adjust', requireAuth, requireAdmin, wrap((req) => adjust(req.user.id, req.body)));

export default r;
