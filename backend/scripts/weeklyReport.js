import './loadEnv.js';
import prisma from '../src/config/prisma.js';
import { sendWeeklyReport, takeSnapshot, weeklyRows } from '../src/services/seoReport.service.js';

// รายงานประจำสัปดาห์
//   node scripts/weeklyReport.js            # ดูตารางย้อนหลัง 8 สัปดาห์ (ไม่ส่งอะไร)
//   node scripts/weeklyReport.js snapshot   # เก็บจำนวนหน้าใน sitemap วันนี้ (จุดเริ่มนับ)
//   node scripts/weeklyReport.js send       # เก็บ snapshot + ส่งสรุปสัปดาห์ที่แล้วเข้ากระดิ่งแอดมิน (cron ทำทุกจันทร์ 09:00)
const cmd = process.argv[2];
try {
  if (cmd === 'snapshot') console.log(await takeSnapshot());
  else if (cmd === 'send') console.log(await sendWeeklyReport());
  else console.table((await weeklyRows(8)).rows);
} finally {
  await prisma.$disconnect();
}
