import './loadEnv.js';
import prisma from '../src/config/prisma.js';
import { refreshOmdb } from '../src/services/omdb.service.js';

// ดึงคะแนน Rotten Tomatoes / IMDb / Metacritic จาก OMDb
//   node scripts/omdb.js          # วันละไม่เกิน OMDB_DAILY_LIMIT (800) เรื่อง — cron ทำให้ทุกเช้า 07:30
//   node scripts/omdb.js 200      # กำหนดจำนวนเอง
await refreshOmdb(process.argv[2] ? { limit: Number(process.argv[2]) } : {});
await prisma.$disconnect();
