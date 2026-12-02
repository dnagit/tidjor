import prisma from '../config/prisma.js';
import { countSitemapMovies } from '../controllers/movie.controller.js';

// ============================================================
// รายงานประจำสัปดาห์ (จันทร์–อาทิตย์ เวลาไทย)
//   เรื่องใหม่ (หนัง/ซีรีส์) · เรื่องย่อที่ AI แปล · รีวิวจากคนจริง · หน้าใน sitemap
//   - หน้าแอดมิน /admin ดูย้อนหลังได้ (GET /api/admin/weekly)
//   - ทุกเช้าวันจันทร์ ส่งแจ้งเตือนสรุปเข้ากระดิ่งของแอดมิน (seoReport.job)
// จำนวนหน้าใน sitemap คำนวณย้อนหลังไม่ได้ → เก็บ SeoSnapshot ตอนออกรายงานแต่ละครั้ง
// ============================================================

const DAY = 864e5;
const BKK = 7 * 3600 * 1000;
const log = (msg) => console.log(`[weekly-report] ${msg}`);

// 00:00 วันจันทร์ (เวลาไทย) ของสัปดาห์ที่มีเวลา t
export function weekStart(t = Date.now()) {
  const local = new Date(t + BKK);
  const daysSinceMon = (local.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysSinceMon) - BKK);
}
const bkkDate = (d) => new Date(d.getTime() + BKK).toISOString().slice(0, 10);

async function liveCounts() {
  const [sitemapMovies, news, lists] = await Promise.all([
    countSitemapMovies(),
    prisma.newsArticle.count({ where: { isPublished: true } }),
    prisma.topList.count({ where: { isPublished: true } }),
  ]);
  return { sitemapMovies, news, lists };
}

export async function takeSnapshot() {
  const c = await liveCounts();
  const date = new Date(`${bkkDate(new Date())}T00:00:00Z`);
  await prisma.seoSnapshot.upsert({ where: { date }, update: c, create: { date, ...c } });
  return c;
}

async function countsBetween(from, to) {
  const created = { gte: from, lt: to };
  const [newMovies, newSeries, aiOverviews, reviews] = await Promise.all([
    prisma.movie.count({ where: { mediaType: 'movie', isPublished: true, createdAt: created } }),
    prisma.movie.count({ where: { mediaType: 'tv', isPublished: true, createdAt: created } }),
    prisma.movie.count({ where: { overviewAi: true, overviewAiAt: created } }),
    prisma.review.count({ where: { createdAt: created, user: { isBot: false } } }),
  ]);
  return { newMovies, newSeries, aiOverviews, reviews };
}

// ย้อนหลัง N สัปดาห์ (แถวแรก = สัปดาห์นี้ ยังไม่จบ ใช้ตัวเลขปัจจุบัน)
export async function weeklyRows(weeks = 8) {
  const thisWeek = weekStart();
  const snaps = await prisma.seoSnapshot.findMany({ orderBy: { date: 'asc' } });
  const live = await liveCounts();
  // sitemap ณ สิ้นสัปดาห์ = snapshot ล่าสุดจนถึงเช้าวันจันทร์ถัดไป (วันที่ออกรายงาน)
  const sitemapAt = (end) => {
    const cutoff = bkkDate(end);
    const s = snaps.filter((x) => x.date.toISOString().slice(0, 10) <= cutoff).at(-1);
    return s?.sitemapMovies ?? null;
  };
  const rows = [];
  for (let i = 0; i < weeks; i++) {
    const start = new Date(thisWeek.getTime() - i * 7 * DAY);
    const end = new Date(start.getTime() + 7 * DAY);
    const c = await countsBetween(start, end);
    rows.push({
      weekStart: bkkDate(start),
      weekEnd: bkkDate(new Date(end.getTime() - DAY)),
      current: i === 0,
      ...c,
      sitemap: i === 0 ? live.sitemapMovies : sitemapAt(end),
    });
  }
  rows.forEach((r, i) => {
    const prev = rows[i + 1]?.sitemap;
    r.sitemapDelta = r.sitemap != null && prev != null ? r.sitemap - prev : null;
  });
  return { rows, live };
}

const n = (x) => Number(x || 0).toLocaleString('th-TH');
const thDay = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// เช้าวันจันทร์: เก็บ snapshot แล้วสรุปสัปดาห์ที่เพิ่งจบ ส่งแจ้งเตือนให้แอดมินทุกคน
export async function sendWeeklyReport() {
  await takeSnapshot();
  const { rows } = await weeklyRows(3);
  const w = rows[1]; // สัปดาห์ที่เพิ่งจบ
  const delta = w.sitemapDelta == null ? '' : ` (${w.sitemapDelta >= 0 ? '+' : ''}${n(w.sitemapDelta)})`;
  const body = [
    `เรื่องใหม่ ${n(w.newMovies + w.newSeries)} (หนัง ${n(w.newMovies)} · ซีรีส์ ${n(w.newSeries)})`,
    `เรื่องย่อ AI แปล ${n(w.aiOverviews)}`,
    `รีวิวจากผู้ใช้ ${n(w.reviews)}`,
    `หน้าใน sitemap ${w.sitemap == null ? '—' : n(w.sitemap)}${delta}`,
  ].join(' · ');
  const title = `📊 รายงานสัปดาห์ ${thDay(w.weekStart)}–${thDay(w.weekEnd)}`;
  const admins = await prisma.user.findMany({ where: { role: 'ADMIN', isBot: false }, select: { id: true } });
  const key = `report:${w.weekStart}`;
  await prisma.notification.createMany({
    data: admins.map((a) => ({ userId: a.id, key, title, body, url: '/admin#weekly' })),
    skipDuplicates: true,
  });
  log(`${title} — ${body} → แอดมิน ${admins.length} คน`);
  return { title, body };
}
