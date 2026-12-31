import prisma from '../config/prisma.js';
import { tmdbGet } from './tmdbSync.service.js';
import { costReport, writeJson } from './claude.js';

// ============================================================
// เรื่องย่อรายตอน (ซีซั่นล่าสุด) ของซีรีส์ที่กำลังออน/เพิ่งออน → Movie.episodes → หน้า /series/:slug/episodes
//   ต้นฉบับ: เรื่องย่อตอนจาก TMDB ภาษาไทยก่อน ไม่มีค่อยแปลจากภาษาอังกฤษด้วย AI (ai=true มีป้ายบอกบนเว็บ)
//   ไม่มีเรื่องย่อต้นฉบับ = แสดงแค่ชื่อตอน/วันออน ไม่แต่งเอง · ตอนที่ยังไม่ออน ไม่แสดงเรื่องย่อ
//   แปลแล้วเก็บต้นฉบับไว้ (src) → รอบถัดไปไม่แปลซ้ำ ยกเว้นต้นฉบับเปลี่ยน
// ============================================================

const MODEL = process.env.AI_EPISODE_MODEL || process.env.AI_OVERVIEW_MODEL || 'claude-haiku-5-5';
const BATCH = 25; // ตอนต่อคำขอแปล
const REFRESH_HOURS = 20;
const DAY = 864e5;
const hasThai = (s) => /[ก-๙]/.test(s || '');
const log = (msg) => console.log(`[episodes] ${msg}`);
// ชื่อตอนแบบอัตโนมัติของ TMDB ("Episode 3" / "ตอนที่ 3") ไม่ต้องแสดงซ้ำ
const genericName = (s) => !s || /^(episode|ep\.?|ตอนที่|ตอน)\s*\d+$/i.test(s.trim());

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { n: { type: 'integer' }, th: { type: 'string', description: 'เรื่องย่อตอนภาษาไทย หรือ "" ถ้าแปลไม่ได้' } },
        required: ['n', 'th'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

const SYSTEM = `คุณแปลเรื่องย่อรายตอนของซีรีส์เป็นภาษาไทยสำหรับเว็บรีวิวหนัง "ติดจอ"
- แปลจากต้นฉบับที่ให้มาเท่านั้น ห้ามเพิ่มข้อมูล ชื่อตัวละคร หรือเหตุการณ์ที่ต้นฉบับไม่มี ห้ามเดาเรื่องต่อ
- ภาษาไทยที่เป็นธรรมชาติ อ่านง่าย ความยาวใกล้เคียงต้นฉบับ
- ชื่อตัวละครให้สะกดเหมือนกันทุกตอน: เขียนทับศัพท์ไทยตามที่นิยม ถ้าไม่แน่ใจให้คงตัวสะกดเดิม
- ใช้ตัวอักษรไทยหรืออังกฤษธรรมดาเท่านั้น ห้ามมีตัวอักษรที่มีเครื่องหมายแบบญี่ปุ่นโรมันจิ (เช่น ō ū)
- ถ้าต้นฉบับไม่ใช่เรื่องย่อ (เช่น มีแค่ชื่อตอน) ให้ตอบ "" สำหรับตอนนั้น`;

async function translate(m, todo) {
  const out = new Map();
  for (let i = 0; i < todo.length; i += BATCH) {
    const chunk = todo.slice(i, i + BATCH);
    const prompt = `ซีรีส์: ${m.titleTh || m.title}${m.originalTitle && m.originalTitle !== m.title ? ` (${m.originalTitle})` : ''}\n`
      + `แปลเรื่องย่อแต่ละตอน (ตอบ n ตามหมายเลข #)\n\n${chunk.map((e, k) => `#${k} ตอนที่ ${e.n}\n${e.src.slice(0, 1200)}`).join('\n\n')}`;
    const res = await writeJson({ model: MODEL, system: SYSTEM, prompt, schema: SCHEMA, effort: 'low' });
    for (const it of res?.items || []) {
      const th = (it.th || '').trim();
      if (chunk[it.n] && hasThai(th) && th.length >= 30 && !/[À-ɏ]/.test(th)) out.set(chunk[it.n].n, th);
    }
  }
  return out;
}

async function episodesOf(m) {
  const d = await tmdbGet(`/tv/${m.tmdbId}`, {});
  const season = d.next_episode_to_air?.season_number || d.last_episode_to_air?.season_number;
  if (!season) return null;
  const [th, en] = await Promise.all([
    tmdbGet(`/tv/${m.tmdbId}/season/${season}`, {}),
    tmdbGet(`/tv/${m.tmdbId}/season/${season}`, { language: 'en-US' }),
  ]);
  const enBy = new Map((en.episodes || []).map((e) => [e.episode_number, e]));
  const prev = new Map((m.episodes?.season === season ? m.episodes.list : []).map((e) => [e.n, e]));
  const today = new Date().toISOString().slice(0, 10);
  const list = [];
  const todo = [];
  for (const e of th.episodes || []) {
    const n = e.episode_number;
    const eng = enBy.get(n);
    const aired = e.air_date && e.air_date <= today;
    const nameTh = hasThai(e.name) && !genericName(e.name) ? e.name.trim() : null;
    const nameEn = !genericName(eng?.name) ? eng.name.trim() : null;
    const row = { n, name: nameTh || nameEn || null, airDate: e.air_date || null, overview: null, ai: false, src: null, runtime: e.runtime || null };
    if (aired) {
      const thText = (e.overview || '').trim();
      const enText = (eng?.overview || '').trim();
      if (hasThai(thText)) row.overview = thText;
      else if (enText.length >= 40) {
        const p = prev.get(n);
        row.src = enText;
        if (p?.ai && p.src === enText && p.overview) { row.overview = p.overview; row.ai = true; } else todo.push(row);
      }
    }
    list.push(row);
  }
  if (todo.length && process.env.ANTHROPIC_API_KEY) {
    const tr = await translate(m, todo);
    for (const row of todo) if (tr.has(row.n)) { row.overview = tr.get(row.n); row.ai = true; }
  }
  return { season, list };
}

// ซีรีส์ที่กำลังออน (มีตาราง) หรือออนตอนล่าสุดไม่เกิน 45 วัน — เรื่องดังก่อน
export async function syncEpisodes({ limit = Number(process.env.EPISODES_LIMIT || 400), slug = '' } = {}) {
  const fresh = new Date(Date.now() - REFRESH_HOURS * 3600e3);
  const recent = new Date(Date.now() - 45 * DAY);
  const select = { id: true, tmdbId: true, title: true, titleTh: true, originalTitle: true, episodes: true, updatedAt: true };
  const rows = slug
    ? await prisma.movie.findMany({ where: { slug: { in: slug.split(',') }, mediaType: 'tv', tmdbId: { not: null } }, select })
    : await prisma.$queryRaw`
      SELECT id, "tmdbId", title, "titleTh", "originalTitle", episodes, "updatedAt" FROM "Movie"
      WHERE "mediaType" = 'tv' AND "isPublished" AND "tmdbId" IS NOT NULL
        AND (cardinality("airDays") > 0 OR "lastEpisodeAt" >= ${recent} OR "nextEpisodeAt" IS NOT NULL)
        AND ("episodesAt" IS NULL OR "episodesAt" < ${fresh})
      ORDER BY (coalesce("titleTh", '') ~ '[ก-๙]') DESC, popularity DESC, id
      LIMIT ${limit}`;
  log(`ตรวจเรื่องย่อรายตอน ${rows.length} เรื่อง`);
  let withText = 0;
  let failed = 0;
  for (const [i, m] of rows.entries()) {
    try {
      const eps = await episodesOf(m);
      if (eps?.list.some((e) => e.overview)) withText++;
      // คง updatedAt เดิม ถ้าไม่มีตอนใหม่ที่มีเรื่องย่อ (lastmod ใน sitemap ไม่ขยับทุกวัน)
      const before = (m.episodes?.list || []).filter((e) => e.overview).length;
      const after = (eps?.list || []).filter((e) => e.overview).length;
      await prisma.movie.update({
        where: { id: m.id },
        data: { episodes: eps || undefined, episodesAt: new Date(), ...(after > before ? {} : { updatedAt: m.updatedAt }) },
        select: { id: true },
      });
    } catch (err) {
      failed++;
      log(`${m.title}: ${err.message}`);
    }
    if ((i + 1) % 100 === 0) log(`${i + 1}/${rows.length}`);
  }
  log(`✅ มีเรื่องย่อรายตอน ${withText} เรื่อง (ตรวจ ${rows.length}, ผิดพลาด ${failed})`);
  costReport('episodes');
  return { checked: rows.length, withText, failed };
}
