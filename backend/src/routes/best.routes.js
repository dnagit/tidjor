import { Router } from 'express';
import prisma from '../config/prisma.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { LIKE_MIN } from '../services/movieStats.service.js';

// ============================================================
// หนัง/ซีรีส์แห่งปี — อันดับจากคะแนนของสมาชิกจริงเท่านั้น (ไม่นับบัญชีบอท AI)
//   1 คน 1 คะแนนต่อเรื่อง (Review unique userId+movieId) · ทุกคะแนนมีน้ำหนักเท่ากัน (ค่าเฉลี่ยตรง ๆ)
//   ติดอันดับเมื่อมีสมาชิกให้คะแนนอย่างน้อย MIN_VOTES คน (กัน 1 คนให้ 10 แล้วขึ้นที่ 1)
//   GET /api/best/2026?type=movie|tv     อันดับ + เรื่องให้โหวต
//   GET /api/best/2026/mine?type=...      คะแนนที่ฉันให้ไว้ (ต้องเข้าสู่ระบบ)
// ============================================================

const r = Router();
const MIN_VOTES = Number(process.env.BEST_MIN_VOTES || LIKE_MIN);
const POOL = 60;
const TTL = 60e3;
const cache = new Map();

const card = { id: true, slug: true, title: true, titleTh: true, posterUrl: true, mediaType: true, releaseDate: true, likeCount: true };

function parse(req) {
  const year = Number(req.params.year);
  const now = new Date().getUTCFullYear();
  if (!Number.isInteger(year) || year < 2020 || year > now) return null;
  const type = req.query.type === 'tv' ? 'tv' : 'movie';
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year + 1, 0, 1));
  const until = to < new Date() ? to : new Date(); // ให้คะแนนได้เฉพาะเรื่องที่ฉายแล้ว
  return { year, type, from, to, until };
}

// เรื่องของปีนั้น: หนัง = เข้าฉายในปี · ซีรีส์ = เริ่มฉาย หรือซีซั่นใหม่ ในปี (เฉพาะเรื่องที่เริ่มไม่เกิน 5 ปี — ไม่เอารายการยาวอย่าง Kamen Rider)
const since5 = (from) => new Date(Date.UTC(from.getUTCFullYear() - 5, 0, 1));
const inYear = ({ type, from, until }) => ({
  isPublished: true,
  mediaType: type,
  posterUrl: { not: null },
  OR: type === 'tv'
    ? [{ releaseDate: { gte: from, lt: until } }, { latestSeasonAt: { gte: from, lt: until }, releaseDate: { gte: since5(from) } }]
    : [{ releaseDate: { gte: from, lt: until } }],
});

async function build(p) {
  const { type, from, until } = p;
  // ค่าเฉลี่ยจากสมาชิกจริง (ไม่ใช่บอท) ต่อเรื่อง
  const rows = await prisma.$queryRaw`
    SELECT r."movieId" AS id, avg(r.rating)::float AS avg, count(*)::int AS n
    FROM "Review" r
    JOIN "User" u ON u.id = r."userId"
    JOIN "Movie" m ON m.id = r."movieId"
    WHERE NOT u."isBot" AND r."isPublished" AND NOT r."isHidden"
      AND m."isPublished" AND m."mediaType" = ${type}::"MediaType"
      AND ((m."releaseDate" >= ${from} AND m."releaseDate" < ${until})
        OR (${type} = 'tv' AND m."latestSeasonAt" >= ${from} AND m."latestSeasonAt" < ${until} AND m."releaseDate" >= ${since5(from)}))
    GROUP BY r."movieId"`;
  const voters = await prisma.$queryRaw`
    SELECT count(DISTINCT r."userId")::int AS n
    FROM "Review" r JOIN "User" u ON u.id = r."userId" JOIN "Movie" m ON m.id = r."movieId"
    WHERE NOT u."isBot" AND r."isPublished" AND NOT r."isHidden"
      AND m."isPublished" AND m."mediaType" = ${type}::"MediaType"
      AND ((m."releaseDate" >= ${from} AND m."releaseDate" < ${until})
        OR (${type} = 'tv' AND m."latestSeasonAt" >= ${from} AND m."latestSeasonAt" < ${until} AND m."releaseDate" >= ${since5(from)}))`;

  const stat = new Map(rows.map((x) => [x.id, x]));
  const rankedIds = rows.filter((x) => x.n >= MIN_VOTES)
    .sort((a, b) => b.avg - a.avg || b.n - a.n).slice(0, 20).map((x) => x.id);
  const risingIds = rows.filter((x) => x.n < MIN_VOTES)
    .sort((a, b) => b.n - a.n || b.avg - a.avg).slice(0, 12).map((x) => x.id);

  const [rankedRows, risingRows, pool] = await Promise.all([
    prisma.movie.findMany({ where: { id: { in: rankedIds } }, select: card }),
    prisma.movie.findMany({ where: { id: { in: risingIds } }, select: card }),
    // เรื่องให้โหวต: มีคนให้คะแนนเยอะ/ดังในเว็บก่อน
    prisma.movie.findMany({ where: inYear(p), select: card, orderBy: [{ likeCount: 'desc' }, { popularity: 'desc' }], take: POOL }),
  ]);
  const withStat = (m) => {
    const s = stat.get(m.id);
    return { ...m, votes: s?.n || 0, score: s ? Math.round(s.avg * 10) / 10 : null };
  };
  const byOrder = (ids, list) => { const map = new Map(list.map((m) => [m.id, m])); return ids.map((id) => map.get(id)).filter(Boolean).map(withStat); };
  return {
    year: p.year,
    type,
    minVotes: MIN_VOTES,
    voters: voters[0]?.n || 0,
    ratings: rows.reduce((n, x) => n + x.n, 0),
    ranked: byOrder(rankedIds, rankedRows),
    rising: byOrder(risingIds, risingRows),
    pool: pool.map(withStat),
  };
}

r.get('/:year', async (req, res, next) => {
  try {
    const p = parse(req);
    if (!p) return res.status(404).json({ error: 'not_found' });
    const key = `${p.year}:${p.type}`;
    const hit = cache.get(key);
    if (hit && hit.at > Date.now() - TTL) return res.json(hit.data);
    const data = await build(p);
    cache.set(key, { at: Date.now(), data });
    res.set('Cache-Control', 'public, max-age=60');
    res.json(data);
  } catch (err) { next(err); }
});

// คะแนนของฉันในเรื่องของปีนั้น → { ratings: { movieId: rating } }
r.get('/:year/mine', requireAuth, async (req, res, next) => {
  try {
    const p = parse(req);
    if (!p) return res.status(404).json({ error: 'not_found' });
    const mine = await prisma.review.findMany({
      where: { userId: req.user.id, movie: inYear(p) },
      select: { movieId: true, rating: true, content: true },
    });
    res.set('Cache-Control', 'private, no-store');
    res.json({ ratings: Object.fromEntries(mine.map((x) => [x.movieId, { rating: x.rating, hasText: !!x.content }])) });
  } catch (err) { next(err); }
});

export default r;
