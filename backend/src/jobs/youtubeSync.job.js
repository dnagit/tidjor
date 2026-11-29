import cron from 'node-cron';
import { syncYoutubeChannel } from '../services/youtubeSync.service.js';

// ดึงคลิปใหม่จากช่อง YouTube ทุกวัน — YT_SYNC_CRON (ค่าเริ่มต้น 12:00 เวลาไทย, "off" = ปิด) · ต้องตั้ง YT_CHANNEL_ID
export function startYoutubeSyncJob() {
  const schedule = process.env.YT_SYNC_CRON || '0 12 * * *';
  if (schedule === 'off' || !process.env.YT_CHANNEL_ID) return;
  let running = false;
  cron.schedule(schedule, async () => {
    if (running) return;
    running = true;
    try { await syncYoutubeChannel(); } catch (err) { console.error('[yt-sync] cron error:', err); } finally { running = false; }
  }, { timezone: 'Asia/Bangkok' });
  console.log(`[yt-sync] cron ทำงาน: "${schedule}" (Asia/Bangkok)`);
}
