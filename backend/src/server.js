import 'dotenv/config';
import app from './app.js';
import { startAiReviewJob } from './jobs/aiReview.job.js';
import { startTmdbSyncJob } from './jobs/tmdbSync.job.js';
import { startAiNewsJob } from './jobs/aiNews.job.js';
import { startFacebookJob } from './jobs/facebook.job.js';
import { startOmdbJob } from './jobs/omdb.job.js';
import { startRewardsJob } from './jobs/rewards.job.js';
import { startNotificationJob } from './jobs/notification.job.js';
import { startAiListJob } from './jobs/aiList.job.js';
import { startTmdbRefreshJob } from './jobs/tmdbRefresh.job.js';
import { startYoutubeSyncJob } from './jobs/youtubeSync.job.js';
import { startSeoReportJob } from './jobs/seoReport.job.js';
import { startTiktokJob } from './jobs/tiktok.job.js';

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`🎬 Tid Jor API running on http://localhost:${PORT}`);
  startTmdbSyncJob();
  startAiReviewJob();
  startAiNewsJob();
  startFacebookJob();
  startNotificationJob();
  startRewardsJob();
  startOmdbJob();
  startAiListJob();
  startTmdbRefreshJob();
  startYoutubeSyncJob();
  startSeoReportJob();
  startTiktokJob();
});
