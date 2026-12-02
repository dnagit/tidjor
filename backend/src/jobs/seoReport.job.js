import cron from 'node-cron';
import { sendWeeklyReport } from '../services/seoReport.service.js';

// รายงานประจำสัปดาห์เข้ากระดิ่งแอดมิน — WEEKLY_REPORT_CRON (ค่าเริ่มต้น จันทร์ 09:00 เวลาไทย, ตั้ง "off" = ปิด)
export function startSeoReportJob() {
  const schedule = process.env.WEEKLY_REPORT_CRON || '0 9 * * 1';
  if (schedule === 'off') return;
  cron.schedule(schedule, async () => {
    try { await sendWeeklyReport(); } catch (err) { console.error('[weekly-report] cron error:', err); }
  }, { timezone: 'Asia/Bangkok' });
  console.log(`[weekly-report] cron ทำงาน: "${schedule}" (Asia/Bangkok)`);
}
