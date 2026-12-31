import './loadEnv.js';
import { refreshTmdbRatings } from '../src/services/tmdbRatings.service.js';
import prisma from '../src/config/prisma.js';
import { syncMovies, syncTvSeries, syncAllMedia, syncTvDiscover, syncTvRecent, syncMoviesRecent, reslugNumeric } from '../src/services/tmdbSync.service.js';
import { translateOverviews } from '../src/services/aiOverview.service.js';
import { writeSynopses } from '../src/services/aiSynopsis.service.js';
import { englishTitles } from '../src/services/titleEn.service.js';
import { refreshChanged, refreshStale } from '../src/services/tmdbRefresh.service.js';
import { buildSearchAliases } from '../src/services/searchAliases.service.js';
import { syncAirSchedule } from '../src/services/airSchedule.service.js';
import { syncEpisodes } from '../src/services/episodes.service.js';

// ============================================================
// CLI runner
//   node scripts/syncTmdb.js [movies|tv|all] [maxPages]
//
// ตัวอย่าง:
//   node scripts/syncTmdb.js all          # ดึงทั้งหมด (ทุกหน้าที่ TMDB ยอมให้)
//   node scripts/syncTmdb.js movies 5     # ดึงเฉพาะหนัง 5 หน้าแรก
//   node scripts/syncTmdb.js tv 10        # ดึงเฉพาะซีรีย์ 10 หน้าแรก
//   node scripts/syncTmdb.js tv-discover 25   # ซีรีส์ไทย/เกาหลี/จีน/ญี่ปุ่น/ฝรั่ง/ดูได้ในไทย ชุดละ 25 หน้า
//   node scripts/syncTmdb.js tv-recent 5      # ซีรีส์เกาหลี/จีน/ญี่ปุ่น/ดูได้ในไทย ที่เพิ่งออนหรือใกล้ออน (ยังมีโหวตน้อย)
//   node scripts/syncTmdb.js movies-recent 3  # หนังเข้าโรงในไทย + หนังไทย/เกาหลี/ญี่ปุ่น/จีน ที่เพิ่งออกหรือใกล้ฉาย
//   node scripts/syncTmdb.js recent           # tv-recent + movies-recent (เติมหน้า /upcoming)
//   node scripts/syncTmdb.js overviews 500     # AI แปลเรื่องย่อไทย ให้เรื่องใกล้ออนที่ยังไม่มี (cron ทำวันละ 150)
//   node scripts/syncTmdb.js synopsis 100      # AI เรียบเรียงเรื่องย่อละเอียดจาก TMDB+Wikipedia (cron ทำวันละ 40)
//   node scripts/syncTmdb.js synopsis --slug a,b --dry   # เฉพาะเรื่อง / ทดลองไม่บันทึก
//   node scripts/syncTmdb.js synopsis 300 --soon         # เฉพาะเรื่องใกล้ฉาย/เพิ่งฉาย (ฉายใน 90 วัน หรือเพิ่งฉาย 30 วัน)
//   node scripts/syncTmdb.js synopsis 300 --soon --list  # ดูรายชื่อก่อน ไม่เรียก AI ไม่เสียเงิน
//   node scripts/syncTmdb.js episodes [จำนวน=400]       # เรื่องย่อรายตอน ซีรีส์ที่กำลังออน (--slug a,b เฉพาะเรื่อง)
//   node scripts/syncTmdb.js titles 5000      # ชื่อที่ไม่ใช่ไทย/อังกฤษ → ชื่ออังกฤษ (TMDB ก่อน ไม่มีค่อย AI แปล) (cron ทำวันละ 300)
//   node scripts/syncTmdb.js reslug           # เปลี่ยน URL ตัวเลข (tv-2026-tv-123) เป็นชื่อเรื่อง เมื่อ TMDB มีชื่อละตินแล้ว (cron ทำทุกวัน)
//   node scripts/syncTmdb.js refresh 3         # อัปเดตเรื่องที่ TMDB แจ้งว่าเปลี่ยนใน 3 วัน (cron ทำทุกวัน)
//   node scripts/syncTmdb.js schedule         # ตารางออนตอนใหม่ของซีรีส์ที่กำลังออน (หน้า /schedule) (cron ทำทุกวัน)
//   node scripts/syncTmdb.js ratings 12000     # คะแนน TMDB ของเรื่องที่ยังไม่มี/เก่าเกิน 30 วัน (cron ทำวันละ 800)
//   node scripts/syncTmdb.js aliases          # ชื่อเรียกอื่นสำหรับค้นหา ให้เรื่องที่ยังไม่มี (คำสั่งดึงข้อมูลทำให้อัตโนมัติ)
//   node scripts/syncTmdb.js refresh-stale     # อัปเดตซีรีส์ทั้งหมด + หนังใกล้/เพิ่งฉาย (ครั้งแรกครั้งเดียว)
//
// env เสริม:
//   TMDB_RATE_DELAY_MS=250    # หน่วงระหว่าง request (กัน rate limit)
// ============================================================

const [, , cmd = 'all', pagesArg] = process.argv;
const maxPages = pagesArg ? Number(pagesArg) : Infinity;
const opts = { maxPages };

async function main() {
  switch (cmd) {
    case 'movies':
      await syncMovies(opts);
      break;
    case 'tv':
      await syncTvSeries(opts);
      break;
    case 'tv-discover':
      await syncTvDiscover({ maxPages: Number.isFinite(maxPages) ? maxPages : 5 });
      break;
    case 'tv-recent':
      await syncTvRecent(Number.isFinite(maxPages) ? { maxPages } : {});
      break;
    case 'movies-recent':
      await syncMoviesRecent(Number.isFinite(maxPages) ? { maxPages } : {});
      break;
    case 'recent':
      await syncTvRecent(Number.isFinite(maxPages) ? { maxPages } : {});
      await syncMoviesRecent(Number.isFinite(maxPages) ? { maxPages } : {});
      break;
    case 'overviews':
      await translateOverviews({ limit: Number(pagesArg) || 150 });
      break;
    case 'synopsis': {
      const i = process.argv.indexOf('--slug');
      await writeSynopses({
        limit: Number(pagesArg) || 40,
        slug: i > 0 ? process.argv[i + 1] : '',
        dryRun: process.argv.includes('--dry'),
        soon: process.argv.includes('--soon'),
        listOnly: process.argv.includes('--list'),
      });
      break;
    }
    case 'titles':
      await englishTitles({ limit: Number(pagesArg) || 300 });
      break;
    case 'reslug':
      await reslugNumeric({ limit: Number(pagesArg) || 1000 });
      break;
    case 'refresh':
      await refreshChanged({ days: Number(pagesArg) || 2 });
      break;
    case 'refresh-stale':
      await refreshStale({ limit: Number(pagesArg) || 5000 });
      break;
    case 'all':
      await syncAllMedia(opts);
      break;
    case 'schedule':
      await syncAirSchedule({ limit: Number(pagesArg) || 1500 });
      break;
    case 'episodes': {
      const i = process.argv.indexOf('--slug');
      await syncEpisodes({ limit: Number(pagesArg) || 400, slug: i > 0 ? process.argv[i + 1] : '' });
      break;
    }
    case 'ratings':
      await refreshTmdbRatings({ limit: Number(pagesArg) || 1000 });
      break;
    case 'aliases':
      await buildSearchAliases({ limit: Number(pagesArg) || 1000 });
      break;
    default:
      console.error(`คำสั่งไม่ถูกต้อง: "${cmd}" — ใช้ได้: movies | tv | tv-discover | tv-recent | movies-recent | recent | overviews | titles | reslug | refresh | refresh-stale | schedule | episodes | ratings | aliases | all`);
      process.exitCode = 1;
  }
  // เรื่องที่เพิ่งดึงมา → ชื่อเรียกอื่น (ชื่ออังกฤษ/ไทยทางการ) ให้ค้นหาเจอทันที ไม่ต้องรอ cron 08:00
  if (['movies', 'tv', 'tv-discover', 'tv-recent', 'movies-recent', 'recent', 'all'].includes(cmd)) {
    await buildSearchAliases({ limit: 2000 });
  }
}

main()
  .catch((err) => {
    console.error('[tmdb-sync] หยุดทำงานเพราะ error:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
