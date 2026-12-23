import axios from 'axios';
import prisma from '../config/prisma.js';

// คะแนน Rotten Tomatoes / IMDb / Metacritic จาก OMDb (ค้นด้วยรหัส IMDb ที่ได้จาก TMDB)
// โควตาฟรี 1,000 ครั้ง/วัน (รีวิว AI ใช้ OMDb ด้วยวันละไม่กี่ครั้ง) → ค่าเริ่มต้นวันละ 800
// เรื่องที่ยังไม่เคยดึงมาก่อน แล้วค่อยอัปเดตของเดิม: เรื่องออกไม่ถึง 1 ปี ทุก 14 วัน · เก่ากว่านั้นทุก 120 วัน
//   env: OMDB_API_KEY, OMDB_DAILY_LIMIT=800, OMDB_CRON (ค่าเริ่มต้น 07:30 · off = ปิด)
const DAY = 864e5;
const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return v && v !== 'N/A' && Number.isFinite(n) ? n : null; };

export function parseOmdb(d) {
  if (d?.Response !== 'True') return { rtScore: null, imdbRating: null, imdbVotes: null, metascore: null };
  const rt = (d.Ratings || []).find((r) => r.Source === 'Rotten Tomatoes');
  return {
    rtScore: rt ? num(rt.Value) : null,
    imdbRating: num(d.imdbRating),
    imdbVotes: num(d.imdbVotes),
    metascore: num(d.Metascore),
  };
}

export async function refreshOmdb({ limit = Number(process.env.OMDB_DAILY_LIMIT || 800) } = {}) {
  const apikey = process.env.OMDB_API_KEY;
  if (!apikey) { console.log('[omdb] ไม่มี OMDB_API_KEY ข้าม'); return { done: 0 }; }
  const now = Date.now();
  const select = { id: true, imdbId: true };
  const fresh = await prisma.movie.findMany({
    where: { imdbId: { not: null }, isPublished: true, omdbAt: null },
    orderBy: { popularity: 'desc' }, take: limit, select,
  });
  const stale = fresh.length >= limit ? [] : await prisma.movie.findMany({
    where: {
      imdbId: { not: null }, isPublished: true,
      OR: [
        { releaseDate: { gte: new Date(now - 365 * DAY) }, omdbAt: { lt: new Date(now - 14 * DAY) } },
        { omdbAt: { lt: new Date(now - 120 * DAY) } },
      ],
    },
    orderBy: { omdbAt: 'asc' }, take: limit - fresh.length, select,
  });
  let done = 0, rt = 0;
  for (const m of [...fresh, ...stale]) {
    let data;
    try {
      ({ data } = await axios.get('https://www.omdbapi.com/', { params: { i: m.imdbId, apikey }, timeout: 10000 }));
    } catch (err) {
      console.warn(`[omdb] ${m.imdbId} ล้มเหลว: ${err.response?.status || err.message}`);
      if (err.response?.status === 401) break; // คีย์ผิดหรือโควตาวันนี้หมด
      continue;
    }
    if (/limit/i.test(data?.Error || '')) { console.log('[omdb] โควตาวันนี้หมดแล้ว'); break; }
    const s = parseOmdb(data);
    await prisma.movie.update({ where: { id: m.id }, data: { ...s, omdbAt: new Date() } });
    done++;
    if (s.rtScore != null) rt++;
    await new Promise((r) => setTimeout(r, 150));
  }
  const total = await prisma.movie.count({ where: { rtScore: { not: null } } });
  console.log(`[omdb] อัปเดต ${done} เรื่อง (มี Rotten Tomatoes ${rt}) · ทั้งเว็บมีคะแนน RT ${total} เรื่อง`);
  return { done, rt, total };
}
