import cron from 'node-cron';
import { autoPostNews, fbConfigured } from '../services/facebook.service.js';

// ============================================================
// ข่าวใหม่ → โพสต์ลงเพจ Facebook (เช็คทุก 15 นาที ครั้งละ 1 ข่าว)
// ไม่ได้ตั้ง FB_PAGE_ID / FB_PAGE_TOKEN หรือ FB_AUTOPOST=0 → ไม่ทำงาน
// ============================================================

export function startFacebookJob() {
  if (!fbConfigured() || process.env.FB_AUTOPOST === '0') return;
  let running = false;
  cron.schedule(process.env.FB_AUTOPOST_CRON || '*/15 * * * *', async () => {
    if (running) return;
    running = true;
    try {
      await autoPostNews();
    } catch (err) {
      console.error('[facebook] cron error:', err);
    } finally {
      running = false;
    }
  }, { timezone: 'Asia/Bangkok' });
  console.log('[facebook] โพสต์ข่าวใหม่ลงเพจอัตโนมัติ: เปิด');
}
