import cron from 'node-cron';
import { purgePersonalData } from '../services/rewards.service.js';

// ลบข้อมูลติดต่อผู้แลกรางวัลที่ปิดรายการเกิน 90 วัน ทุกวัน 04:30 (เวลาไทย)
export function startRewardsJob() {
  cron.schedule('30 4 * * *', () => { purgePersonalData().catch((err) => console.error('[rewards] cron error:', err)); }, { timezone: 'Asia/Bangkok' });
}
