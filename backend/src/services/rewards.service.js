import crypto from 'crypto';
import axios from 'axios';
import prisma from '../config/prisma.js';

// ============================================================
// เหรียญติดจอ — กติกาทั้งหมดอยู่ที่ RULES (หน้า /rewards แสดงจากค่าเดียวกันนี้)
//
// กันบอทปั๊มเหรียญจากการอ่าน:
//   1) ต้องล็อกอิน · 2) server จับเวลาเอง (สัญญาณจากหน้าเว็บทุก 15 วิ ส่งถี่กว่านั้นไม่นับ)
//   3) อ่านได้ทีละบทความต่อบัญชี · 4) ต้องเลื่อนอ่านเกือบจบ · 5) กดรับเองพร้อมตรวจ Cloudflare Turnstile
//   6) จำกัดต่อวัน และเรื่องละครั้งเดียว · 7) เหรียญพักไว้ก่อนใช้ได้ · 8) แอดมินตรวจทุกการแลก (มีสัญญาณเตือน)
//
// env:
//   REWARDS_ENABLED=1              # เปิดให้ทุกคน — ไม่ตั้ง = เห็นเฉพาะทีมงาน (ไว้ทดลอง)
//   TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY   # จาก Cloudflare > Turnstile (ฟรี) — ต้องมีจึงจะเปิดให้ทุกคนได้
// ============================================================

export const RULES = {
  earn: {
    READ: { amount: 2, daily: 5, label: 'อ่านข่าวหรือบทความจบ' },
    RATE: { amount: 3, daily: 5, label: 'ให้คะแนนหนังหรือซีรีส์' },
    COMMENT: { amount: 5, daily: 5, label: 'แสดงความคิดเห็น' },
    REVIEW: { amount: 15, daily: 2, label: 'เขียนรีวิว' },
  },
  dailyMax: 60,
  commentMin: 20,
  reviewMin: 100,
  holdDays: 3,
  accountDays: 7, // อายุบัญชีขั้นต่ำก่อนแลก
  readDepth: 80,
};
const READ_CHARS_PER_SEC = 18; // ความเร็วอ่านภาษาไทยโดยประมาณ
const MIN_BEAT = 10; // วินาที — ส่งถี่กว่านี้ไม่นับ
const MAX_BEAT = 20; // หายไปนานกว่านี้ นับให้ไม่เกินเท่านี้
const BKK = 7 * 3600 * 1000;
const DAY = 864e5;
const BOT_UA = /bot|crawl|spider|headless|phantom|puppeteer|playwright|selenium|python|curl|wget|axios|node-fetch|okhttp|go-http|java\//i;

const turnstileReady = () => Boolean(process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);
const isStaff = (u) => u?.role === 'ADMIN' || u?.role === 'MODERATOR';
export const isPublic = () => process.env.REWARDS_ENABLED === '1' && turnstileReady();
export const canUse = (user) => isPublic() || isStaff(user);
export const isBotUa = (req) => { const ua = req.get('user-agent') || ''; return ua.length < 20 || BOT_UA.test(ua); };

const realIp = (req) => req.headers['cf-connecting-ip'] || req.ip;
export const hash = (v) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`rewards:${v}`).digest('hex').slice(0, 32);
const dayStart = () => new Date(Math.floor((Date.now() + BKK) / DAY) * DAY - BKK); // 00:00 เวลาไทย

export class RewardError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

// ล็อกต่อผู้ใช้: ยิงพร้อมกันหลายคำขอก็ทำทีละอัน (โควตา/ยอดคงเหลือไม่เพี้ยน)
const withLock = (userId, fn) => prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`coins:${userId}`}))`;
  return fn(tx);
});

// ใช้แลกได้ = เหรียญที่พ้นช่วงพัก - ที่ใช้ไป · pending = ยังพักอยู่
async function balanceOf(userId, db = prisma) {
  const now = new Date();
  const sum = async (where) => (await db.coinTx.aggregate({ where: { userId, voidedAt: null, ...where }, _sum: { amount: true } }))._sum.amount || 0;
  const [balance, pending] = await Promise.all([sum({ availableAt: { lte: now } }), sum({ availableAt: { gt: now } })]);
  return { balance, pending };
}

async function todayOf(userId, db = prisma) {
  // นับแถวที่ถูกยกเลิกด้วย — ลบแล้วเขียนใหม่วนไปไม่ช่วยให้ได้เพิ่ม
  const rows = await db.coinTx.groupBy({
    by: ['type'],
    where: { userId, type: { in: Object.keys(RULES.earn) }, createdAt: { gte: dayStart() } },
    _count: { _all: true }, _sum: { amount: true },
  });
  const count = Object.fromEntries(rows.map((r) => [r.type, r._count._all]));
  return { count, total: rows.reduce((n, r) => n + r._sum.amount, 0) };
}

// ให้เหรียญ — คืนจำนวนที่ได้ (0 = ไม่ได้: ครบโควตา/เคยได้แล้ว) ไม่โยน error ไปกวนการคอมเมนต์/ให้คะแนน
export async function award(req, type, refKey) {
  try {
    if (!canUse(req.user) || isBotUa(req)) return 0;
    const rule = RULES.earn[type];
    return await withLock(req.user.id, async (tx) => {
      const today = await todayOf(req.user.id, tx);
      if ((today.count[type] || 0) >= rule.daily || today.total + rule.amount > RULES.dailyMax) return 0;
      const { count } = await tx.coinTx.createMany({
        data: [{
          userId: req.user.id, type, amount: rule.amount, refKey,
          ipHash: hash(realIp(req)), availableAt: new Date(Date.now() + RULES.holdDays * DAY),
        }],
        skipDuplicates: true,
      });
      return count ? rule.amount : 0;
    });
  } catch (err) {
    console.warn(`[rewards] ให้เหรียญไม่สำเร็จ ${type} ${refKey}: ${err.message}`);
    return 0;
  }
}

// ยกเลิก/คืนเหรียญของรายการนั้น (ลบหรือซ่อนเนื้อหา)
export async function setVoided(userId, refKey, voided = true) {
  await prisma.coinTx.updateMany({
    where: { userId, refKey, voidedAt: voided ? null : { not: null } },
    data: { voidedAt: voided ? new Date() : null },
  }).catch((err) => console.warn(`[rewards] ปรับเหรียญไม่สำเร็จ ${refKey}: ${err.message}`));
}

// ข้อความจริงไหม: ตัดช่องว่าง/สัญลักษณ์ แล้วต้องยาวพอ และไม่ใช่ตัวซ้ำ ๆ (55555, ดีดีดีดี)
export function meaningful(text, min) {
  const letters = [...String(text || '').toLowerCase()].filter((c) => /[\p{L}\p{M}]/u.test(c));
  return letters.length >= min && new Set(letters).size >= Math.min(10, min / 2);
}

// คอมเมนต์ที่เหมือนของเดิมของตัวเอง (ก๊อปวางหลายที่) ไม่ได้เหรียญ
export async function awardComment(req, kind, targetId, content, ownTarget = false) {
  if (ownTarget || !canUse(req.user) || !meaningful(content, RULES.commentMin)) return 0;
  const [a, b] = await Promise.all([
    prisma.comment.count({ where: { userId: req.user.id, content } }),
    prisma.newsComment.count({ where: { userId: req.user.id, content } }),
  ]).catch(() => [9, 9]);
  if (a + b > 1) return 0; // 1 = อันที่เพิ่งส่ง
  return award(req, 'COMMENT', `comment:${kind}:${targetId}`);
}

// ---------- อ่านบทความ ----------
async function article(kind, id) {
  if (typeof id !== 'string') return null;
  if (kind === 'news') {
    const n = await prisma.newsArticle.findFirst({ where: { id, isPublished: true, publishedAt: { lte: new Date() } }, select: { content: true } });
    return n && { chars: n.content.length };
  }
  if (kind === 'list') {
    const l = await prisma.topList.findFirst({ where: { id, isPublished: true }, select: { intro: true, items: true } });
    return l && { chars: l.intro.length + l.items.reduce((n, i) => n + (i.blurb || '').length, 0) };
  }
  return null;
}
const refOf = (kind, id) => `read:${kind}:${id}`;

export async function readStart(req, { kind, id }) {
  if (!canUse(req.user)) return { state: 'off' };
  if (isBotUa(req)) throw new RewardError('not_allowed', 403);
  const a = await article(kind, id);
  if (!a) throw new RewardError('not_found', 404);
  const [done, today] = await Promise.all([
    prisma.coinTx.findUnique({ where: { userId_refKey: { userId: req.user.id, refKey: refOf(kind, id) } }, select: { id: true } }),
    todayOf(req.user.id),
  ]);
  if (done) return { state: 'done' };
  if ((today.count.READ || 0) >= RULES.earn.READ.daily || today.total + RULES.earn.READ.amount > RULES.dailyMax) return { state: 'capped' };

  const needSec = Math.round(Math.min(120, Math.max(30, (a.chars / READ_CHARS_PER_SEC) * 0.5)));
  const cur = await prisma.readSession.findUnique({ where: { userId: req.user.id } });
  // เปิดเรื่องเดิมซ้ำ (รีเฟรช) → อ่านต่อจากเดิม
  if (cur && cur.kind === kind && cur.itemId === id && Date.now() - cur.lastBeatAt.getTime() < 30 * 60_000) {
    await prisma.readSession.update({ where: { userId: req.user.id }, data: { lastBeatAt: new Date() } });
    return { state: 'reading', need: cur.needSec, active: cur.activeSec, amount: RULES.earn.READ.amount };
  }
  const fresh = { kind, itemId: id, needSec, activeSec: 0, depth: 0, startedAt: new Date(), lastBeatAt: new Date() };
  await prisma.readSession.upsert({ where: { userId: req.user.id }, create: { userId: req.user.id, ...fresh }, update: fresh });
  return { state: 'reading', need: needSec, active: 0, amount: RULES.earn.READ.amount };
}

const isReady = (s) => s.activeSec >= s.needSec && s.depth >= RULES.readDepth;

export async function readBeat(req, { kind, id, depth }) {
  if (!canUse(req.user) || isBotUa(req)) throw new RewardError('not_allowed', 403);
  return withLock(req.user.id, async (tx) => {
    const s = await tx.readSession.findUnique({ where: { userId: req.user.id } });
    if (!s || s.kind !== kind || s.itemId !== id) return { state: 'moved' }; // ไปอ่านเรื่องอื่นในแท็บอื่นแล้ว
    const gap = (Date.now() - s.lastBeatAt.getTime()) / 1000;
    const d = Math.max(s.depth, Math.min(100, Math.max(0, Math.round(Number(depth) || 0))));
    const next = await tx.readSession.update({
      where: { userId: req.user.id },
      data: gap >= MIN_BEAT
        ? { activeSec: s.activeSec + Math.round(Math.min(gap, MAX_BEAT)), lastBeatAt: new Date(), depth: d }
        : { depth: d }, // ส่งถี่เกิน → ไม่นับเวลา
    });
    return { state: 'reading', need: next.needSec, active: next.activeSec, ready: isReady(next) };
  });
}

export async function readClaim(req, { kind, id, turnstile }) {
  if (!canUse(req.user) || isBotUa(req)) throw new RewardError('not_allowed', 403);
  const s = await prisma.readSession.findUnique({ where: { userId: req.user.id } });
  if (!s || s.kind !== kind || s.itemId !== id || !isReady(s)) throw new RewardError('not_ready');
  await verifyHuman(req, turnstile);
  const amount = await award(req, 'READ', refOf(kind, id));
  await prisma.readSession.deleteMany({ where: { userId: req.user.id, itemId: id } });
  return { amount };
}

// ---------- ตรวจว่าเป็นคน ----------
export async function verifyHuman(req, token) {
  if (!turnstileReady()) {
    if (isStaff(req.user)) return; // ช่วงทดลองของทีมงาน
    throw new RewardError('not_allowed', 403);
  }
  if (typeof token !== 'string' || !token || token.length > 2048) throw new RewardError('human_check');
  const ok = await axios.post('https://challenges.cloudflare.com/turnstile/v0/siteverify',
    { secret: process.env.TURNSTILE_SECRET_KEY, response: token, remoteip: req.headers['cf-connecting-ip'] }, { timeout: 10000 })
    .then((r) => r.data?.success === true).catch(() => false);
  if (!ok) throw new RewardError('human_check');
}

// ---------- หน้าผู้ใช้ ----------
export async function summary(user) {
  if (!canUse(user)) return { enabled: false };
  const [b, today] = await Promise.all([balanceOf(user.id), todayOf(user.id)]);
  return { enabled: true, ...b, today, turnstileKey: turnstileReady() ? process.env.TURNSTILE_SITE_KEY : null };
}

export async function history(userId) {
  const [txs, redemptions] = await Promise.all([
    prisma.coinTx.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' }, take: 50,
      select: { id: true, type: true, amount: true, note: true, availableAt: true, voidedAt: true, createdAt: true },
    }),
    prisma.redemption.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' }, take: 30,
      select: { id: true, rewardTitle: true, cost: true, status: true, message: true, createdAt: true },
    }),
  ]);
  return { txs, redemptions };
}

const clean = (v, max) => String(v ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, max);

export async function redeem(req, rewardId, body) {
  const { user } = req;
  if (!canUse(user)) throw new RewardError('not_allowed', 403);
  if (isPublic() && isStaff(user)) throw new RewardError('staff_not_allowed', 403); // ทีมงานทดลองแลกได้เฉพาะก่อนเปิดจริง
  if (body.accept !== true) throw new RewardError('accept_required');
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { createdAt: true } });
  if (Date.now() - me.createdAt.getTime() < RULES.accountDays * DAY) throw new RewardError('account_too_new');
  const reward = await prisma.reward.findFirst({ where: { id: rewardId, isActive: true } });
  if (!reward) throw new RewardError('not_found', 404);

  const contact = { name: clean(body.name, 100), phone: String(body.phone ?? '').replace(/\D/g, '') };
  if (contact.name.length < 2) throw new RewardError('name_required');
  if (!/^0\d{8,9}$/.test(contact.phone)) throw new RewardError('phone_invalid');
  if (reward.needsAddress) {
    contact.address = clean(body.address, 500);
    if (contact.address.length < 20) throw new RewardError('address_required');
  }
  await verifyHuman(req, body.turnstile);

  return withLock(user.id, async (tx) => {
    const used = await tx.redemption.count({ where: { userId: user.id, rewardId, status: { not: 'REJECTED' } } });
    if (used >= reward.perUser) throw new RewardError('limit_reached');
    const { balance } = await balanceOf(user.id, tx);
    if (balance < reward.cost) throw new RewardError('not_enough');
    // หักสต็อกแบบมีเงื่อนไข — คนแลกชิ้นสุดท้ายพร้อมกันได้คนเดียว · ราคาเปลี่ยนระหว่างกด → ไม่หักเกินที่เห็น
    const { count } = await tx.reward.updateMany({ where: { id: rewardId, isActive: true, cost: reward.cost, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } });
    if (!count) throw new RewardError('out_of_stock');
    const r = await tx.redemption.create({
      data: { userId: user.id, rewardId, rewardTitle: reward.title, cost: reward.cost, contact, phoneHash: hash(contact.phone) },
    });
    await tx.coinTx.create({ data: { userId: user.id, type: 'REDEEM', amount: -reward.cost, refKey: `redeem:${r.id}`, note: reward.title, ipHash: hash(realIp(req)) } });
    return { id: r.id, status: r.status };
  });
}

// ---------- หลังบ้าน ----------
// สัญญาณเตือนต่อรายการแลก ช่วยแอดมินตัดสินใจ (ไม่ปฏิเสธอัตโนมัติ — คนในบ้าน/เน็ตมือถืออาจใช้ IP เดียวกัน)
async function riskOf(r) {
  const since = new Date(Date.now() - 60 * DAY);
  const [mine, phone, comments] = await Promise.all([
    prisma.coinTx.findMany({ where: { userId: r.userId, createdAt: { gte: since } }, select: { type: true, amount: true, ipHash: true, createdAt: true, voidedAt: true } }),
    r.phoneHash ? prisma.redemption.findMany({ where: { phoneHash: r.phoneHash, userId: { not: r.userId } }, distinct: ['userId'], select: { userId: true } }) : [],
    prisma.comment.count({ where: { userId: r.userId } }),
  ]);
  const ips = [...new Set(mine.map((t) => t.ipHash).filter(Boolean))];
  const shared = ips.length ? await prisma.coinTx.findMany({ where: { ipHash: { in: ips }, userId: { not: r.userId }, createdAt: { gte: since } }, distinct: ['userId'], select: { userId: true } }) : [];
  const earned = mine.filter((t) => RULES.earn[t.type]);
  const by = {};
  for (const t of earned) if (!t.voidedAt) by[t.type] = (by[t.type] || 0) + t.amount;
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  const hours = new Set(earned.map((t) => new Date(t.createdAt.getTime() + BKK).getUTCHours())).size;
  const ageDays = Math.floor((Date.now() - r.user.createdAt.getTime()) / DAY);
  const flags = [
    phone.length && `เบอร์นี้ใช้กับอีก ${phone.length} บัญชี`,
    shared.length >= 2 && `มีอีก ${shared.length} บัญชีรับเหรียญจากเครือข่ายเดียวกัน`,
    total > 0 && (by.READ || 0) / total > 0.9 && 'ได้เหรียญจากการอ่านเกือบทั้งหมด ไม่มีส่วนร่วมอย่างอื่น',
    hours >= 20 && 'มีการรับเหรียญแทบทุกชั่วโมงของวัน',
    earned.filter((t) => t.voidedAt).length >= 3 && 'เคยถูกยกเลิกเหรียญหลายครั้ง',
    ageDays < 21 && `บัญชีอายุ ${ageDays} วัน`,
  ].filter(Boolean);
  return { by, flags, comments };
}

export async function adminOverview(status = 'PENDING') {
  const [rewards, rows, pending, out] = await Promise.all([
    prisma.reward.findMany({ orderBy: [{ isActive: 'desc' }, { cost: 'asc' }], include: { _count: { select: { redemptions: true } } } }),
    prisma.redemption.findMany({
      where: { status }, orderBy: { createdAt: status === 'PENDING' ? 'asc' : 'desc' }, take: 50,
      include: { user: { select: { id: true, username: true, displayName: true, isBanned: true, createdAt: true } } },
    }),
    prisma.redemption.count({ where: { status: 'PENDING' } }),
    prisma.coinTx.aggregate({ where: { voidedAt: null }, _sum: { amount: true } }),
  ]);
  const redemptions = await Promise.all(rows.map(async (r) => ({ ...r, phoneHash: undefined, risk: await riskOf(r) })));
  return {
    rewards, redemptions, pending, outstanding: out._sum.amount || 0,
    config: { public: isPublic(), flag: process.env.REWARDS_ENABLED === '1', turnstile: turnstileReady() },
  };
}

export async function saveReward(id, body) {
  const int = (v, min, max) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw new RewardError('invalid_number'); return n; };
  const data = {};
  if (body.title !== undefined) { data.title = clean(body.title, 120); if (!data.title) throw new RewardError('title_required'); }
  if (body.description !== undefined) data.description = String(body.description || '').trim().slice(0, 1000) || null;
  if (body.imageUrl !== undefined) {
    const u = String(body.imageUrl || '').trim();
    if (u && !/^(https:\/\/|\/uploads\/)/.test(u)) throw new RewardError('invalid_image');
    data.imageUrl = u || null;
  }
  if (body.cost !== undefined) data.cost = int(body.cost, 1, 1_000_000);
  if (body.stock !== undefined) data.stock = int(body.stock, 0, 100_000);
  if (body.perUser !== undefined) data.perUser = int(body.perUser, 1, 1000);
  if (body.needsAddress !== undefined) data.needsAddress = body.needsAddress === true;
  if (body.isActive !== undefined) data.isActive = body.isActive === true;
  if (id) return prisma.reward.update({ where: { id }, data });
  if (!data.title || !data.cost) throw new RewardError('title_required');
  return prisma.reward.create({ data });
}

export async function handleRedemption(id, { status, message }) {
  if (!['SENT', 'REJECTED'].includes(status)) throw new RewardError('invalid_status');
  const text = String(message || '').trim().slice(0, 1000) || null;
  if (status === 'REJECTED' && !text) throw new RewardError('reason_required');
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.redemption.updateMany({ where: { id, status: 'PENDING' }, data: { status, message: text, handledAt: new Date() } });
    if (!count) throw new RewardError('already_handled', 409);
    const r = await tx.redemption.findUnique({ where: { id } });
    if (status === 'REJECTED') {
      await tx.coinTx.create({ data: { userId: r.userId, type: 'REFUND', amount: r.cost, refKey: `refund:${id}`, note: r.rewardTitle } });
      await tx.reward.update({ where: { id: r.rewardId }, data: { stock: { increment: 1 } } });
    }
    await tx.notification.createMany({
      data: [{
        userId: r.userId, key: `redeem:${id}`, url: '/rewards',
        title: status === 'SENT' ? `🎁 ส่งของรางวัลแล้ว: ${r.rewardTitle}` : `คืนเหรียญแล้ว: ${r.rewardTitle}`,
        body: status === 'SENT' ? 'ดูรายละเอียดได้ในหน้าเหรียญของฉัน' : text.slice(0, 120),
      }],
      skipDuplicates: true,
    });
    return { ok: true };
  });
}

// ปรับเหรียญเอง (กิจกรรมพิเศษ / ยึดเหรียญที่ได้จากบอท) — ต้องมีเหตุผล ผู้ใช้เห็นในประวัติ
export async function adjust(adminId, { username, amount, note }) {
  const n = Number(amount);
  const reason = clean(note, 200);
  if (!Number.isInteger(n) || !n || Math.abs(n) > 100_000) throw new RewardError('invalid_number');
  if (!reason) throw new RewardError('reason_required');
  const user = await prisma.user.findUnique({ where: { username: String(username || '').trim() }, select: { id: true } });
  if (!user) throw new RewardError('user_not_found', 404);
  await prisma.coinTx.create({ data: { userId: user.id, type: 'ADJUST', amount: n, refKey: `adjust:${adminId}:${crypto.randomUUID()}`, note: reason } });
  return balanceOf(user.id);
}

// ลบข้อมูลติดต่อของรายการที่ปิดเกิน 90 วัน (PDPA) + แฮช IP ที่เก่าเกิน 90 วัน
export async function purgePersonalData() {
  const old = new Date(Date.now() - 90 * DAY);
  const [a, b] = await Promise.all([
    prisma.$executeRaw`UPDATE "Redemption" SET contact = NULL, "phoneHash" = NULL WHERE "handledAt" < ${old} AND (contact IS NOT NULL OR "phoneHash" IS NOT NULL)`,
    prisma.coinTx.updateMany({ where: { createdAt: { lt: old }, ipHash: { not: null } }, data: { ipHash: null } }),
  ]);
  if (a || b.count) console.log(`[rewards] ลบข้อมูลติดต่อเก่า ${a} รายการ, แฮช IP ${b.count} รายการ`);
}
