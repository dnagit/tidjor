import { Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import slugify from 'slugify';
import * as tmdb from '../services/tmdb.service.js';
import { fillCastIds } from '../services/people.service.js';
import { ensureWatchProviders, hasProviders } from '../services/watchProviders.service.js';
import { searchMovies, invalidateSearchIndex } from '../services/search.service.js';
import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';

// ===== Public =====
// ซีรีส์ใกล้ออน: ตัดข่าว/ทอล์กโชว์/เรียลลิตี้ (ขึ้น "ซีซั่นใหม่" ทุกปี) และซีซั่นเกิน 10 (รายการยาว/การ์ตูนเด็ก)
const SEASON_SKIP_GENRES = ['news', 'talk', 'reality'];
const SEASON_MAX = 10;

export async function list(req, res, next) {
  try {
    const {
      q, genre, year, released, lang, type, from, to, order = 'desc', seasons,
      page = 1, limit = 20,
    } = req.query;
    // มีคำค้น → ค่าเริ่มต้นเรียงตามความใกล้เคียง (relevance)
    const sort = req.query.sort || (q ? 'relevance' : 'popularity');

    const take = Math.min(Number(limit), 50);
    const skip = (Number(page) - 1) * take;

    const where = { isPublished: true };
    // ค้นแบบทนพิมพ์ผิด (search.service) → ได้ id ที่ตรงพร้อมคะแนนความใกล้เคียง
    let ranked = null;
    if (q && String(q).trim()) {
      ranked = await searchMovies(String(q), { limit: 600 });
      where.id = { in: ranked.map((r) => r.id) };
    }
    if (genre) where.genres = { some: { genre: { slug: genre } } };
    if (year) {
      const y = Number(year);
      where.releaseDate = {
        gte: new Date(`${y}-01-01`),
        lt: new Date(`${y + 1}-01-01`),
      };
    }

    // หนังเข้าใหม่: เฉพาะที่ฉายแล้ว (releaseDate ≤ วันนี้)
    if ((released === '1' || released === 'true') && !where.releaseDate) {
      where.releaseDate = { lte: new Date() };
    }

    // ช่วงวันฉาย from/to (YYYY-MM-DD) — ใช้ในหน้าเข้าฉายเร็ว ๆ นี้ (/upcoming)
    const fromDate = from && new Date(from);
    const toDate = to && new Date(to);
    if (!where.releaseDate && (fromDate || toDate)) {
      where.releaseDate = {};
      if (fromDate && !Number.isNaN(fromDate.getTime())) where.releaseDate.gte = fromDate;
      if (toDate && !Number.isNaN(toDate.getTime())) where.releaseDate.lte = toDate;
    }

    // seasons=1 (ซีรีส์ + from/to): นับซีซั่นใหม่ของซีรีส์เก่าด้วย — วันที่ที่ใช้ = วันออนของซีซั่นที่อยู่ในช่วง
    const withSeasons = (seasons === '1' || seasons === 'true') && type === 'tv' && where.releaseDate && !year && !ranked;
    if (withSeasons) {
      const range = where.releaseDate;
      delete where.releaseDate;
      where.OR = [{ releaseDate: range }, { latestSeasonAt: range }];
      // ตัดข่าว/ทอล์กโชว์/เรียลลิตี้ — รายการพวกนี้ขึ้น "ซีซั่นใหม่" ทุกปี ไม่ใช่ซีรีส์ที่คนรอ
      where.AND = [...(where.AND || []), { genres: { none: { genre: { slug: { in: SEASON_SKIP_GENRES } } } } }];
    }

    // กรองตามภาษาต้นฉบับ เช่น lang=th (หนังไทย)
    if (lang) where.originalLanguage = lang;

    // type=movie (หนัง) | type=tv (ซีรีส์) — ไม่ระบุ = ทั้งหมด
    if (type === 'movie' || type === 'tv') where.mediaType = type;

    const select = {
      id: true, slug: true, title: true, titleTh: true, posterUrl: true,
      releaseDate: true, averageRating: true, likePercent: true, likeCount: true, tmdbRating: true, tmdbVotes: true, rtScore: true, ratingCount: true, reviewCount: true,
      mediaType: true, numberOfSeasons: true, latestSeason: true, latestSeasonAt: true, popularity: true,
      genres: { select: { genre: { select: { name: true, nameTh: true, slug: true } } } },
    };

    let items;
    let total;
    if (withSeasons) {
      // วันที่ของแต่ละเรื่อง = ซีซั่นแรก ถ้าอยู่ในช่วง ไม่งั้นซีซั่นล่าสุด → เรียงและแบ่งหน้าในหน่วยความจำ (ในช่วงไม่กี่เดือนมีไม่มาก)
      const inRange = (d) => d && (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
      const all = (await prisma.movie.findMany({ where, select, take: 1000 })).map((m) => {
        const season = !inRange(m.releaseDate) && inRange(m.latestSeasonAt);
        return { ...m, airDate: season ? m.latestSeasonAt : m.releaseDate, airSeason: season ? m.latestSeason : 1 };
      }).filter((m) => m.airSeason <= SEASON_MAX); // ซีซั่นเกิน 10 = รายการยาว/การ์ตูนเด็กที่ทำต่อทุกปี
      const dir = order === 'asc' ? 1 : -1;
      all.sort((a, b) => dir * (a.airDate - b.airDate) || b.popularity - a.popularity || a.id.localeCompare(b.id));
      total = all.length;
      items = all.slice(skip, skip + take);
    } else if (ranked && sort === 'relevance') {
      // เรียงตามคะแนนค้นหา (ผลลัพธ์ไม่เกิน 600 เรื่อง → กรองแล้วแบ่งหน้าในหน่วยความจำ)
      const rank = new Map(ranked.map((r, i) => [r.id, i]));
      const all = await prisma.movie.findMany({ where, select });
      all.sort((a, b) => rank.get(a.id) - rank.get(b.id));
      total = all.length;
      items = all.slice(skip, skip + take);
    } else {
      const allowedSorts = ['popularity', 'averageRating', 'releaseDate', 'createdAt', 'reviewCount'];
      const sortKey = allowedSorts.includes(sort) ? sort : 'popularity';
      // ต่อท้ายด้วย id — ไม่งั้นเรื่องที่ค่าเท่ากันสลับที่ไปมาระหว่างหน้า (เห็นซ้ำ/หายไปตอนเปลี่ยนหน้า)
      const orderBy = [{ [sortKey]: order === 'asc' ? 'asc' : 'desc' }, { id: 'asc' }];
      [items, total] = await Promise.all([
        prisma.movie.findMany({ where, orderBy, take, skip, select }),
        prisma.movie.count({ where }),
      ]);
    }

    res.json({
      items: items.map(m => ({
        ...m,
        genres: m.genres.map(g => g.genre),
      })),
      total,
      page: Number(page),
      totalPages: Math.ceil(total / take),
    });
  } catch (err) { next(err); }
}

// ปฏิทินรายเดือน /upcoming/series/2026-12 — ทุกเรื่องที่ออน (หรือออนซีซั่นใหม่) ในเดือนนั้น พร้อมภาษาและแพลตฟอร์มที่ดูได้
export async function calendar(req, res, next) {
  try {
    const type = req.query.type === 'tv' ? 'tv' : 'movie';
    const mm = /^(\d{4})-(\d{2})$/.exec(String(req.query.month || ''));
    if (!mm || +mm[2] < 1 || +mm[2] > 12) return res.status(400).json({ error: 'bad_month' });
    const items = await calendarItems(type, `${mm[1]}-${mm[2]}`);
    res.set('Cache-Control', 'public, max-age=1800');
    res.json({ month: `${mm[1]}-${mm[2]}`, type, items });
  } catch (err) { next(err); }
}

// หนัง/ซีรีส์ที่ฉาย/ออน (รวมซีซั่นใหม่) ในเดือน YYYY-MM — ใช้ทั้ง API ปฏิทินและระบบสร้างโพสต์
export async function calendarItems(type, month) {
  {
    const mm = /^(\d{4})-(\d{2})$/.exec(month);
    const from = new Date(Date.UTC(+mm[1], +mm[2] - 1, 1));
    const to = new Date(Date.UTC(+mm[1], +mm[2], 1));
    const range = { gte: from, lt: to };
    const where = { isPublished: true, mediaType: type, posterUrl: { not: null } };
    if (type === 'tv') {
      where.OR = [{ releaseDate: range }, { latestSeasonAt: range }];
      where.genres = { none: { genre: { slug: { in: SEASON_SKIP_GENRES } } } };
    } else {
      where.releaseDate = range;
    }
    const rows = await prisma.movie.findMany({
      where,
      take: 400,
      orderBy: { popularity: 'desc' },
      select: {
        id: true, slug: true, title: true, titleTh: true, titleEn: true, posterUrl: true, releaseDate: true,
        averageRating: true, likePercent: true, likeCount: true, tmdbRating: true, tmdbVotes: true, rtScore: true, ratingCount: true, reviewCount: true, mediaType: true, numberOfSeasons: true,
        latestSeason: true, latestSeasonAt: true, popularity: true, originalLanguage: true, watchProviders: true,
        genres: { select: { genre: { select: { name: true, nameTh: true, slug: true } } } },
      },
    });
    const inRange = (d) => d && d >= from && d < to;
    const items = rows.map(({ watchProviders, ...m }) => {
      const season = type === 'tv' && !inRange(m.releaseDate) && inRange(m.latestSeasonAt);
      const stream = Array.isArray(watchProviders?.stream) ? watchProviders.stream : [];
      return {
        ...m,
        genres: m.genres.map((g) => g.genre),
        airDate: season ? m.latestSeasonAt : m.releaseDate,
        airSeason: season ? m.latestSeason : 1,
        providers: [...new Set(stream.map((p) => p?.name).filter(Boolean))].slice(0, 3),
      };
    }).filter((m) => m.airSeason <= SEASON_MAX);
    items.sort((a, b) => a.airDate - b.airDate || b.popularity - a.popularity);
    return items;
  }
}

// ตารางซีรีส์ที่กำลังออน (airDays จาก airSchedule.service) — หน้า /schedule และ /schedule/[day]
export async function schedule(req, res, next) {
  try {
    const items = await scheduleItems();
    res.set('Cache-Control', 'public, max-age=1800');
    res.json({ items });
  } catch (err) { next(err); }
}

// ซีรีส์ที่กำลังออน เรียงตามที่คนไทยดู — ใช้ทั้ง API ตารางและระบบสร้างโพสต์
export async function scheduleItems() {
  {
    const rows = await prisma.movie.findMany({
      where: {
        isPublished: true, mediaType: 'tv', posterUrl: { not: null }, airDays: { isEmpty: false },
        // ไม่เอารายการข่าว/ทอล์ก/เรียลลิตี้ (รวมกีฬา/มวยปล้ำ) และการ์ตูนเด็ก
        genres: { none: { genre: { slug: { in: [...SEASON_SKIP_GENRES, 'kids'] } } } },
      },
      take: 800,
      orderBy: { popularity: 'desc' },
      select: {
        id: true, slug: true, title: true, titleTh: true, titleEn: true, posterUrl: true, releaseDate: true,
        averageRating: true, likePercent: true, likeCount: true, tmdbRating: true, tmdbVotes: true, rtScore: true, ratingCount: true, reviewCount: true, mediaType: true, numberOfSeasons: true,
        latestSeason: true, popularity: true, originalLanguage: true, watchProviders: true,
        airDays: true, nextEpisodeAt: true, nextEpisodeNo: true, lastEpisodeAt: true,
        genres: { select: { genre: { select: { slug: true } } } },
      },
    });
    // เรียงตามที่คนไทยดู: ละครเกาหลี/ไทย → จีน → มีชื่อไทย → ญี่ปุ่น → ฝรั่ง แล้วค่อยความนิยม
    // ละครยาวรายวันของยุโรป/แอฟริกาใต้ ฯลฯ ที่ไม่มีชื่อไทย → ไม่แสดง
    const LANG_SCORE = { ko: 4, th: 4, zh: 3, ja: 1.5, en: 0.5 };
    const score = (m) => (LANG_SCORE[m.originalLanguage] || 0) + (THAI.test(m.titleTh || m.title || '') ? 2 : 0)
      + (m.reviewCount > 0 ? 1 : 0) + Math.min(Math.log10(1 + (m.popularity || 0)), 3) * 0.5
      - (m.genres.some((g) => g.genre.slug === 'animation') ? 1 : 0);
    const kept = rows.filter((m) => LANG_SCORE[m.originalLanguage] !== undefined || THAI.test(m.titleTh || m.title || ''))
      .sort((a, b) => score(b) - score(a));
    const items = kept.map(({ watchProviders, genres, ...m }) => {
      const stream = Array.isArray(watchProviders?.stream) ? watchProviders.stream : [];
      return { ...m, providers: [...new Set(stream.map((p) => p?.name).filter(Boolean))].slice(0, 3) };
    });
    return items;
  }
}

// ค้นหาแบบพิมพ์ไปแนะนำไป (ช่องค้นหาด้านบน) — ผลน้อย ตอบเร็ว
export async function suggest(req, res, next) {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ items: [] });
    const ranked = await searchMovies(q, { limit: 8 });
    const rows = await prisma.movie.findMany({
      where: { id: { in: ranked.map((r) => r.id) } },
      select: { id: true, slug: true, title: true, titleTh: true, titleEn: true, posterUrl: true, releaseDate: true, mediaType: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    res.json({ items: ranked.map((r) => byId.get(r.id)).filter(Boolean) });
  } catch (err) { next(err); }
}

// หน้าที่ "มีเนื้อหาพอ" ให้ Google เก็บ (noindex + ไม่อยู่ใน sitemap ถ้าไม่ผ่าน — ให้ Google ใช้โควตากับหน้าดี ๆ):
// - มีรีวิว / ข่าว / คลิป ของเราเอง → ผ่านเสมอ
// - ไม่งั้นต้องมีเรื่องย่อภาษาไทย (≥ 60 ตัวอักษร) + โปสเตอร์ และเป็นเรื่องที่คนไทยน่าจะค้น:
//   มีชื่อไทย หรือ ดังพอ (TMDB popularity ≥ 2) หรือ ออก/ออนซีซั่นใหม่ภายใน 2 ปี
const THAI = /[\u0E00-\u0E7F]/;
const INDEX_MIN_OVERVIEW = 60;
const INDEX_MIN_POPULARITY = 2;
const recentCutoff = () => new Date(Date.now() - 2 * 365 * 24 * 3600 * 1000);
function basicIndexable(m) {
  if (m.reviewCount > 0) return true;
  const ov = THAI.test(m.overviewTh || '') ? m.overviewTh : THAI.test(m.overview || '') ? m.overview : '';
  if (ov.trim().length < INDEX_MIN_OVERVIEW || !m.posterUrl) return false;
  const cut = recentCutoff();
  return THAI.test(m.titleTh || '') || THAI.test(m.title || '') || (m.popularity || 0) >= INDEX_MIN_POPULARITY
    || (m.releaseDate && m.releaseDate >= cut) || (m.latestSeasonAt && m.latestSeasonAt >= cut);
}
async function isIndexable(movie) {
  if (basicIndexable(movie)) return true;
  const [news, clips] = await Promise.all([
    prisma.newsArticle.count({ where: { movieId: movie.id, isPublished: true } }),
    prisma.clip.count({ where: { movieId: movie.id, isPublished: true } }),
  ]);
  return news + clips > 0;
}
// เงื่อนไขเดียวกับ basicIndexable ในรูป SQL (ตาราง Movie ต้องใช้ alias m)
const basicIndexableSql = () => Prisma.sql`(
  m."reviewCount" > 0
  OR (
    length(trim(CASE WHEN coalesce(m."overviewTh", '') ~ '[ก-๙]' THEN m."overviewTh"
                     WHEN coalesce(m.overview, '') ~ '[ก-๙]' THEN m.overview ELSE '' END)) >= ${INDEX_MIN_OVERVIEW}
    AND m."posterUrl" IS NOT NULL
    AND (coalesce(m."titleTh", '') ~ '[ก-๙]' OR m.title ~ '[ก-๙]' OR m.popularity >= ${INDEX_MIN_POPULARITY}
         OR m."releaseDate" >= ${recentCutoff()} OR m."latestSeasonAt" >= ${recentCutoff()})
  ))`;

// เรื่องที่คล้ายกัน — ประเภทเดียวกัน ร่วมหมวดมากสุด ภาษาเดียวกัน ปีใกล้กัน (กระจายลิงก์ไปหลายเรื่อง ไม่ใช่แค่เรื่องดัง)
// เอาเฉพาะหน้าที่ให้ Google เก็บ (มีเรื่องย่อไทย/รีวิว) — เงื่อนไขเดียวกับ isIndexable
export async function similar(req, res, next) {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 12, 1), 24);
    const m = await prisma.movie.findUnique({
      where: { slug: req.params.slug },
      select: { id: true, mediaType: true, originalLanguage: true, releaseDate: true, director: true, genres: { select: { genreId: true } } },
    });
    if (!m) return res.status(404).json({ error: 'not_found' });
    const genreIds = m.genres.map((g) => g.genreId);
    if (!genreIds.length) return res.json({ items: [] });
    const year = (m.releaseDate || new Date()).getFullYear();

    const rows = await prisma.$queryRaw`
      SELECT m.id
      FROM "MovieGenre" mg JOIN "Movie" m ON m.id = mg."movieId"
      WHERE mg."genreId" IN (${Prisma.join(genreIds)})
        AND m.id <> ${m.id}
        AND m."mediaType"::text = ${m.mediaType}
        AND m."isPublished" = true AND m."posterUrl" IS NOT NULL
        AND ${basicIndexableSql()}
      GROUP BY m.id
      ORDER BY count(*) * 3
        + CASE WHEN m."originalLanguage" = ${m.originalLanguage || ''} THEN 3 ELSE 0 END
        + CASE WHEN m.director <> '' AND m.director = ${m.director || ''} THEN 8 ELSE 0 END
        - least(abs(coalesce(extract(year FROM m."releaseDate"), 1900)::int - ${year}::int), 30) * 0.3
        + ln(1 + greatest(m.popularity, 0)) * 0.3 DESC, m.id
      LIMIT ${limit}`;
    const found = await prisma.movie.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      select: {
        id: true, slug: true, title: true, titleTh: true, posterUrl: true, releaseDate: true,
        averageRating: true, likePercent: true, likeCount: true, tmdbRating: true, tmdbVotes: true, rtScore: true, ratingCount: true, reviewCount: true, mediaType: true, numberOfSeasons: true,
      },
    });
    const byId = new Map(found.map((x) => [x.id, x]));
    res.json({ items: rows.map((r) => byId.get(r.id)).filter(Boolean) });
  } catch (err) { next(err); }
}

// เงื่อนไข "อยู่ใน sitemap" (หน้าหนัง/ซีรีส์) — ใช้ทั้ง sitemap.xml และรายงานประจำสัปดาห์
// หน้าที่ Google น่าจะส่งคนมาให้น้อย (ฝรั่ง/ภาษาอื่นนอกเอเชีย เก่ากว่า 2 ปี ไม่มีชื่อไทย ไม่มีรีวิว) → ไม่ใส่ใน sitemap
// (หน้ายังเปิดได้และ index ได้ตามเดิม แค่ให้ Google ใช้โควตาเก็บหน้าที่คนไทยค้นก่อน)
const ASIAN_LANGS = ['th', 'ko', 'zh', 'cn', 'ja'];
const lowValueSql = () => Prisma.sql`(
  m."reviewCount" = 0
  AND coalesce(m."titleTh", '') !~ '[ก-๙]' AND m.title !~ '[ก-๙]'
  AND coalesce(m."originalLanguage", '') NOT IN (${Prisma.join(ASIAN_LANGS)})
  AND coalesce(m."latestSeasonAt", m."releaseDate", '1900-01-01') < ${recentCutoff()}
)`;

const sitemapWhereSql = () => Prisma.sql`m."isPublished" = true
  AND (
    (${basicIndexableSql()} AND NOT ${lowValueSql()})
    OR EXISTS (SELECT 1 FROM "NewsArticle" n WHERE n."movieId" = m.id AND n."isPublished" = true)
    OR EXISTS (SELECT 1 FROM "Clip" c WHERE c."movieId" = m.id AND c."isPublished" = true)
  )`;

export async function countSitemapMovies() {
  const [r] = await prisma.$queryRaw`SELECT count(*)::int AS n FROM "Movie" m WHERE ${sitemapWhereSql()}`;
  return r.n;
}

// slug ทั้งหมดสำหรับ sitemap.xml ใน request เดียว (list API จำกัด 50 ต่อหน้า) — เฉพาะหน้าที่ indexable
export async function sitemap(req, res, next) {
  try {
    const items = await prisma.$queryRaw`
      SELECT m.slug, m."mediaType", m."updatedAt",
        -- มีเรื่องย่อรายตอนอย่างน้อย 2 ตอน → ใส่หน้า /series/:slug/episodes ใน sitemap ด้วย
        (m."mediaType" = 'tv' AND m.episodes IS NOT NULL AND (
          SELECT count(*) FROM jsonb_array_elements(coalesce(m.episodes->'list', '[]'::jsonb)) e WHERE e->>'overview' IS NOT NULL
        ) >= 2) AS episodes
      FROM "Movie" m
      WHERE ${sitemapWhereSql()}
      ORDER BY m."releaseDate" DESC NULLS LAST`;
    res.set('Cache-Control', 'public, max-age=3600');
    res.json({ items });
  } catch (err) { next(err); }
}

export async function getBySlug(req, res, next) {
  try {
    const movie = await prisma.movie.findUnique({
      where: { slug: req.params.slug },
      include: {
        genres: { include: { genre: true } },
        _count: { select: { reviews: true, watchlist: true } },
      },
    });
    if (!movie) {
      // slug เก่า (เปลี่ยนชื่อ URL ไปแล้ว) → 301 ไป slug ปัจจุบัน
      const moved = await prisma.movie.findFirst({
        where: { oldSlugs: { has: req.params.slug }, isPublished: true },
        select: { slug: true },
      });
      if (moved) return res.redirect(301, `${req.baseUrl}/slug/${encodeURIComponent(moved.slug)}`);
    }
    if (!movie || !movie.isPublished) return res.status(404).json({ error: 'not_found' });

    // cast เก่ายังไม่มี person id → เติมจาก TMDB (ครั้งแรกครั้งเดียว) ให้กดไปหน้านักแสดงได้
    // ดึงพร้อมกันกับ cast — ไม่ให้หน้าเว็บรอนานขึ้น
    const [cast, providers] = await Promise.all([fillCastIds(movie), ensureWatchProviders(movie)]);
    movie.cast = cast;
    movie.watchProviders = hasProviders(providers) ? providers : null;
    delete movie.watchProvidersAt;
    // เรื่องย่อรายตอน: ไม่ส่งต้นฉบับภาษาอังกฤษ (src) ใช้แค่กันแปลซ้ำ
    if (movie.episodes?.list) movie.episodes = { season: movie.episodes.season, list: movie.episodes.list.map(({ src, ...e }) => e) };
    delete movie.episodesAt;

    // Top reviews
    const reviews = await prisma.review.findMany({
      where: { movieId: movie.id, isPublished: true, isHidden: false, content: { not: '' } },
      orderBy: [{ likeCount: 'desc' }, { createdAt: 'desc' }],
      take: 10,
      include: {
        user: { select: { id: true, username: true, displayName: true, avatarUrl: true, isBot: true } },
        _count: { select: { comments: true, likes: true } },
      },
    });

    // คะแนนจากผู้ใช้จริงเท่านั้น — ใช้ใน JSON-LD (AggregateRating) ของ Google
    // ซึ่งต้องมาจากผู้ใช้ ไม่ใช่ AI (averageRating บนหน้าเว็บรวมคะแนนบอทด้วย)
    const human = await prisma.review.aggregate({
      where: { movieId: movie.id, isPublished: true, isHidden: false, user: { isBot: false } },
      _avg: { rating: true },
      _count: { _all: true },
    });

    res.json({
      ...movie,
      indexable: await isIndexable(movie),
      genres: movie.genres.map(g => g.genre),
      reviews,
      userRating: { average: human._avg.rating || 0, count: human._count._all },
    });
  } catch (err) { next(err); }
}

// ===== Admin =====
export async function create(req, res, next) {
  try {
    const data = req.body;
    if (!data.slug) {
      data.slug = slugify(`${data.titleEn || data.title}-${new Date().getFullYear()}`, { lower: true, strict: true });
    }
    const movie = await prisma.movie.create({
      data: {
        ...data,
        source: 'MANUAL',
        addedById: req.user.id,
        genres: data.genreIds ? {
          create: data.genreIds.map(id => ({ genreId: id })),
        } : undefined,
        genreIds: undefined,
      },
    });
    await prisma.adminLog.create({
      data: {
        adminId: req.user.id,
        action: 'CREATE_MOVIE',
        targetType: 'Movie',
        targetId: movie.id,
      },
    });
    res.status(201).json(movie);
  } catch (err) { next(err); }
}

export async function update(req, res, next) {
  try {
    const { id } = req.params;
    const data = req.body;
    // แอดมินแก้เรื่องย่อเอง → ไม่ใช่คำแปล AI แล้ว
    if (typeof data.overview === 'string') {
      const cur = await prisma.movie.findUnique({ where: { id }, select: { overview: true } });
      if (cur && cur.overview !== data.overview) data.overviewAi = false;
    }
    if (typeof data.synopsis === 'string') {
      data.synopsis = data.synopsis.trim() || null;
      data.synopsisAi = false;
      // แอดมินลบทิ้ง = ไม่ต้องการส่วนนี้ → ไม่ให้ AI เขียนกลับมาเอง (ต้องการให้เขียนใหม่: ใช้คำสั่ง synopsis --slug)
      data.synopsisAt = data.synopsis ? new Date() : new Date('2100-01-01');
    }
    // ชื่อเรียกอื่นสำหรับค้นหา (เช่น ชื่อไทยที่ Netflix/ช่องทีวีใช้) — รับเป็น array หรือข้อความคั่นด้วย , หรือขึ้นบรรทัดใหม่
    if (data.searchAliases !== undefined) {
      const list = Array.isArray(data.searchAliases) ? data.searchAliases : String(data.searchAliases || '').split(/[,\n]/);
      data.searchAliases = [...new Set(list.map((x) => String(x).trim()).filter(Boolean))].slice(0, 20);
    }
    const movie = await prisma.movie.update({
      where: { id },
      data: {
        ...data,
        genres: data.genreIds ? {
          deleteMany: {},
          create: data.genreIds.map(gid => ({ genreId: gid })),
        } : undefined,
        genreIds: undefined,
      },
    });
    if (data.searchAliases || data.title || data.titleTh || data.titleEn) invalidateSearchIndex();
    await prisma.adminLog.create({
      data: { adminId: req.user.id, action: 'UPDATE_MOVIE', targetType: 'Movie', targetId: id },
    });
    res.json(movie);
  } catch (err) { next(err); }
}

export async function remove(req, res, next) {
  try {
    const { id } = req.params;
    await prisma.movie.delete({ where: { id } });
    await prisma.adminLog.create({
      data: { adminId: req.user.id, action: 'DELETE_MOVIE', targetType: 'Movie', targetId: id },
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// ===== Poster =====
export async function uploadPoster(req, res, next) {
  try {
    const { id } = req.params;
    if (!req.file) return res.status(400).json({ error: 'no_file' });

    const dir = 'uploads/posters';
    await fs.mkdir(dir, { recursive: true });

    const filename = `${id}-${Date.now()}.webp`;
    const filepath = path.join(dir, filename);

    await sharp(req.file.buffer)
      .resize(500, 750, { fit: 'cover' })
      .webp({ quality: 85 })
      .toFile(filepath);

    const posterUrl = `/uploads/posters/${filename}`;
    await prisma.movie.update({ where: { id }, data: { posterUrl } });
    await prisma.adminLog.create({
      data: { adminId: req.user.id, action: 'UPDATE_POSTER', targetType: 'Movie', targetId: id },
    });

    res.json({ posterUrl });
  } catch (err) { next(err); }
}

export async function removePoster(req, res, next) {
  try {
    const { id } = req.params;
    const movie = await prisma.movie.findUnique({ where: { id }, select: { posterUrl: true } });

    if (movie?.posterUrl?.startsWith('/uploads/')) {
      await fs.unlink(movie.posterUrl.slice(1)).catch(() => {});
    }

    await prisma.movie.update({ where: { id }, data: { posterUrl: null } });
    await prisma.adminLog.create({
      data: { adminId: req.user.id, action: 'REMOVE_POSTER', targetType: 'Movie', targetId: id },
    });

    res.json({ ok: true });
  } catch (err) { next(err); }
}

// ===== Generic image upload (poster / backdrop) =====
const IMAGE_SPECS = {
  poster: { dir: 'uploads/posters', width: 500, height: 750 },
  backdrop: { dir: 'uploads/backdrops', width: 1280, height: 720 },
};

export async function uploadImage(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'no_file' });

    const type = req.body.type === 'backdrop' ? 'backdrop' : 'poster';
    const spec = IMAGE_SPECS[type];
    await fs.mkdir(spec.dir, { recursive: true });

    const filename = `${type}-${Date.now()}-${Math.round(Math.random() * 1e6)}.webp`;
    const filepath = path.join(spec.dir, filename);

    await sharp(req.file.buffer)
      .resize(spec.width, spec.height, { fit: 'cover' })
      .webp({ quality: 85 })
      .toFile(filepath);

    // absolute URL so <img> works from the SSR frontend on a different origin
    const url = `${req.protocol}://${req.get('host')}/${spec.dir}/${filename}`;
    res.status(201).json({ url, type });
  } catch (err) { next(err); }
}

// ===== TMDB Import =====
export async function searchTmdb(req, res, next) {
  try {
    const { q, page = 1 } = req.query;
    if (!q) return res.status(400).json({ error: 'query_required' });
    const data = await tmdb.searchMovies(q, page);
    res.json(data);
  } catch (err) { next(err); }
}

export async function importFromTmdb(req, res, next) {
  try {
    const { tmdbId } = req.body;
    const existing = await prisma.movie.findUnique({ where: { tmdbId_mediaType: { tmdbId, mediaType: 'movie' } } });
    if (existing) return res.status(409).json({ error: 'already_imported', movie: existing });

    const details = await tmdb.getMovieDetails(tmdbId);
    const baseSlug = slugify(`${details.original_title || details.title}-${(details.release_date || '').slice(0, 4)}`, { lower: true, strict: true }) || `movie-${tmdbId}`;

    // กัน slug ซ้ำกับหนังเรื่องอื่น (คนละ tmdbId)
    let slug = baseSlug;
    const slugClash = await prisma.movie.findUnique({ where: { slug }, select: { id: true } });
    if (slugClash) slug = `${baseSlug}-${tmdbId}`;

    const movieData = tmdb.mapTmdbMovie(details, slug);
    const { tmdbGenreIds, ...rest } = movieData;

    // map status ให้ตรงกับ enum MovieStatus (กัน POST_PRODUCTION/PLANNED ฯลฯ พัง)
    const validStatus = ['RELEASED', 'UPCOMING', 'IN_PRODUCTION', 'RUMORED'];
    if (!validStatus.includes(rest.status)) {
      rest.status = (rest.status === 'POST_PRODUCTION' || rest.status === 'PLANNED') ? 'UPCOMING' : 'RELEASED';
    }

    // หา genre IDs ใน DB ของเรา
    const genres = await prisma.genre.findMany({ where: { tmdbId: { in: tmdbGenreIds } } });

    const movie = await prisma.movie.create({
      data: {
        ...rest,
        addedById: req.user.id,
        genres: { create: genres.map(g => ({ genreId: g.id })) },
      },
    });

    await prisma.adminLog.create({
      data: { adminId: req.user.id, action: 'IMPORT_TMDB', targetType: 'Movie', targetId: movie.id },
    });

    res.status(201).json(movie);
  } catch (err) { next(err); }
}
