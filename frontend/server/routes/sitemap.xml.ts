import { HIDDEN_GENRES, LANG_NAMES, landingPath } from '../../utils/landing';
import { CALENDAR_LANGS, CALENDAR_OFFSETS, calendarPath, monthKey } from '../../utils/calendar';
import { DAYS } from '../../utils/schedule';

// /sitemap.xml — หน้าหลัก + ข่าว + หน้าหนัง (/movies) และซีรีส์ (/series) ทุกเรื่อง (ดึง slug ทั้งหมดจาก /api/movies/sitemap ครั้งเดียว)
interface SitemapItem { slug: string; mediaType: 'movie' | 'tv'; updatedAt: string; episodes?: boolean }

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event);
  const site = (config.public.siteUrl || 'http://localhost:3000').replace(/\/+$/, '');
  const api = (config.public.apiBase || 'http://localhost:4000').replace(/\/+$/, '');

  const escape = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // หน้าหลัก (static)
  const urls: { loc: string; priority?: string; lastmod?: string }[] = [
    { loc: `${site}/`, priority: '1.0' },
    { loc: `${site}/movies?type=movie`, priority: '0.8' },
    { loc: `${site}/series`, priority: '0.8' },
    { loc: `${site}/reviews`, priority: '0.6' },
    { loc: `${site}/news`, priority: '0.7' },
    { loc: `${site}/upcoming`, priority: '0.8' },
    { loc: `${site}/lists`, priority: '0.7' },
    { loc: `${site}/best-2026`, priority: '0.8' },
    { loc: `${site}/clips`, priority: '0.6' },
    { loc: `${site}/contact`, priority: '0.3' },
    { loc: `${site}/advertise`, priority: '0.3' },
    { loc: `${site}/privacy`, priority: '0.2' },
    { loc: `${site}/terms`, priority: '0.2' },
  ];
  // หน้าเหรียญติดจอ: ใส่เมื่อเปิดให้ทุกคนใช้แล้วเท่านั้น (ก่อนเปิดเป็น noindex)
  const rewards = await $fetch<{ public: boolean }>(`${api}/api/rewards`).catch(() => null);
  if (rewards?.public) urls.push({ loc: `${site}/rewards`, priority: '0.5' }, { loc: `${site}/rewards/how`, priority: '0.5' });
  // ปฏิทินรายเดือน "ซีรีส์ใหม่ ธันวาคม 2569" / "หนังเข้าโรง ธันวาคม 2569"
  for (const o of CALENDAR_OFFSETS) {
    for (const kind of ['series', 'movies'] as const) {
      urls.push({ loc: `${site}${calendarPath(kind, monthKey(o))}`, priority: o === 0 ? '0.9' : '0.8' });
    }
  }

  // ตารางซีรีส์รายวัน /schedule (วันนี้) + /schedule/monday …
  urls.push({ loc: `${site}/schedule`, priority: '0.9' });
  for (let d = 0; d < 7; d++) urls.push({ loc: `${site}/schedule/${DAYS[d].slug}`, priority: '0.8' });
  // ปฏิทินแยกภาษา "ซีรีส์เกาหลีใหม่ ธันวาคม 2569" — เฉพาะที่มีอย่างน้อย 3 เรื่อง (หน้าอื่นเป็น noindex)
  await Promise.all(CALENDAR_OFFSETS.flatMap((o) => (['series', 'movies'] as const).map(async (kind) => {
    const month = monthKey(o);
    try {
      const { items } = await $fetch<{ items: { originalLanguage: string }[] }>(`${api}/api/movies/calendar`, {
        query: { type: kind === 'series' ? 'tv' : 'movie', month },
      });
      for (const l of CALENDAR_LANGS) {
        if (items.filter((m) => m.originalLanguage === l.code).length >= 3) {
          urls.push({ loc: `${site}${calendarPath(kind, month, l.code)}`, priority: o === 0 ? '0.8' : '0.7' });
        }
      }
    } catch { /* ข้ามเดือนนั้น */ }
  })));

  try {
    const { items } = await $fetch<{ items: SitemapItem[] }>(`${api}/api/movies/sitemap`);
    for (const m of items) {
      urls.push({
        loc: `${site}/${m.mediaType === 'tv' ? 'series' : 'movies'}/${encodeURIComponent(m.slug)}`,
        priority: '0.7',
        lastmod: m.updatedAt?.slice(0, 10),
      });
      // เรื่องย่อรายตอน (มีอย่างน้อย 2 ตอน)
      if (m.episodes) urls.push({ loc: `${site}/series/${encodeURIComponent(m.slug)}/episodes`, priority: '0.7', lastmod: m.updatedAt?.slice(0, 10) });
    }
    const news = await $fetch<{ items: { slug: string; updatedAt: string }[] }>(`${api}/api/news/sitemap`);
    for (const n of news.items) {
      urls.push({ loc: `${site}/news/${encodeURIComponent(n.slug)}`, priority: '0.6', lastmod: n.updatedAt?.slice(0, 10) });
    }
    const lists = await $fetch<{ items: { slug: string; updatedAt: string }[] }>(`${api}/api/lists/sitemap`);
    for (const l of lists.items) {
      urls.push({ loc: `${site}/lists/${encodeURIComponent(l.slug)}`, priority: '0.7', lastmod: l.updatedAt?.slice(0, 10) });
    }
  } catch {
    // ถ้า API ล่ม → ส่ง sitemap เฉพาะหน้า static (ไม่ให้ทั้ง sitemap พัง) และไม่ให้ cache นาน
    setHeader(event, 'Cache-Control', 'public, max-age=300');
  }

  // หน้ารวมตามหมวด/ภาษา ("หนังสยองขวัญ", "ซีรีส์เกาหลี") — เฉพาะที่มีเรื่องพอ
  try {
    const MIN = 12;
    const g = await $fetch<{ items: any[]; langCounts: Record<string, Record<string, number>> }>(`${api}/api/genres`);
    for (const type of ['movie', 'tv'] as const) {
      for (const x of g.items) {
        const n = type === 'tv' ? x.tvCount : x.filmCount;
        if (n >= MIN && !HIDDEN_GENRES.includes(x.slug)) urls.push({ loc: `${site}${landingPath({ type, genre: x.slug })}`, priority: '0.7' });
      }
      for (const lang of Object.keys(LANG_NAMES)) {
        if ((g.langCounts?.[type]?.[lang] || 0) >= MIN) urls.push({ loc: `${site}${landingPath({ type, lang })}`, priority: '0.7' });
      }
    }
  } catch {
    setHeader(event, 'Cache-Control', 'public, max-age=300');
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${escape(u.loc)}</loc>\n${u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : ''}    <priority>${u.priority || '0.5'}</priority>\n  </url>`).join('\n')}
</urlset>
`;

  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8');
  if (!getResponseHeader(event, 'Cache-Control')) setHeader(event, 'Cache-Control', 'public, max-age=3600');
  return body;
});
