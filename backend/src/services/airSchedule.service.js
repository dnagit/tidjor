import prisma from '../config/prisma.js';
import { tmdbGet } from './tmdbSync.service.js';

// ============================================================
// ตารางออนตอนใหม่ของซีรีส์ที่กำลังออน → หน้า /schedule "ซีรีส์ออนวันนี้" และ /schedule/saturday ฯลฯ
//   ดึงรายการตอนของซีซั่นล่าสุดจาก TMDB → วันในสัปดาห์ที่ออน (เช่น เกาหลี ส-อา) + ตอนถัดไป
//   "กำลังออน" = มีตอนถัดไปภายใน 21 วัน หรือออนตอนล่าสุดไม่เกิน 10 วันและยังไม่จบซีซั่น
//   วันอิงวันที่ของประเทศต้นทาง (เกาหลี/ญี่ปุ่นเร็วกว่าไทย 2 ชม. — ออนดึกอาจเป็นวันเดียวกันหรือก่อนเที่ยงคืนไทย)
// ============================================================

const DAY = 864e5;
const NEXT_WINDOW = 21;
const LAST_WINDOW = 10;
const log = (msg) => console.log(`[air-schedule] ${msg}`);
const dateOnly = (s) => (s ? new Date(`${s}T00:00:00Z`) : null);
const weekday = (s) => new Date(`${s}T00:00:00Z`).getUTCDay();

async function scheduleOf(m) {
  const d = await tmdbGet(`/tv/${m.tmdbId}`, {});
  const next = d.next_episode_to_air;
  const last = d.last_episode_to_air;
  const now = Date.now();
  const nextAt = dateOnly(next?.air_date);
  const lastAt = dateOnly(last?.air_date);
  const seasonNo = next?.season_number || last?.season_number;
  const season = seasonNo ? (d.seasons || []).find((s) => s.season_number === seasonNo) : null;
  const seasonDone = !next && last && season && last.episode_number >= (season.episode_count || 0);
  const airing = (nextAt && nextAt - now <= NEXT_WINDOW * DAY && nextAt - now >= -DAY)
    || (lastAt && now - lastAt <= LAST_WINDOW * DAY && !seasonDone);

  let airDays = [];
  if (airing && seasonNo) {
    const s = await tmdbGet(`/tv/${m.tmdbId}/season/${seasonNo}`, {});
    // ตอนที่ออนในช่วง ±6 สัปดาห์ — กันตอนพิเศษ/ตอนเก่าที่ออนคนละวัน
    const near = (s.episodes || []).filter((e) => e.air_date && Math.abs(dateOnly(e.air_date) - now) <= 42 * DAY);
    const count = new Map();
    for (const e of near) count.set(weekday(e.air_date), (count.get(weekday(e.air_date)) || 0) + 1);
    // วันหลัก: มีอย่างน้อย 2 ตอน (หรือมีแค่วันเดียว) — ออนรายวันได้ครบ 5-7 วัน
    const max = Math.max(0, ...count.values());
    airDays = [...count].filter(([, c]) => c >= 2 || max < 2).map(([k]) => k).sort();
    if (!airDays.length && nextAt) airDays = [nextAt.getUTCDay()];
  }
  return {
    airDays,
    nextEpisodeAt: airing ? nextAt : null,
    nextEpisodeNo: airing && next ? next.episode_number : null,
    lastEpisodeAt: lastAt,
  };
}

// ซีรีส์ที่อาจกำลังออน: ออก/ออนซีซั่นใหม่ใน ~8 เดือน หรือมีตารางอยู่แล้ว
export async function syncAirSchedule({ limit = Number(process.env.AIR_SCHEDULE_LIMIT || 1500) } = {}) {
  const from = new Date(Date.now() - 240 * DAY);
  const to = new Date(Date.now() + 30 * DAY);
  const rows = await prisma.$queryRaw`
    SELECT id, "tmdbId", "updatedAt" FROM "Movie"
    WHERE "mediaType" = 'tv' AND "isPublished" AND "tmdbId" IS NOT NULL
      AND (cardinality("airDays") > 0 OR "releaseDate" BETWEEN ${from} AND ${to} OR "latestSeasonAt" BETWEEN ${from} AND ${to})
    ORDER BY popularity DESC, id
    LIMIT ${limit}`;
  log(`ตรวจตารางออน ${rows.length} เรื่อง`);
  let airing = 0;
  let failed = 0;
  for (const [i, m] of rows.entries()) {
    try {
      const s = await scheduleOf(m);
      if (s.airDays.length) airing++;
      // คง updatedAt เดิม — ตารางเปลี่ยนทุกวัน ไม่ให้ lastmod ใน sitemap ขยับทั้งหมด
      await prisma.movie.update({ where: { id: m.id }, data: { ...s, scheduleAt: new Date(), updatedAt: m.updatedAt }, select: { id: true } });
    } catch (err) {
      failed++;
      if (err.response?.status === 404) {
        await prisma.movie.update({ where: { id: m.id }, data: { airDays: [], nextEpisodeAt: null, nextEpisodeNo: null, updatedAt: m.updatedAt }, select: { id: true } });
      } else log(`tmdb ${m.tmdbId}: ${err.message}`);
    }
    if ((i + 1) % 200 === 0) log(`${i + 1}/${rows.length} — กำลังออน ${airing}`);
  }
  log(`✅ กำลังออน ${airing} เรื่อง (ตรวจ ${rows.length}, ผิดพลาด ${failed})`);
  return { checked: rows.length, airing, failed };
}
