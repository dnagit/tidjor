import prisma from '../config/prisma.js';
import { tmdbGet } from './tmdbSync.service.js';
import { costReport, writeJson } from './claude.js';

// ============================================================
// เรื่องย่อแบบละเอียด (Movie.synopsis) — AI เรียบเรียงเป็นภาษาไทยจากข้อมูลจริงเท่านั้น:
//   - เรื่องย่อ TMDB (ไทย/อังกฤษ/ภาษาต้นฉบับ) + คำโปรย + รายชื่อตัวละครและนักแสดง
//   - ซีรีส์: เรื่องย่อ 3 ตอนแรกของซีซั่น 1 (ปูเรื่อง ไม่ใช่ตอนจบ)
//   - Wikipedia ไทย/อังกฤษ/ภาษาต้นฉบับ — หาหน้าจากรหัส Wikidata ที่ TMDB ให้ (ไม่หยิบผิดเรื่อง)
//   ข้อมูลน้อยเกินไป → ไม่เขียน (ไม่แต่งเพิ่ม) แล้วลองใหม่ภายหลัง
//   หน้าเว็บแสดงป้าย "เรียบเรียงโดย AI" · แอดมินแก้เองได้ (synopsisAi → false)
// Haiku เรื่องละ ~$0.002 · cron ทำวันละ AI_SYNOPSIS_LIMIT เรื่อง (ค่าเริ่ม 40) เรื่องใกล้ฉาย/เพิ่งฉายก่อน แล้วเรื่องกำลังออน
// ============================================================

const MODEL = process.env.AI_SYNOPSIS_MODEL || 'claude-haiku-5-5';
const RETRY_DAYS = 14;
const MIN_SOURCE = 600; // ตัวอักษรของข้อมูลรวม (นอกจากเรื่องย่อสั้นที่มีอยู่แล้ว) ขั้นต่ำที่จะเขียน
const WIKI_UA = process.env.WIKI_USER_AGENT || 'MovieSynopsisBot/1.0 (+https://www.mediawiki.org/wiki/API:Etiquette)';
const hasThai = (s) => /[ก-๙]/.test(s || '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`[ai-synopsis] ${msg}`);
const clip = (s, n) => (s || '').replace(/\s+\n/g, '\n').trim().slice(0, n);

// Wikipedia/Wikidata: ช้า ๆ (1 คำขอ/วินาที) และรอเมื่อโดนจำกัด
async function wikiJson(url, attempt = 1) {
  await sleep(1000);
  const res = await fetch(url, { headers: { 'User-Agent': WIKI_UA, 'Api-User-Agent': WIKI_UA } });
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    await sleep(5000 * attempt);
    return wikiJson(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`wiki ${res.status}`);
  return res.json();
}

// หัวข้อที่เป็นเนื้อเรื่อง/ตัวละคร (ไม่เอาเรตติ้ง รางวัล การผลิต)
const KEEP_SECTION = /plot|synopsis|premise|story|summary|characters?|cast|เรื่องย่อ|เนื้อเรื่อง|เรื่องราว|โครงเรื่อง|ตัวละคร|นักแสดง|줄거리|시놉시스|등장인물|기획|あらすじ|ストーリー|登場人物|キャスト|剧情|劇情|简介|簡介|角色|演員|演员|故事/i;

function pickSections(text) {
  // explaintext ให้หัวข้อเป็น "== ชื่อ ==" → เก็บย่อหน้าแรก + หัวข้อเนื้อเรื่อง/ตัวละคร
  const parts = text.split(/\n(?=={2,}[^=])/);
  const out = [parts[0]];
  for (const p of parts.slice(1)) {
    const head = (p.match(/^={2,}\s*(.+?)\s*={2,}/) || [])[1] || '';
    if (KEEP_SECTION.test(head)) out.push(p);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

async function wikiSources(wikidataId, originalLanguage) {
  if (!wikidataId) return [];
  const wd = await wikiJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${wikidataId}&props=sitelinks&format=json`);
  const links = wd.entities?.[wikidataId]?.sitelinks || {};
  const langs = [...new Set(['th', 'en', originalLanguage].filter(Boolean))];
  const out = [];
  for (const lang of langs) {
    const title = links[`${lang}wiki`]?.title;
    if (!title) continue;
    const r = await wikiJson(`https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(title)}`);
    const text = pickSections(r.query?.pages?.[0]?.extract || '');
    if (text.length > 150) out.push({ label: `Wikipedia (${lang})`, text: clip(text, lang === 'th' || lang === 'en' ? 6000 : 4000) });
    if (out.length >= 2) break; // สองภาษาพอ (ไทย + อังกฤษ หรือ ภาษาต้นฉบับ)
  }
  return out;
}

// รวบรวมข้อมูลทั้งหมดของเรื่อง → [{ label, text }]
async function gather(m) {
  const tv = m.mediaType === 'tv';
  const d = await tmdbGet(`/${m.mediaType}/${m.tmdbId}`, {
    language: 'en-US',
    append_to_response: `translations,external_ids,${tv ? 'aggregate_credits' : 'credits'}`,
  });
  const sources = [];
  const tr = d.translations?.translations || [];
  const ov = (lang) => tr.find((t) => t.iso_639_1 === lang && (t.data?.overview || '').trim())?.data.overview.trim();
  for (const lang of [...new Set(['th', 'en', m.originalLanguage])]) {
    const t = ov(lang);
    if (t) sources.push({ label: `เรื่องย่อ TMDB (${lang})`, text: clip(t, 2500) });
  }
  if (d.tagline) sources.push({ label: 'คำโปรย', text: d.tagline });

  const cast = tv
    ? (d.aggregate_credits?.cast || []).slice(0, 10).map((c) => [c.roles?.[0]?.character, c.name])
    : (d.credits?.cast || []).slice(0, 10).map((c) => [c.character, c.name]);
  const castText = cast.filter(([ch, n]) => ch && n).map(([ch, n]) => `${ch} — ${n}`).join('\n');
  if (castText) sources.push({ label: 'ตัวละคร — นักแสดง', text: castText });

  // ซีรีส์: เรื่องย่อ 3 ตอนแรก (ปูเรื่อง)
  if (tv) {
    try {
      const s1 = await tmdbGet(`/tv/${m.tmdbId}/season/1`, { language: 'en-US' });
      const eps = (s1.episodes || []).slice(0, 3).filter((e) => (e.overview || '').trim().length > 40);
      if (eps.length) sources.push({ label: 'เรื่องย่อตอนแรก ๆ (ซีซั่น 1)', text: eps.map((e) => `EP${e.episode_number}: ${clip(e.overview, 800)}`).join('\n') });
    } catch { /* ไม่มีซีซั่น 1 */ }
  }

  try {
    sources.push(...await wikiSources(d.external_ids?.wikidata_id, m.originalLanguage));
  } catch (err) {
    log(`Wikipedia ${m.title}: ${err.message}`);
  }
  return sources;
}

const SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean', description: 'false ถ้าข้อมูลไม่พอจะเขียนเรื่องย่อที่ละเอียดกว่าเรื่องย่อสั้น' },
    synopsis: { type: 'string', description: 'เรื่องย่อภาษาไทย แบ่งย่อหน้าด้วยบรรทัดว่าง' },
  },
  required: ['ok', 'synopsis'],
  additionalProperties: false,
};

const SYSTEM = `คุณเขียนเรื่องย่อหนังและซีรีส์ภาษาไทยแบบละเอียดสำหรับเว็บ "ติดจอ" โดยเรียบเรียงจากข้อมูลที่ให้มาเท่านั้น
กติกา:
- ใช้เฉพาะข้อเท็จจริงในข้อมูลที่ให้มา ห้ามเพิ่มเหตุการณ์ ตัวละคร ความสัมพันธ์ หรือรายละเอียดที่ข้อมูลไม่ได้บอก ถ้าข้อมูลขัดกันให้ใช้ส่วนที่ตรงกันหลายแหล่ง
- เล่าการปูเรื่อง: โลกของเรื่อง ตัวละครหลัก (ใส่ชื่อนักแสดงในวงเล็บตอนเอ่ยชื่อครั้งแรก ถ้ามีในข้อมูล) เป้าหมาย ปมขัดแย้ง และสิ่งที่ผู้ชมจะได้ติดตาม
- ห้ามเปิดเผยตอนจบ จุดหักมุม หรือใครตาย แม้ข้อมูลจะเล่าไว้ ให้เล่าถึงแค่ช่วงต้นถึงกลางเรื่อง
- ห้ามแสดงความเห็นว่าดีหรือไม่ดี ห้ามเขียนเหมือนได้ดูมาแล้ว ห้ามคำโฆษณาเกินจริง
- ภาษาไทยที่อ่านลื่น แบบเรื่องย่อในเว็บหนังไทย 3-5 ย่อหน้า ยาวประมาณ 700-1500 ตัวอักษร (ข้อมูลน้อยก็เขียนสั้นลงได้ แต่ห้ามเติมน้ำ)
- ชื่อเรื่อง ชื่อตัวละคร สถานที่: ถ้าข้อมูลภาษาไทยมีชื่อไทยให้ใช้ตามนั้น ไม่งั้นทับศัพท์ตามที่นิยม หรือคงตัวสะกดละติน
- ถ้าข้อมูลมีแค่เรื่องย่อสั้น ๆ ไม่พอจะเขียนให้ละเอียดขึ้นโดยไม่แต่งเพิ่ม ให้ตอบ ok=false และ synopsis=""
- เนื้อหาไม่เหมาะสม (เช่น หนังผู้ใหญ่) ให้ตอบ ok=false`;

async function write(m, sources) {
  const header = [
    `ประเภท: ${m.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง'}`,
    `ชื่อ: ${m.titleTh || m.title}${m.originalTitle && m.originalTitle !== m.title ? ` (${m.originalTitle})` : ''}`,
    m.releaseDate && `ปี: ${new Date(m.releaseDate).getUTCFullYear()}`,
    m.overview && `เรื่องย่อสั้นที่มีอยู่บนเว็บ: ${m.overview}`,
  ].filter(Boolean).join('\n');
  const body = sources.map((s) => `### ${s.label}\n${s.text}`).join('\n\n');
  const out = await writeJson({ model: MODEL, system: SYSTEM, prompt: `${header}\n\nข้อมูล:\n\n${body}`, schema: SCHEMA, effort: 'low' });
  const text = (out?.synopsis || '').replace(/\n{3,}/g, '\n\n').trim();
  if (!out?.ok || !hasThai(text) || text.length < 350 || text.length < (m.overview || '').length * 1.4) return null;
  return text;
}

async function candidates(limit, slug, soonOnly = false) {
  const select = {
    id: true, tmdbId: true, mediaType: true, slug: true, title: true, titleTh: true, originalTitle: true,
    originalLanguage: true, overview: true, releaseDate: true, updatedAt: true,
  };
  if (slug) return prisma.movie.findMany({ where: { slug: { in: slug.split(',') }, tmdbId: { not: null } }, select });
  const since = new Date(Date.now() - 2 * 365 * 864e5);
  const retry = new Date(Date.now() - RETRY_DAYS * 864e5);
  const ids = await prisma.$queryRaw`
    SELECT id FROM "Movie"
    WHERE "isPublished" AND "posterUrl" IS NOT NULL AND "tmdbId" IS NOT NULL AND synopsis IS NULL
      AND ("synopsisAt" IS NULL OR "synopsisAt" < ${retry})
      AND ("reviewCount" > 0 OR "releaseDate" >= ${since} OR "latestSeasonAt" >= ${since})
      AND (${!soonOnly} OR ("releaseDate" BETWEEN now() - interval '30 days' AND now() + interval '90 days')
        OR ("latestSeasonAt" BETWEEN now() - interval '30 days' AND now() + interval '90 days'))
    ORDER BY
      -- ใกล้ฉาย/เพิ่งฉาย ก่อน (ช่วงที่คนค้น "เรื่องย่อ" มากที่สุด)
      coalesce(("releaseDate" BETWEEN now() - interval '30 days' AND now() + interval '90 days')
        OR ("latestSeasonAt" BETWEEN now() - interval '30 days' AND now() + interval '90 days'), false) DESC,
      -- ชื่อไทยก่อน (คนไทยค้นเรื่องที่มีชื่อไทย)
      (coalesce("titleTh", '') ~ '[ก-๙]' OR title ~ '[ก-๙]') DESC,
      -- กำลังออน (อยู่ในตาราง /schedule) แล้วเรื่องที่มีรีวิว
      coalesce(cardinality("airDays") > 0 OR "nextEpisodeAt" >= now() - interval '7 days', false) DESC,
      ("reviewCount" > 0) DESC,
      -- เรื่องที่คนไทยดู: มีชื่อไทย / ซีรีส์เกาหลี ไทย จีน ญี่ปุ่น ก่อนเรื่องดังระดับโลก
      (coalesce("titleTh", '') ~ '[ก-๙]' OR title ~ '[ก-๙]') DESC,
      CASE "originalLanguage" WHEN 'ko' THEN 0 WHEN 'th' THEN 0 WHEN 'zh' THEN 1 WHEN 'ja' THEN 2 ELSE 3 END,
      popularity DESC, id
    LIMIT ${limit}`;
  const rows = await prisma.movie.findMany({ where: { id: { in: ids.map((r) => r.id) } }, select });
  const order = new Map(ids.map((r, i) => [r.id, i]));
  return rows.sort((x, y) => order.get(x.id) - order.get(y.id));
}

// dryRun: เขียนแต่ไม่บันทึก แสดงผลใน log
// soon: เฉพาะเรื่องใกล้ฉาย/เพิ่งฉาย · listOnly: แสดงรายชื่อที่จะเขียน ไม่เรียก AI
export async function writeSynopses({ limit = Number(process.env.AI_SYNOPSIS_LIMIT || 40), slug = '', dryRun = false, soon = false, listOnly = false } = {}) {
  if (listOnly) {
    const list = await candidates(limit, slug, soon);
    const d = (x) => (x ? new Date(x).toISOString().slice(0, 10) : '-');
    for (const m of list) console.log(`${m.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง '}  ${d(m.releaseDate)}  ${m.titleTh || m.title}  (/${m.mediaType === 'tv' ? 'series' : 'movies'}/${m.slug})`);
    log(`${list.length} เรื่อง`);
    return { written: 0 };
  }
  if (!process.env.ANTHROPIC_API_KEY) { log('ข้าม: ยังไม่ได้ตั้ง ANTHROPIC_API_KEY'); return { written: 0 }; }
  const list = await candidates(limit, slug, soon);
  log(`จะเขียนเรื่องย่อละเอียด ${list.length} เรื่อง${dryRun ? ' (ทดลอง ไม่บันทึก)' : ''}`);
  let written = 0;
  let thin = 0;
  let failed = 0;
  const skip = (m) => !dryRun && prisma.movie.update({ where: { id: m.id }, data: { synopsisAt: new Date(), updatedAt: m.updatedAt }, select: { id: true } });

  for (const m of list) {
    try {
      const sources = await gather(m);
      const extra = sources.reduce((n, s) => n + s.text.length, 0) - (m.overview || '').length;
      if (extra < MIN_SOURCE) { thin++; await skip(m); continue; }
      const text = await write(m, sources);
      if (!text) { thin++; await skip(m); continue; }
      if (dryRun) {
        console.log(`\n===== ${m.titleTh || m.title} (${m.slug}) — ${text.length} ตัวอักษร · แหล่ง: ${sources.map((s) => s.label).join(', ')}\n${text}`);
      } else {
        await prisma.movie.update({ where: { id: m.id }, data: { synopsis: text, synopsisAi: true, synopsisAt: new Date() }, select: { id: true } });
      }
      written++;
    } catch (err) {
      failed++;
      log(`${m.title}: ${err.message}`);
    }
  }
  log(`✅ เขียน ${written} เรื่อง, ข้อมูลไม่พอ ${thin}, ล้มเหลว ${failed}`);
  costReport('ai-synopsis');
  return { written, thin, failed };
}
