import prisma from '../config/prisma.js';
import { getCredits, getPerson } from './tmdb.service.js';

// รูปจาก TMDB ขนาดพอดีกับที่แสดง (ไม่ใช้ original ที่ไฟล์ใหญ่มาก)
const img = (path, size) => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null);

// ข้อมูลนักแสดงจาก TMDB เก็บใน DB (PersonCache):
//   ใหม่กว่า 14 วัน → ใช้เลย · เก่ากว่า → แสดงของเดิมก่อน แล้วอัปเดตเบื้องหลัง · ไม่เคยมี → ดึงจาก TMDB
// TMDB ล่มแต่เคยมีข้อมูล → หน้ายังเปิดได้ (ไม่ตอบ 5xx)
const FRESH_MS = 14 * 24 * 60 * 60 * 1000;
const inflight = new Map(); // personId → Promise (หลายคนเปิดพร้อมกัน ดึงครั้งเดียว)

// เกณฑ์ให้ Google เก็บหน้า: มีผลงานในเว็บ 3 เรื่องขึ้นไป หรือมีประวัติภาษาไทย
const MIN_TITLES = 3;
const MIN_TITLES_GLOBAL = 10;
const ASIAN_BIRTH = /thailand|ประเทศไทย|bangkok|กรุงเทพ|korea|seoul|busan|china|beijing|shanghai|taiwan|taipei|hong kong|japan|tokyo|osaka|macau|philippines|vietnam|indonesia|malaysia|singapore/i;
const THAI = /[\u0E00-\u0E7F]/;

// ข้อมูล cast เก่าเก็บแค่ชื่อ/บทบาท/รูป ไม่มี person id
// → เติม id จาก TMDB ครั้งแรกที่มีคนเปิดหน้าเรื่องนั้น แล้วบันทึกไว้
export async function fillCastIds(movie) {
  const cast = Array.isArray(movie.cast) ? movie.cast : [];
  if (!movie.tmdbId || !cast.length || cast.every((c) => c.id)) return movie.cast;
  try {
    const credits = await getCredits(movie.tmdbId, movie.mediaType);
    const byName = new Map(credits.map((c) => [c.name, c.id]));
    const filled = cast.map((c, i) => ({ ...c, id: c.id || byName.get(c.name) || credits[i]?.id || null }));
    await prisma.movie.update({ where: { id: movie.id }, data: { cast: filled } });
    return filled;
  } catch {
    return movie.cast; // TMDB ล่ม → แสดงแบบเดิม (กดชื่อไม่ได้) ไม่ให้หน้าเสีย
  }
}

// ดึงจาก TMDB + บันทึกลง DB (ล้มเหลวชั่วคราว → ลองอีกครั้งเดียว)
function fetchPerson(personId) {
  if (inflight.has(personId)) return inflight.get(personId);
  const job = (async () => {
    let raw;
    try {
      raw = await getPerson(personId);
    } catch (err) {
      const status = err.response?.status;
      if (status && status < 500 && status !== 429) throw err; // 404 ฯลฯ — ลองใหม่ก็เหมือนเดิม
      await new Promise((r) => setTimeout(r, 600));
      raw = await getPerson(personId);
    }
    const data = toProfile(raw);
    await prisma.personCache.upsert({
      where: { id: personId },
      create: { id: personId, data },
      update: { data, fetchedAt: new Date() },
    }).catch((err) => console.warn(`[people] บันทึกแคช ${personId} ไม่ได้: ${err.message}`));
    return data;
  })().finally(() => inflight.delete(personId));
  inflight.set(personId, job);
  return job;
}

async function loadPerson(personId) {
  const row = await prisma.personCache.findUnique({ where: { id: personId } }).catch(() => null);
  if (!row) return fetchPerson(personId);
  if (Date.now() - row.fetchedAt.getTime() > FRESH_MS) {
    fetchPerson(personId).catch((err) => console.warn(`[people] อัปเดต ${personId} ไม่ได้: ${err.message}`));
  }
  return row.data;
}

// ข้อมูลดิบ TMDB → ข้อมูลที่หน้าเว็บใช้ (ยังไม่รวมลิงก์ไปหน้าในเว็บ)
function toProfile(p) {
  // ประวัติภาษาไทยมักว่าง → ใช้ภาษาอังกฤษแทน
  const biography = p.biography
    || p.translations?.translations?.find((t) => t.iso_639_1 === 'en')?.data?.biography || '';

  // ผลงานการแสดง: หนัง + ซีรีส์ ไม่เอารายการทอล์กโชว์/ข่าวที่ไปเป็นแขกรับเชิญ
  const seen = new Set();
  const credits = (p.combined_credits?.cast || [])
    .filter((c) => !(c.media_type === 'tv' && [10763, 10767].some((g) => c.genre_ids?.includes(g))))
    .filter((c) => {
      const key = `${c.media_type}-${c.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((c) => ({
      tmdbId: c.id,
      mediaType: c.media_type,
      title: c.title || c.name,
      character: c.character || null,
      date: c.release_date || c.first_air_date || null,
      posterUrl: img(c.poster_path, 'w342'),
      episodeCount: c.episode_count || null,
      popularity: c.popularity || 0,
      voteCount: c.vote_count || 0,
      backdropUrl: img(c.backdrop_path, 'w1280'),
      // ไปเป็นตัวเอง / สารคดี / ภาพเก่า — ไม่ใช่บทแสดงจริง (ซ่อนไว้เป็นค่าเริ่มต้นบนหน้าเว็บ)
      isSelf: /\b(self|himself|herself|themselves|narrator)\b|archive|ตัวเอง/i.test(c.character || '')
        || (c.genre_ids || []).includes(99),
    }))
    .sort((a, b) => (b.date || '0').localeCompare(a.date || '0'));

  return {
    id: p.id,
    name: p.name,
    alsoKnownAs: p.also_known_as || [],
    biography,
    birthday: p.birthday,
    deathday: p.deathday,
    placeOfBirth: p.place_of_birth,
    department: p.known_for_department,
    profileUrl: img(p.profile_path, 'h632'),
    imdbId: p.imdb_id || null,
    credits,
    // ภาพพื้นหลังส่วนหัว: จากผลงานดังที่สุดที่มีภาพ
    backdropUrl: [...credits].filter((c) => !c.isSelf && c.backdropUrl).sort((a, b) => b.voteCount - a.voteCount)[0]?.backdropUrl || null,
  };
}

export async function getPersonProfile(personId) {
  const person = await loadPerson(personId);
  // คัดลอกก่อนเติมลิงก์ (ลิงก์/คะแนนอ่านใหม่ทุกครั้ง ไม่เก็บในแคช)
  const credits = person.credits.map((c) => ({ ...c }));

  // เรื่องที่มีในติดจอ → ลิงก์ไปหน้ารีวิวของเรา
  const ours = await prisma.movie.findMany({
    where: {
      isPublished: true,
      OR: [
        { mediaType: 'movie', tmdbId: { in: credits.filter((c) => c.mediaType === 'movie').map((c) => c.tmdbId) } },
        { mediaType: 'tv', tmdbId: { in: credits.filter((c) => c.mediaType === 'tv').map((c) => c.tmdbId) } },
      ],
    },
    select: { tmdbId: true, mediaType: true, slug: true, titleTh: true, title: true, averageRating: true, likePercent: true, likeCount: true, tmdbRating: true, tmdbVotes: true, rtScore: true, ratingCount: true },
  });
  const ourMap = new Map(ours.map((m) => [`${m.mediaType}-${m.tmdbId}`, m]));
  for (const c of credits) {
    const m = ourMap.get(`${c.mediaType}-${c.tmdbId}`);
    if (m) Object.assign(c, { slug: m.slug, title: m.titleTh || m.title, averageRating: m.ratingCount ? m.averageRating : null });
  }

  const ownTitles = credits.filter((c) => c.slug && !c.isSelf).length;
  return {
    ...person,
    credits,
    // ให้ Google เก็บเฉพาะคนที่คนไทยน่าจะค้น: มีประวัติภาษาไทย / มีชื่อไทย / เป็นนักแสดงเอเชีย / ผลงานในเว็บเยอะ (ดาราดัง)
    // (นักแสดงสมทบฝรั่งได้การแสดงผลใน Google เยอะแต่แทบไม่มีคนคลิก — กินโควตาการเก็บหน้าของเว็บ)
    indexable: THAI.test(person.biography || '')
      || (person.alsoKnownAs || []).some((n) => THAI.test(n))
      || (ownTitles >= MIN_TITLES && ASIAN_BIRTH.test(person.placeOfBirth || ''))
      || ownTitles >= MIN_TITLES_GLOBAL,
  };
}
