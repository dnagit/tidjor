import cron from 'node-cron';
import { refreshOmdb } from '../services/omdb.service.js';

// ดึงคะแนน Rotten Tomatoes / IMDb จาก OMDb ทุกวัน (โควตารายวันของ OMDb เริ่มใหม่ทุกวัน)
export function startOmdbJob() {
  const schedule = process.env.OMDB_CRON || '30 7 * * *';
  if (schedule === 'off' || !process.env.OMDB_API_KEY) return;
  let running = false;
  cron.schedule(schedule, async () => {
    if (running) return;
    running = true;
    try { await refreshOmdb(); } catch (err) { console.error('[omdb] cron error:', err); } finally { running = false; }
  }, { timezone: 'Asia/Bangkok' });
  console.log(`[omdb] cron ทำงาน: "${schedule}" (Asia/Bangkok)`);
}
