import prisma from '../config/prisma.js';
import { tmdbGet } from './tmdbSync.service.js';
import { costReport, writeJson } from './claude.js';

// ============================================================
// เรื่องย่อภาษาไทยแปลด้วย AI — เฉพาะเรื่องที่เพิ่งออก/ใกล้ออน และ TMDB ยังไม่มีเรื่องย่อไทย
//   ต้นฉบับ: เรื่องย่อภาษาอังกฤษ (หรือภาษาต้นฉบับ) จาก TMDB /translations — ไม่มีต้นฉบับ = ไม่แต่งขึ้นเอง
//   บันทึกลง Movie.overview + overviewAi=true → หน้าเว็บแสดงป้าย "แปลโดย AI"
//   TMDB มีเรื่องย่อไทยเมื่อไหร่ tmdbRefresh เขียนทับเอง
// Haiku ทีละ 20 เรื่องต่อคำขอ (เรื่องละไม่ถึง $0.001)
// ============================================================

const MODEL = process.env.AI_OVERVIEW_MODEL || 'claude-haiku-5-5';
const BATCH = 20;
const RETRY_DAYS = 7; // ไม่มีต้นฉบับ → ลองใหม่หลังจากนี้ (TMDB อาจเพิ่มเรื่องย่อทีหลัง)
const DAYS_BACK = 90;
const DAYS_AHEAD = 180;
const hasThai = (s) => /[฀-๿]/.test(s || '');
const log = (msg) => console.log(`[ai-overview] ${msg}`);

// เรื่องที่ควรแปล: เผยแพร่อยู่ มีโปสเตอร์ ยังไม่มีเรื่องย่อไทย และออก/ออนซีซั่นใหม่ในช่วงนี้ — เรื่องดังก่อน
async function candidates(limit) {
  const now = Date.now();
  const from = new Date(now - DAYS_BACK * 864e5);
  const to = new Date(now + DAYS_AHEAD * 864e5);
  const retry = new Date(now - RETRY_DAYS * 864e5);
  const ids = await prisma.$queryRaw`
    SELECT id FROM "Movie"
    WHERE "isPublished" AND "posterUrl" IS NOT NULL AND "tmdbId" IS NOT NULL AND NOT "overviewAi"
      AND coalesce(overview, '') !~ '[ก-๙]' AND coalesce("overviewTh", '') !~ '[ก-๙]'
      AND ("releaseDate" BETWEEN ${from} AND ${to} OR "latestSeasonAt" BETWEEN ${from} AND ${to})
      AND ("overviewAiAt" IS NULL OR "overviewAiAt" < ${retry})
    ORDER BY popularity DESC, id
    LIMIT ${limit}`;
  const rows = await prisma.movie.findMany({
    where: { id: { in: ids.map((r) => r.id) } },
    select: {
      id: true, tmdbId: true, mediaType: true, title: true, titleTh: true, originalTitle: true,
      originalLanguage: true, overview: true, overviewTh: true, releaseDate: true, updatedAt: true,
    },
  });
  const order = new Map(ids.map((r, i) => [r.id, i]));
  return rows.sort((x, y) => order.get(x.id) - order.get(y.id));
}

// เรื่องย่อต้นฉบับจาก TMDB: อังกฤษก่อน ไม่มีค่อยใช้ภาษาต้นฉบับ
async function sourceOverview(m) {
  const data = await tmdbGet(`/${m.mediaType}/${m.tmdbId}/translations`, {});
  const by = (lang) => (data.translations || []).find((t) => t.iso_639_1 === lang && (t.data?.overview || '').trim());
  const t = by('en') || by(m.originalLanguage) || (data.translations || []).find((x) => (x.data?.overview || '').trim());
  return t ? { lang: t.iso_639_1, text: t.data.overview.trim() } : null;
}

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          th: { type: 'string', description: 'เรื่องย่อภาษาไทย หรือ "" ถ้าแปลไม่ได้' },
        },
        required: ['n', 'th'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

const SYSTEM = `คุณแปลเรื่องย่อหนังและซีรีส์เป็นภาษาไทยสำหรับเว็บรีวิวหนัง "ติดจอ"
- แปลจากต้นฉบับที่ให้มาเท่านั้น ห้ามเพิ่มข้อมูล ชื่อตัวละคร นักแสดง หรือเหตุการณ์ที่ต้นฉบับไม่มี ห้ามเดาตอนจบ
- ภาษาไทยที่เป็นธรรมชาติ อ่านง่าย แบบเรื่องย่อในเว็บหนังไทย ความยาวใกล้เคียงต้นฉบับ (ไม่เกิน 5 ประโยค)
- ชื่อคนและสถานที่: เขียนทับศัพท์ภาษาไทยตามที่นิยม ถ้าไม่แน่ใจให้คงตัวสะกดเดิม
- ถ้าต้นฉบับไม่ใช่เรื่องย่อ (เช่น มีแค่ชื่อเรื่องหรือข้อความโฆษณา) หรือมีเนื้อหาไม่เหมาะสม ให้ตอบ "" สำหรับเรื่องนั้น`;

async function translateBatch(batch) {
  const prompt = batch.map((b, i) => [
    `#${i}`,
    `ประเภท: ${b.m.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง'}`,
    `ชื่อ: ${b.m.titleTh || b.m.title}${b.m.originalTitle && b.m.originalTitle !== b.m.title ? ` (${b.m.originalTitle})` : ''}`,
    `เรื่องย่อต้นฉบับ (${b.src.lang}): ${b.src.text.slice(0, 1500)}`,
  ].join('\n')).join('\n\n');
  const out = await writeJson({ model: MODEL, system: SYSTEM, prompt: `แปลเรื่องย่อต่อไปนี้ (ตอบ n ตามหมายเลข #)\n\n${prompt}`, schema: SCHEMA, effort: 'low' });
  const map = new Map();
  for (const it of out?.items || []) {
    const th = (it.th || '').trim();
    if (batch[it.n] && hasThai(th) && th.length >= 40) map.set(it.n, th);
  }
  return map;
}

export async function translateOverviews({ limit = Number(process.env.AI_OVERVIEW_LIMIT || 150) } = {}) {
  if (!process.env.ANTHROPIC_API_KEY) { log('ข้าม: ยังไม่ได้ตั้ง ANTHROPIC_API_KEY'); return { translated: 0 }; }
  const list = await candidates(limit);
  log(`เรื่องที่ยังไม่มีเรื่องย่อไทย ${list.length} เรื่อง`);
  let translated = 0;
  let noSource = 0;
  let failed = 0;

  for (let i = 0; i < list.length; i += BATCH) {
    const chunk = list.slice(i, i + BATCH);
    const batch = [];
    for (const m of chunk) {
      try {
        const src = await sourceOverview(m);
        if (src) batch.push({ m, src });
        else {
          noSource++;
          await prisma.movie.update({ where: { id: m.id }, data: { overviewAiAt: new Date(), updatedAt: m.updatedAt }, select: { id: true } });
        }
      } catch (err) {
        failed++;
        log(`ดึงต้นฉบับ ${m.title} ไม่สำเร็จ: ${err.message}`);
      }
    }
    if (!batch.length) continue;
    let result;
    try {
      result = await translateBatch(batch);
    } catch (err) {
      failed += batch.length;
      log(`แปลไม่สำเร็จ (${batch.length} เรื่อง): ${err.message}`);
      continue;
    }
    for (const [n, b] of batch.entries()) {
      const th = result.get(n);
      await prisma.movie.update({
        where: { id: b.m.id },
        // แปลไม่ได้ → จดเวลาที่ลองไว้ แต่คง updatedAt เดิม (ไม่ให้ lastmod ใน sitemap เปลี่ยน)
        data: th ? { overview: th, overviewAi: true, overviewAiAt: new Date() } : { overviewAiAt: new Date(), updatedAt: b.m.updatedAt },
        select: { id: true },
      });
      if (th) translated++;
    }
    log(`${Math.min(i + BATCH, list.length)}/${list.length} — แปลแล้ว ${translated}`);
  }
  log(`✅ แปลเรื่องย่อ ${translated} เรื่อง, ไม่มีต้นฉบับ ${noSource}, ล้มเหลว ${failed}`);
  costReport('ai-overview');
  return { translated, noSource, failed };
}
