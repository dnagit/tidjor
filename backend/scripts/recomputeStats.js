import './loadEnv.js';
import prisma from '../src/config/prisma.js';
import { recomputeMovieStats } from '../src/services/movieStats.service.js';

// คำนวณคะแนนของทุกเรื่องที่มีคนให้คะแนนใหม่ (เช่น หลังเพิ่ม "ผู้ชมชอบ %") — รันซ้ำได้ ไม่เสียข้อมูล
//   node scripts/recomputeStats.js
const rows = await prisma.review.findMany({ distinct: ['movieId'], select: { movieId: true } });
let n = 0;
for (const { movieId } of rows) {
  await recomputeMovieStats(movieId);
  if (++n % 200 === 0) console.log(`  ${n}/${rows.length}`);
}
const shown = await prisma.movie.count({ where: { likePercent: { not: null } } });
console.log(`✅ คำนวณใหม่ ${n} เรื่อง · มี "ผู้ชมชอบ %" แล้ว ${shown} เรื่อง (ต้องมีผู้ใช้จริงให้คะแนนอย่างน้อย 3 คน)`);
await prisma.$disconnect();
