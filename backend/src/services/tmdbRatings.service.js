import prisma from '../config/prisma.js';
import { tmdbGet } from './tmdbSync.service.js';
import { tmdbScore } from './tmdb.service.js';

// คะแนน TMDB ของเรื่องที่ยังไม่มี หรืออัปเดตล่าสุดเกิน staleDays วัน (เรียงตามความนิยม)
// ดึงรายละเอียดแบบเบา (ไม่ append credits/videos) · ทำพร้อมกัน 4 เรื่อง
export async function refreshTmdbRatings({ limit = 500, staleDays = 30 } = {}) {
  const old = new Date(Date.now() - staleDays * 864e5);
  const rows = await prisma.movie.findMany({
    where: { tmdbId: { not: null }, OR: [{ tmdbRatingAt: null }, { tmdbRatingAt: { lt: old } }] },
    orderBy: [{ tmdbRatingAt: { sort: 'asc', nulls: 'first' } }, { popularity: 'desc' }],
    take: limit,
    select: { id: true, tmdbId: true, mediaType: true },
  });
  let done = 0, failed = 0;
  const queue = [...rows];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let m; (m = queue.shift());) {
      try {
        const d = await tmdbGet(`/${m.mediaType === 'tv' ? 'tv' : 'movie'}/${m.tmdbId}`, { language: 'en-US' });
        await prisma.movie.update({ where: { id: m.id }, data: tmdbScore(d) });
        done++;
      } catch (err) {
        failed++;
        // ลบจาก TMDB แล้ว → บันทึกเวลาไว้ ไม่ต้องลองทุกวัน
        if (err.response?.status === 404) await prisma.movie.update({ where: { id: m.id }, data: { tmdbRatingAt: new Date() } });
      }
      if ((done + failed) % 500 === 0) console.log(`[tmdb-ratings] ${done + failed}/${rows.length}`);
    }
  }));
  const left = await prisma.movie.count({ where: { tmdbId: { not: null }, tmdbRatingAt: null } });
  console.log(`[tmdb-ratings] อัปเดต ${done} เรื่อง · ไม่สำเร็จ ${failed} · ยังไม่มีคะแนน ${left} เรื่อง`);
  return { done, failed, left };
}
