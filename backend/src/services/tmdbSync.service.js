import axios from 'axios';
import slugify from 'slugify';
import prisma from '../config/prisma.js';
import { adultLevel } from './adultFilter.js';
import { mapTmdbMovie, mapTmdbTv } from './tmdb.service.js';

// ============================================================
// TMDB → Database sync
//   - หนัง (movie) และซีรีย์ (tv) เขียนลงตาราง Movie เดียวกัน แยกด้วย mediaType
//     → แสดงในหน้าเว็บ/แอดมิน และ "รีวิวได้" ทั้งคู่
//   - (ตาราง tmdb_media เดิมไม่ได้ใช้แล้ว)
//   - pagination ครบทุกหน้า, retry, rate limit, log, รันซ้ำได้ไม่ซ้ำ (upsert)
// ============================================================

// ---------- Config ----------
const BASE_URL = process.env.TMDB_BASE_URL || 'https://api.themoviedb.org/3';
const API_KEY = process.env.TMDB_API_KEY;
const ACCESS_TOKEN = process.env.TMDB_ACCESS_TOKEN;
const LANGUAGE = process.env.TMDB_LANG || 'th-TH';

const RATE_DELAY_MS = Number(process.env.TMDB_RATE_DELAY_MS || 250);
const MAX_RETRIES = Number(process.env.TMDB_MAX_RETRIES || 4);
const TMDB_PAGE_LIMIT = 500;

const VALID_MOVIE_STATUS = ['RELEASED', 'UPCOMING', 'IN_PRODUCTION', 'RUMORED'];

// ---------- HTTP client ----------
const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: ACCESS_TOKEN ? { Authorization: `Bearer ${ACCESS_TOKEN}` } : {},
  params: API_KEY && !ACCESS_TOKEN ? { api_key: API_KEY } : {},
});

// ---------- Helpers ----------
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function log(msg) {
  console.log(`[tmdb-sync] ${new Date().toISOString()} ${msg}`);
}
function logError(msg, err) {
  const detail = err?.response?.status
    ? `HTTP ${err.response.status} ${JSON.stringify(err.response.data)}`
    : err?.message || err;
  console.error(`[tmdb-sync][ERROR] ${new Date().toISOString()} ${msg} :: ${detail ?? ''}`);
}

// แปลง status ของ TMDB ให้ตรงกับ enum MovieStatus เดิม
function sanitizeMovieStatus(s) {
  if (VALID_MOVIE_STATUS.includes(s)) return s;
  if (s === 'POST_PRODUCTION' || s === 'PLANNED') return 'UPCOMING';
  return 'RELEASED';
}

// ---------- TMDB request พร้อม retry + rate limit ----------
export async function tmdbGet(path, params = {}, attempt = 1) {
  if (!API_KEY && !ACCESS_TOKEN) {
    throw new Error('ไม่พบ TMDB_API_KEY หรือ TMDB_ACCESS_TOKEN ใน .env');
  }
  try {
    await delay(RATE_DELAY_MS);
    const res = await client.get(path, { params: { language: LANGUAGE, ...params } });
    return res.data;
  } catch (err) {
    const status = err.response?.status;

    if (status === 429) {
      const retryAfter = Number(err.response.headers?.['retry-after'] || 1);
      logError(`rate limited ที่ ${path} รอ ${retryAfter}s แล้วลองใหม่`);
      await delay((retryAfter + 0.5) * 1000);
      return tmdbGet(path, params, attempt);
    }

    const retryable = !status || status >= 500;
    if (retryable && attempt < MAX_RETRIES) {
      const backoff = 500 * 2 ** (attempt - 1);
      logError(`request ${path} ล้มเหลว (ครั้งที่ ${attempt}/${MAX_RETRIES}) รอ ${backoff}ms`, err);
      await delay(backoff);
      return tmdbGet(path, params, attempt + 1);
    }

    throw err;
  }
}

// ============================================================
// MOVIES / TV → ตาราง Movie (แสดงผล + รีวิวได้)
// ============================================================

// genre ที่มีเฉพาะซีรีย์ (id ของ TMDB คนละชุดกับหนัง) — สร้างให้อัตโนมัติก่อน sync tv
const TV_ONLY_GENRES = [
  { tmdbId: 10759, name: 'Action & Adventure', nameTh: 'แอ็คชั่นและผจญภัย', slug: 'action-adventure' },
  { tmdbId: 10762, name: 'Kids', nameTh: 'เด็ก', slug: 'kids' },
  { tmdbId: 10763, name: 'News', nameTh: 'ข่าว', slug: 'news' },
  { tmdbId: 10764, name: 'Reality', nameTh: 'เรียลลิตี้', slug: 'reality' },
  { tmdbId: 10765, name: 'Sci-Fi & Fantasy', nameTh: 'ไซไฟและแฟนตาซี', slug: 'sci-fi-fantasy' },
  { tmdbId: 10766, name: 'Soap', nameTh: 'ละครชุด', slug: 'soap' },
  { tmdbId: 10767, name: 'Talk', nameTh: 'ทอล์กโชว์', slug: 'talk' },
  { tmdbId: 10768, name: 'War & Politics', nameTh: 'สงครามและการเมือง', slug: 'war-politics' },
];

async function ensureTvGenres() {
  for (const g of TV_ONLY_GENRES) {
    await prisma.genre.upsert({ where: { tmdbId: g.tmdbId }, update: {}, create: g });
  }
}

const toSlug = (s) => slugify(s || '', { lower: true, strict: true });

// อักษรเกาหลี → อักษรโรมัน (Revised Romanization แบบง่าย ไม่คิดการกลมเสียง) — ใช้ทำ slug เมื่อ TMDB ไม่มีชื่อละติน
const KO_INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const KO_MEDIAL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const KO_FINAL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
export function romanizeKorean(text) {
  return [...(text || '')].map((ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c < 0 || c > 11171) return ch;
    return KO_INITIAL[Math.floor(c / 588)] + KO_MEDIAL[Math.floor((c % 588) / 28)] + KO_FINAL[c % 28];
  }).join('');
}

const latin = (s) => /[a-z]/.test(s);

// ชื่อสำหรับ slug (เรียงตามลำดับที่ลอง):
//   1) ชื่อต้นฉบับถ้าเป็นตัวอักษรละติน
//   2) ชื่อภาษาอังกฤษจาก TMDB
//   3) ชื่อละตินจากคำแปลภาษาอื่น / ชื่อเรียกอื่น (alternative titles) ใน TMDB
//   4) อักษรเกาหลี → อักษรโรมัน
//   ไม่ได้เลย (เช่น จีน/ญี่ปุ่นที่ TMDB ยังไม่มีชื่อละติน) → '' (slug เป็นตัวเลข แล้ว reslugNumeric ลองใหม่ทีหลัง)
export async function slugTitle(tmdbId, mediaType, originalName) {
  const original = toSlug(originalName);
  if (latin(original)) return original;
  try {
    const en = await tmdbGet(`/${mediaType}/${tmdbId}`, { language: 'en-US', append_to_response: 'translations,alternative_titles' });
    const english = toSlug(mediaType === 'tv' ? en.name : en.title);
    if (latin(english)) return english;
    const names = [
      ...(en.translations?.translations || [])
        .sort((x, y) => (y.iso_639_1 === 'en') - (x.iso_639_1 === 'en'))
        .map((t) => t.data?.name || t.data?.title),
      ...(en.alternative_titles?.titles || en.alternative_titles?.results || []).map((t) => t.title),
    ];
    for (const n of names) {
      const slug = toSlug(n);
      if (latin(slug) && slug.length >= 3) return slug;
    }
  } catch (err) {
    logError(`ดึงชื่ออังกฤษ ${mediaType}/${tmdbId} ไม่สำเร็จ`, err);
  }
  const ko = toSlug(romanizeKorean(originalName));
  if (latin(ko)) return ko;
  return original;
}

// slug ที่ได้จากกรณีไม่มีชื่อละติน: "tv-2026-tv-123", "movie-2026", "movie-2026-123"
export const NUMERIC_SLUG = /^(tv|movie)(-\d{4})?(-tv)?(-\d+)?$/;

// ไล่เปลี่ยน slug ตัวเลขเป็นชื่อเรื่อง (TMDB มักเพิ่มชื่ออังกฤษทีหลัง) — slug เดิมเก็บใน oldSlugs → redirect 301
export async function reslugNumeric({ limit = 300 } = {}) {
  const rows = await prisma.$queryRaw`
    SELECT id, slug, "tmdbId", "mediaType"::text AS "mediaType", "originalTitle", title, "titleEn", "releaseDate", "oldSlugs", "updatedAt"
    FROM "Movie" WHERE "tmdbId" IS NOT NULL AND slug ~ '^(tv|movie)(-[0-9]{4})?(-tv)?(-[0-9]+)?$'
    ORDER BY popularity DESC LIMIT ${limit}`;
  let changed = 0;
  for (const m of rows) {
    try {
      const date = m.releaseDate ? m.releaseDate.toISOString().slice(0, 10) : '';
      let slug = await buildSlug(m.tmdbId, m.mediaType, m.originalTitle || m.title, date);
      if (NUMERIC_SLUG.test(slug) && m.titleEn) slug = await buildSlug(m.tmdbId, m.mediaType, m.titleEn, date);
      if (!slug || slug === m.slug || NUMERIC_SLUG.test(slug)) continue;
      await prisma.movie.update({
        where: { id: m.id },
        data: { slug, oldSlugs: [...new Set([...(m.oldSlugs || []), m.slug])], updatedAt: m.updatedAt },
      });
      changed++;
      log(`slug ${m.slug} → ${slug}`);
    } catch (err) {
      logError(`เปลี่ยน slug ${m.slug} ไม่สำเร็จ`, err);
    }
  }
  log(`✅ เปลี่ยน slug ตัวเลขเป็นชื่อเรื่อง ${changed}/${rows.length} เรื่อง`);
  return { changed, checked: rows.length };
}

// slug = ชื่อ-ปี และกันชนกับเรื่องอื่น (คนละ tmdbId หรือคนละประเภท) → ต่อท้ายด้วย tmdbId
export async function buildSlug(tmdbId, mediaType, originalName, date) {
  const title = await slugTitle(tmdbId, mediaType, originalName);
  const baseSlug = [title || mediaType, (date || '').slice(0, 4)].filter(Boolean).join('-');
  const clash = await prisma.movie.findUnique({
    where: { slug: baseSlug },
    select: { tmdbId: true, mediaType: true },
  });
  if (clash && (clash.tmdbId !== tmdbId || clash.mediaType !== mediaType)) {
    return `${baseSlug}-${mediaType === 'tv' ? 'tv-' : ''}${tmdbId}`;
  }
  return baseSlug;
}

async function upsertMovie(details, mediaType = 'movie') {
  const isTv = mediaType === 'tv';
  const name = isTv ? (details.original_name || details.name) : (details.original_title || details.title);
  const date = isTv ? details.first_air_date : details.release_date;
  const prev = await prisma.movie.findUnique({
    where: { tmdbId_mediaType: { tmdbId: details.id, mediaType } },
    select: { slug: true, titleEn: true },
  });
  let slug = await buildSlug(details.id, mediaType, name, date);
  // TMDB ไม่มีชื่อละติน แต่เรามีชื่ออังกฤษ (titleEn.service) หรือ slug อ่านได้อยู่แล้ว → ไม่ถอยกลับเป็น slug ตัวเลข
  if (NUMERIC_SLUG.test(slug) && prev) {
    if (!NUMERIC_SLUG.test(prev.slug)) slug = prev.slug;
    else if (prev.titleEn) slug = await buildSlug(details.id, mediaType, prev.titleEn, date);
  }

  const mapped = isTv ? mapTmdbTv(details, slug) : mapTmdbMovie(details, slug);
  const { tmdbGenreIds, ...data } = mapped;
  data.status = sanitizeMovieStatus(data.status);
  // ชื่อจาก TMDB ไม่ใช่ไทย/อังกฤษ แต่เราเคยตั้งชื่ออังกฤษไว้แล้ว (titleEn.service) → คงชื่ออังกฤษ ไม่ให้สลับกลับทุกวัน
  if (data.title && !/[ก-๙A-Za-z]/.test(data.title) && prev?.titleEn) data.title = prev.titleEn;

  // หา genre ในตารางเรา (seed ไว้พร้อม tmdbId แล้ว)
  const genres = await prisma.genre.findMany({
    where: { tmdbId: { in: tmdbGenreIds || [] } },
  });

  await prisma.movie.upsert({
    where: { tmdbId_mediaType: { tmdbId: details.id, mediaType } },
    update: data, // ไม่แตะ genres ตอน update (กัน MovieGenre ซ้ำ)
    create: {
      ...data,
      genres: { create: genres.map((g) => ({ genreId: g.id })) },
    },
  });
}

// ค้นจาก TMDB Discover (ใช้เลือกเรื่องให้บทความรวมเรื่อง) — คืน results หน้าแรก
export async function discover(mediaType, params = {}) {
  const data = await tmdbGet(`/discover/${mediaType}`, { include_adult: false, ...params });
  return data.results || [];
}

// list: 'popular' | 'now_playing' (กำลังฉาย) | 'upcoming' | 'top_rated'
// ดึงเรื่องเดียวตาม tmdbId (ถ้ายังไม่มีใน DB) แล้วคืนค่า Movie
export async function syncOne(tmdbId, mediaType = 'movie') {
  const where = { tmdbId_mediaType: { tmdbId, mediaType } };
  const existing = await prisma.movie.findUnique({ where });
  if (existing) return existing;

  if (mediaType === 'tv') await ensureTvGenres();
  const details = await tmdbGet(`/${mediaType}/${tmdbId}`, {
    append_to_response: mediaType === 'tv' ? 'credits,videos,external_ids,keywords' : 'credits,videos,images,keywords',
  });
  if (adultLevel(details) === 'adult') return null; // ไม่ดึงหนังผู้ใหญ่เข้าเว็บ
  await upsertMovie(details, mediaType);
  return prisma.movie.findUnique({ where });
}

// discover = params ของ /discover/movie (ใช้แทน list), filter(item) = คัดก่อนดึงรายละเอียด
export async function syncMovies({ maxPages = Infinity, startPage = 1, list = 'popular', discover: discoverParams, label, filter } = {}) {
  let saved = 0;
  let skipped = 0;
  let failed = 0;

  const path = discoverParams ? '/discover/movie' : `/movie/${list}`;
  const params = discoverParams ? { include_adult: false, sort_by: 'popularity.desc', ...discoverParams } : {};
  const name = label || list;
  const first = await tmdbGet(path, { ...params, page: startPage });
  const lastPage = Math.min(first.total_pages || 1, TMDB_PAGE_LIMIT, startPage - 1 + maxPages);
  log(`เริ่ม sync หนัง (${name}) → ตาราง Movie | total_pages=${first.total_pages} → หน้า ${startPage}..${lastPage}`);

  for (let page = startPage; page <= lastPage; page++) {
    let data;
    try {
      data = page === startPage ? first : await tmdbGet(path, { ...params, page });
    } catch (err) {
      failed++;
      logError(`ดึงหน้า ${page} ไม่สำเร็จ ข้ามไป`, err);
      continue;
    }

    for (const item of data.results || []) {
      if (filter && !filter(item)) { skipped++; continue; }
      try {
        // เช็คซ้ำก่อน: ถ้ามีใน DB แล้ว ข้ามเลย (ไม่ต้องดึง details / ไม่ต้องเขียนทับ)
        const exists = await prisma.movie.findUnique({
          where: { tmdbId_mediaType: { tmdbId: item.id, mediaType: 'movie' } },
          select: { id: true },
        });
        if (exists) { skipped++; continue; }

        // เฉพาะเรื่องใหม่ → ดึง details เต็มเพื่อ map เข้า Movie (genres, runtime, director ฯลฯ)
        const details = await tmdbGet(`/movie/${item.id}`, {
          append_to_response: 'credits,videos,images,keywords',
        });
        if (adultLevel(details) === 'adult') { skipped++; continue; } // ไม่ดึงหนังผู้ใหญ่เข้าเว็บ
        await upsertMovie(details);
        saved++;
      } catch (err) {
        failed++;
        logError(`บันทึกหนัง id=${item.id} ไม่สำเร็จ`, err);
      }
    }

    log(`หนัง (${name}) หน้า ${page}/${lastPage} เสร็จ (เพิ่มใหม่=${saved}, ข้ามซ้ำ=${skipped}, ล้มเหลว=${failed})`);
  }

  log(`✅ เสร็จสิ้น หนัง — เพิ่มใหม่ ${saved} เรื่อง, ข้ามที่ซ้ำ ${skipped} เรื่อง, ล้มเหลว ${failed}`);
  return { type: 'movie', saved, skipped, failed };
}

// ============================================================
// TV → ตาราง Movie (mediaType = tv)
// list: 'popular' | 'on_the_air' (กำลังออกอากาศ) | 'airing_today' | 'top_rated'
// ============================================================
// discover = params ของ /discover/tv (ใช้แทน list) เช่น { with_original_language: 'th' }
// filter(item) = คัดจากผลค้นหาก่อนดึงรายละเอียด (ไม่ผ่าน = ข้าม)
export async function syncTvSeries({ maxPages = Infinity, startPage = 1, list = 'popular', discover: discoverParams, label, filter } = {}) {
  let saved = 0;
  let skipped = 0;
  let failed = 0;

  await ensureTvGenres();
  const path = discoverParams ? '/discover/tv' : `/tv/${list}`;
  const params = discoverParams ? { include_adult: false, sort_by: 'popularity.desc', ...discoverParams } : {};
  const name = label || list;
  const first = await tmdbGet(path, { ...params, page: startPage });
  const lastPage = Math.min(first.total_pages || 1, TMDB_PAGE_LIMIT, startPage - 1 + maxPages);
  log(`เริ่ม sync ซีรีย์ (${name}) → ตาราง Movie | total_pages=${first.total_pages} → หน้า ${startPage}..${lastPage}`);

  for (let page = startPage; page <= lastPage; page++) {
    let data;
    try {
      data = page === startPage ? first : await tmdbGet(path, { ...params, page });
    } catch (err) {
      failed++;
      logError(`[tv] ดึงหน้า ${page} ไม่สำเร็จ`, err);
      continue;
    }

    for (const item of data.results || []) {
      if (filter && !filter(item)) { skipped++; continue; }
      try {
        // เช็คซ้ำก่อน: ถ้ามีแล้ว ข้ามเลย
        const exists = await prisma.movie.findUnique({
          where: { tmdbId_mediaType: { tmdbId: item.id, mediaType: 'tv' } },
          select: { id: true },
        });
        if (exists) { skipped++; continue; }

        const details = await tmdbGet(`/tv/${item.id}`, {
          append_to_response: 'credits,videos,external_ids,keywords',
        });
        if (adultLevel(details) === 'adult') { skipped++; continue; }
        await upsertMovie(details, 'tv');
        saved++;
      } catch (err) {
        failed++;
        logError(`[tv] บันทึก id=${item.id} ไม่สำเร็จ`, err);
      }
    }

    log(`ซีรีย์ หน้า ${page}/${lastPage} เสร็จ (เพิ่มใหม่=${saved}, ข้ามซ้ำ=${skipped}, ล้มเหลว=${failed})`);
  }

  log(`✅ เสร็จสิ้น ซีรีย์ — เพิ่มใหม่ ${saved}, ข้ามที่ซ้ำ ${skipped}, ล้มเหลว ${failed}`);
  return { type: 'tv', saved, skipped, failed };
}

// ============================================================
// ซีรีส์ที่คนไทยดู — popular ของ TMDB เป็นซีรีส์ฝรั่งเกือบทั้งหมด จึงดึงแยกตามภาษา/ที่ดูได้ในไทยเพิ่ม
// ตัดรายการข่าว (10763) และทอล์กโชว์ (10767) — ไทย/เกาหลี/ดูได้ในไทย เก็บวาไรตี้ไว้ (เช่น Running Man มีคนดูในไทยเยอะ)
// ============================================================
const NO_TALK = { without_genres: '10763|10767' };
const NO_VARIETY = { without_genres: '10763|10764|10767' }; // + ตัดเรียลลิตี้/วาไรตี้ (ชื่อมักไม่มีภาษาไทย)
export const TV_DISCOVER_SETS = [
  { label: 'ดูได้ในไทย (สตรีมมิง)', params: { watch_region: 'TH', with_watch_monetization_types: 'flatrate|free|ads', 'vote_count.gte': 20, ...NO_TALK } },
  { label: 'ซีรีส์ไทย', params: { with_original_language: 'th', 'vote_count.gte': 2, ...NO_TALK } },
  { label: 'ซีรีส์เกาหลี', params: { with_original_language: 'ko', 'vote_count.gte': 20, ...NO_TALK } },
  { label: 'ซีรีส์จีน', params: { with_original_language: 'zh', 'vote_count.gte': 10, ...NO_VARIETY } },
  { label: 'ซีรีส์ญี่ปุ่น/อนิเมะ', params: { with_original_language: 'ja', 'vote_count.gte': 30, ...NO_VARIETY } },
  { label: 'ซีรีส์ฝรั่ง', params: { with_original_language: 'en', 'vote_count.gte': 300, ...NO_VARIETY } },
];

// เรื่องที่เพิ่งออก/ใกล้ออก — ยังมีคนโหวตน้อย ชุดด้านบน (ตั้งขั้นต่ำโหวตไว้) จึงไม่เจอ
// ใช้เติมหน้า /upcoming และปฏิทินรายเดือน /upcoming/series|movies/YYYY-MM ให้ครบ
// เกาหลี/ไทย/ญี่ปุ่น: เอาทุกเรื่องที่มีโปสเตอร์ (ข้อมูลล่วงหน้าใน TMDB มีไม่มาก)
// จีน: มีซีรีส์สั้น/เว็บดราม่าเยอะ → ต้องมีชื่อไทยหรือ popularity ≥ 1.5
// หน้าที่ยังไม่มีเรื่องย่อไทย จะไม่ถูกส่งให้ Google เก็บ (ดู isIndexable ใน movie.controller)
const RECENT_DAYS_BACK = 90;
const RECENT_DAYS_AHEAD = 120; // เท่ากับหน้า /upcoming
const ymd = (offsetDays) => new Date(Date.now() + offsetDays * 864e5).toISOString().slice(0, 10);
const titleOf = (t) => [t.name || t.title, t.original_name || t.original_title];
const translated = (t) => { const [a, b] = titleOf(t); return a !== b; };
const minPop = (n) => (t) => !!t.poster_path && (translated(t) || (t.popularity || 0) >= n);
const recentSets = () => {
  const window = { 'first_air_date.gte': ymd(-RECENT_DAYS_BACK), 'first_air_date.lte': ymd(RECENT_DAYS_AHEAD), ...NO_VARIETY };
  return [
    { label: 'ซีรีส์เกาหลีใหม่/ใกล้ออน', params: { with_original_language: 'ko', ...window }, filter: minPop(0) },
    { label: 'ซีรีส์ไทยใหม่/ใกล้ออน', params: { with_original_language: 'th', ...window }, filter: minPop(0) },
    { label: 'ซีรีส์ญี่ปุ่นใหม่/ใกล้ออน', params: { with_original_language: 'ja', ...window }, filter: minPop(0) },
    { label: 'ซีรีส์จีนใหม่/ใกล้ออน', params: { with_original_language: 'zh', ...window }, filter: minPop(1.5) },
    { label: 'ซีรีส์ใหม่ที่ดูได้ในไทย', params: { watch_region: 'TH', with_watch_monetization_types: 'flatrate|free|ads', ...window }, filter: minPop(30) },
    // ซีรีส์ที่มีตอนออนอยู่ช่วงนี้ — รวมซีรีส์เก่าที่ออนซีซั่นใหม่ (เช่น Good Partner ซีซั่น 2) ซึ่งชุดด้านบนไม่เจอ
    ...['ko', 'th', 'ja', 'zh'].map((lang) => ({
      label: `ซีรีส์${{ ko: 'เกาหลี', th: 'ไทย', ja: 'ญี่ปุ่น', zh: 'จีน' }[lang]}ที่กำลังออน`,
      params: { with_original_language: lang, 'air_date.gte': ymd(-30), 'air_date.lte': ymd(60), ...NO_VARIETY },
      filter: minPop(lang === 'zh' ? 3 : 1),
    })),
  ];
};

// เรื่องใกล้ออนมี popularity ต่ำ → อยู่หน้าท้าย ๆ จึงดึงหลายหน้า (เรื่องที่มีแล้ว/ไม่ผ่านเกณฑ์ข้ามโดยไม่ดึงรายละเอียด)
export async function syncTvRecent({ maxPages = 10 } = {}) {
  const results = [];
  for (const set of recentSets()) {
    results.push(await syncTvSeries({ discover: set.params, label: set.label, maxPages, filter: set.filter }));
  }
  return { saved: results.reduce((n, r) => n + r.saved, 0), results };
}

// หนัง: เข้าโรงในไทย (วันฉายในไทยจาก TMDB) + หนังไทย/เกาหลี/ญี่ปุ่น/จีน ที่เพิ่งออก/ใกล้ออก
const recentMovieSets = () => {
  const window = { 'primary_release_date.gte': ymd(-RECENT_DAYS_BACK), 'primary_release_date.lte': ymd(RECENT_DAYS_AHEAD) };
  return [
    {
      label: 'หนังเข้าโรงในไทย',
      params: { region: 'TH', with_release_type: '2|3', 'release_date.gte': ymd(-RECENT_DAYS_BACK), 'release_date.lte': ymd(RECENT_DAYS_AHEAD) },
      filter: minPop(0),
    },
    { label: 'หนังไทยใหม่/ใกล้ฉาย', params: { with_original_language: 'th', ...window }, filter: minPop(0) },
    { label: 'หนังเกาหลีใหม่/ใกล้ฉาย', params: { with_original_language: 'ko', ...window }, filter: minPop(1) },
    { label: 'หนังญี่ปุ่นใหม่/ใกล้ฉาย', params: { with_original_language: 'ja', ...window }, filter: minPop(1) },
    { label: 'หนังจีนใหม่/ใกล้ฉาย', params: { with_original_language: 'zh', ...window }, filter: minPop(1) },
  ];
};

export async function syncMoviesRecent({ maxPages = 5 } = {}) {
  const results = [];
  for (const set of recentMovieSets()) {
    results.push(await syncMovies({ discover: set.params, label: set.label, maxPages, filter: set.filter }));
  }
  const saved = results.reduce((n, r) => n + r.saved, 0);
  log(`✅ หนังเพิ่งออก/ใกล้ฉาย — เพิ่มใหม่รวม ${saved} เรื่อง`);
  return { saved, results };
}

export async function syncTvDiscover({ maxPages = 5 } = {}) {
  const results = [];
  for (const set of TV_DISCOVER_SETS) {
    results.push(await syncTvSeries({ discover: set.params, label: set.label, maxPages }));
  }
  results.push(...(await syncTvRecent()).results);
  const saved = results.reduce((n, r) => n + r.saved, 0);
  log(`✅ ซีรีส์ตามภาษา/ดูได้ในไทย — เพิ่มใหม่รวม ${saved} เรื่อง`);
  return { saved, results };
}

export async function syncAllMedia(opts = {}) {
  log('==== เริ่ม syncAllMedia ====');
  const movies = await syncMovies(opts);
  const tv = await syncTvSeries(opts);
  const summary = {
    movies,
    tv,
    totalSaved: movies.saved + tv.saved,
    totalSkipped: (movies.skipped || 0) + (tv.skipped || 0),
    totalFailed: movies.failed + tv.failed,
  };
  log(`==== syncAllMedia เสร็จ — เพิ่มใหม่ ${summary.totalSaved}, ข้ามซ้ำ ${summary.totalSkipped}, ล้มเหลว ${summary.totalFailed} ====`);
  return summary;
}
