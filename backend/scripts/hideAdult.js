import './loadEnv.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import prisma from '../src/config/prisma.js';
import { tmdbGet } from '../src/services/tmdbSync.service.js';
import { adultLevel, adultKeywords } from '../src/services/adultFilter.js';

// หาหนังผู้ใหญ่ในเว็บ แล้วซ่อน (isPublished = false) — ไม่ลบข้อมูล กู้คืนได้
//   node scripts/hideAdult.js                          # แสดงรายการอย่างเดียว ไม่แก้อะไร → adult-titles.json
//   node scripts/hideAdult.js --apply                  # ซ่อนกลุ่ม "ซ่อน" ตามรายการในไฟล์ (ไม่สแกนใหม่)
//        --except slug1,slug2                          #   ยกเว้นเรื่องเหล่านี้
//        --also slug3,slug4                            #   ซ่อนเรื่องจากกลุ่ม "ตรวจ" เพิ่ม
//   node scripts/hideAdult.js --hide slug1,slug2     # ซ่อนเรื่องที่ระบุ (ไม่ต้องอยู่ในรายการ)
//   node scripts/hideAdult.js --undo                   # คืนค่าเรื่องที่ซ่อนไปทั้งหมด (--only slug1,slug2 = เฉพาะบางเรื่อง)
const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../adult-titles.json');
const args = process.argv.slice(2);
const listArg = (name) => { const i = args.indexOf(name); return i >= 0 ? (args[i + 1] || '').split(',').map((s) => s.trim()).filter(Boolean) : []; };
const readFile = () => { if (!fs.existsSync(FILE)) { throw new Error('ยังไม่มีรายการ — รัน node scripts/hideAdult.js ก่อน'); } return JSON.parse(fs.readFileSync(FILE, 'utf8')); };
const save = (d) => fs.writeFileSync(FILE, JSON.stringify(d, null, 1));
// คง updatedAt เดิม (ไม่ให้ lastmod ใน sitemap เปลี่ยน)
async function setPublished(ids, value) {
  const rows = await prisma.movie.findMany({ where: { id: { in: ids }, isPublished: !value }, select: { id: true, slug: true, updatedAt: true } });
  for (const r of rows) await prisma.movie.update({ where: { id: r.id }, data: { isPublished: value, updatedAt: r.updatedAt } });
  return rows;
}

async function scan() {
  const movies = await prisma.movie.findMany({
    where: { isPublished: true, source: 'TMDB', tmdbId: { not: null } },
    select: { id: true, slug: true, title: true, tmdbId: true, mediaType: true, originalLanguage: true, watchlistCount: true, reviewCount: true },
  });
  console.log(`ตรวจ ${movies.length} เรื่อง (ไม่แก้ข้อมูล)...`);
  const found = []; let i = 0; let failed = 0; let done = 0;
  await Promise.all([...Array(4)].map(async () => {
    while (i < movies.length) {
      const m = movies[i++];
      try {
        const d = await tmdbGet(`/${m.mediaType}/${m.tmdbId}`, { append_to_response: 'keywords', language: 'en-US' });
        let level = adultLevel(d);
        // มีคนใส่ Watchlist หรือรีวิวแล้ว → ให้คนตัดสิน
        if (level === 'adult' && (m.watchlistCount || m.reviewCount)) level = 'review';
        if (level) found.push({ level, id: m.id, slug: m.slug, type: m.mediaType, title: m.title, en: d.title || d.name, lang: m.originalLanguage, votes: d.vote_count, adult: d.adult, keywords: adultKeywords(d), watchlist: m.watchlistCount, reviews: m.reviewCount });
      } catch (err) { if (err.response?.status !== 404) { failed++; } }
      if (++done % 1000 === 0) console.log(`  ${done}/${movies.length}`);
    }
  }));
  found.sort((a, b) => a.slug.localeCompare(b.slug));
  const prev = fs.existsSync(FILE) ? readFile() : {};
  save({ scannedAt: new Date().toISOString(), found, hidden: prev.hidden || [] });
  for (const [level, label] of [['adult', 'ซ่อน'], ['review', 'ตรวจ (จะไม่ซ่อนเอง)']]) {
    const rows = found.filter((f) => f.level === level);
    console.log(`\n===== ${label}: ${rows.length} เรื่อง =====`);
    for (const f of rows) console.log(`${f.slug} | ${f.en} | ${f.lang} | โหวต ${f.votes} | ${f.adult ? 'TMDB adult' : f.keywords.join(', ') || 'ชื่อเรื่อง'}${f.watchlist || f.reviews ? ` | Watchlist ${f.watchlist} รีวิว ${f.reviews}` : ''}`);
  }
  console.log(`\n✅ เสร็จ ตรวจ ${movies.length} เรื่อง ดึงไม่สำเร็จ ${failed} — ยังไม่ได้ซ่อนอะไร รายการอยู่ที่ ${FILE}`);
}

async function apply() {
  const d = readFile();
  const except = new Set(listArg('--except')); const also = new Set(listArg('--also'));
  const unknown = [...except, ...also].filter((s) => !d.found.some((f) => f.slug === s));
  if (unknown.length) throw new Error(`ไม่พบในรายการ: ${unknown.join(', ')} — ยังไม่ได้ซ่อนอะไร`);
  const target = d.found.filter((f) => (f.level === 'adult' && !except.has(f.slug)) || also.has(f.slug));
  const rows = await setPublished(target.map((f) => f.id), false);
  save({ ...d, hidden: [...new Set([...d.hidden, ...rows.map((r) => r.id)])] });
  console.log(`✅ ซ่อน ${rows.length} เรื่อง (กู้คืน: node scripts/hideAdult.js --undo)`);
}

async function hide() {
  const slugs = [...new Set(listArg('--hide'))];
  const d = fs.existsSync(FILE) ? readFile() : { found: [], hidden: [] };
  const movies = await prisma.movie.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, title: true } });
  const missing = slugs.filter((s) => !movies.some((m) => m.slug === s));
  if (!slugs.length || missing.length) throw new Error(`ไม่พบเรื่อง: ${missing.join(', ') || '(ไม่ได้ระบุ)'} — ยังไม่ได้ซ่อนอะไร`);
  const rows = await setPublished(movies.map((m) => m.id), false);
  const known = new Set(d.found.map((f) => f.id));
  save({ ...d, found: [...d.found, ...movies.filter((m) => !known.has(m.id)).map((m) => ({ level: 'manual', ...m }))], hidden: [...new Set([...d.hidden, ...rows.map((r) => r.id)])] });
  console.log(`✅ ซ่อน ${rows.length} เรื่อง (กู้คืน: node scripts/hideAdult.js --undo --only ${slugs.join(',')})`);
}

async function undo() {
  const d = readFile(); const only = new Set(listArg('--only'));
  const slugOf = new Map(d.found.map((f) => [f.id, f.slug]));
  const ids = only.size ? d.hidden.filter((id) => only.has(slugOf.get(id))) : d.hidden;
  const rows = await setPublished(ids, true);
  save({ ...d, hidden: d.hidden.filter((id) => !ids.includes(id)) });
  console.log(`✅ คืนค่า ${rows.length} เรื่อง`);
}

(args.includes('--apply') ? apply() : args.includes('--undo') ? undo() : args.includes('--hide') ? hide() : scan())
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
