import cron from 'node-cron';
import { runCycle } from '../services/tiktok.service.js';
import { driveConfigured } from '../services/gdrive.service.js';

// ============================================================
// ตรวจโฟลเดอร์ Google Drive → เขียนแคปชันคลิปใหม่ → ส่งเข้า TikTok (ตาม TIKTOK_DAILY / TIKTOK_GAP_HOURS)
// ไม่ได้ตั้ง TIKTOK_DRIVE_FOLDER หรือ TIKTOK_CRON=off → ไม่ทำงาน
// ============================================================

export function startTiktokJob() {
  const expr = process.env.TIKTOK_CRON || '*/30 * * * *';
  if (expr === 'off' || !process.env.TIKTOK_DRIVE_FOLDER || !driveConfigured()) return;
  let running = false;
  cron.schedule(expr, async () => {
    if (running) return;
    running = true;
    try {
      await runCycle();
    } catch (err) {
      console.error('[tiktok] cron error:', err.message);
    } finally {
      running = false;
    }
  }, { timezone: 'Asia/Bangkok' });
  console.log('[tiktok] ตรวจคลิปใน Google Drive อัตโนมัติ: เปิด');
}
