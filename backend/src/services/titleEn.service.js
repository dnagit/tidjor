import prisma from '../config/prisma.js';
import { tmdbGet } from './tmdbSync.service.js';
import { costReport, writeJson } from './claude.js';

// ============================================================
// ชื่อเรื่องที่ไม่ใช่ไทยหรืออังกฤษ (จีน/เกาหลี/ญี่ปุ่น/ฮินดี ฯลฯ) → ใช้ชื่อภาษาอังกฤษแทนบนเว็บ
//   1) ชื่ออังกฤษทางการจาก TMDB (en-US / คำแปล / ชื่อเรียกอื่นที่เป็นตัวละติน)
//   2) ไม่มีเลย → AI (Haiku) แปลชื่อเป็นอังกฤษ (ทีละ 40 เรื่อง ถูกมาก)
// ชื่อต้นฉบับยังอยู่ใน originalTitle (แสดงใต้ชื่อบนหน้าเรื่อง และค้นหาได้)
// TMDB มีชื่อไทยเมื่อไหร่ tmdbRefresh เปลี่ยนเป็นชื่อไทยเอง
// ============================================================

const MODEL = process.env.AI_TITLE_MODEL || 'claude-haiku-5-5';
const log = (msg) => console.log(`[title-en] ${msg}`);
const latinName = (s) => {
  const t = (s || '').trim();
  return t && /[a-z]/i.test(t) && !/[^\u0000-ɏ\s\p{P}\p{S}\d]/u.test(t) ? t : '';
};

async function tmdbEnglish(m) {
  const d = await tmdbGet(`/${m.mediaType}/${m.tmdbId}`, { language: 'en-US', append_to_response: 'translations,alternative_titles' });
  const main = latinName(m.mediaType === 'tv' ? d.name : d.title);
  if (main) return main;
  const tr = (d.translations?.translations || []).find((t) => t.iso_639_1 === 'en');
  const en = latinName(tr?.data?.name || tr?.data?.title);
  if (en) return en;
  const alt = (d.alternative_titles?.titles || d.alternative_titles?.results || [])
    .filter((t) => ['US', 'GB', 'XWW', 'SG', 'PH', 'TH'].includes(t.iso_3166_1) || /english/i.test(t.type || ''))
    .map((t) => latinName(t.title)).find(Boolean);
  return alt || '';
}

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { n: { type: 'integer' }, en: { type: 'string' } },
        required: ['n', 'en'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

async function aiTranslate(list) {
  if (!list.length || !process.env.ANTHROPIC_API_KEY) return new Map();
  const prompt = list.map((m, i) => `#${i} ${m.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง'} (${m.originalLanguage || '?'}): ${m.title}`).join('\n');
  const out = await writeJson({
    model: MODEL,
    system: 'Translate each film/series title into a natural English title, as an English-language distributor would name it. Keep proper names romanized. Title only, no quotes, no year. If unsure, give a faithful literal translation.',
    prompt: `Titles (answer n by the # number):\n${prompt}`,
    schema: SCHEMA,
    effort: 'low',
  });
  const map = new Map();
  for (const it of out?.items || []) {
    const en = latinName(it.en);
    if (list[it.n] && en && en.length <= 120) map.set(it.n, en);
  }
  return map;
}

export async function englishTitles({ limit = Number(process.env.TITLE_EN_LIMIT || 300) } = {}) {
  // ชื่อที่ไม่มีอักษรไทยและไม่มีอักษรละตินเลย
  const rows = await prisma.$queryRaw`
    SELECT id, "tmdbId", "mediaType"::text AS "mediaType", title, "originalLanguage"
    FROM "Movie"
    WHERE "isPublished" AND "tmdbId" IS NOT NULL AND title !~ '[ก-๙]' AND title !~ '[A-Za-z]'
    ORDER BY popularity DESC, id
    LIMIT ${limit}`;
  log(`ชื่อที่ไม่ใช่ไทย/อังกฤษ ${rows.length} เรื่อง`);
  let official = 0;
  let ai = 0;
  const needAi = [];
  for (const m of rows) {
    try {
      const en = await tmdbEnglish(m);
      if (en) {
        await prisma.movie.update({ where: { id: m.id }, data: { title: en, titleEn: en }, select: { id: true } });
        official++;
      } else needAi.push(m);
    } catch (err) {
      log(`ดึงชื่อ ${m.title} ไม่สำเร็จ: ${err.message}`);
    }
  }
  for (let i = 0; i < needAi.length; i += 40) {
    const chunk = needAi.slice(i, i + 40);
    try {
      const map = await aiTranslate(chunk);
      for (const [n, en] of map) {
        await prisma.movie.update({ where: { id: chunk[n].id }, data: { title: en, titleEn: en }, select: { id: true } });
        ai++;
      }
    } catch (err) {
      log(`AI แปลชื่อไม่สำเร็จ: ${err.message}`);
    }
  }
  log(`✅ เปลี่ยนเป็นชื่ออังกฤษ ${official + ai} เรื่อง (ชื่อทางการ ${official}, AI แปล ${ai})`);
  costReport('title-en');
  return { official, ai };
}
