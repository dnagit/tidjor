import './loadEnv.js';
import prisma from '../src/config/prisma.js';
import { syncYoutubeChannel } from '../src/services/youtubeSync.service.js';

// node scripts/syncYoutube.js   # ดึงคลิปใหม่จากช่อง YouTube (YT_CHANNEL_ID) เข้าเว็บทันที
syncYoutubeChannel()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
