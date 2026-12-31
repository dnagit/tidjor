import { tmdbImg } from '../../utils/tmdbImage';
// /video-sitemap.xml — คลิปของติดจอ (YouTube/TikTok ฝังในหน้า /clips/:id) ให้ Google จัดทำดัชนีวิดีโอ
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event);
  const site = (config.public.siteUrl || 'http://localhost:3000').replace(/\/+$/, '');
  const api = (config.public.apiBase || 'http://localhost:4000').replace(/\/+$/, '');
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  let items: any[] = [];
  try {
    items = (await $fetch<{ items: any[] }>(`${api}/api/clips/sitemap`)).items;
    setHeader(event, 'Cache-Control', 'public, max-age=3600');
  } catch {
    setHeader(event, 'Cache-Control', 'public, max-age=300');
  }

  const body = items.map((c) => {
    const thumb = c.thumbnailUrl
      ? (c.thumbnailUrl.startsWith('/uploads') ? `${api}${c.thumbnailUrl}` : c.thumbnailUrl)
      : (c.movie?.posterUrl ? tmdbImg(c.movie.posterUrl, 'w500') : null);
    if (!thumb) return '';
    const player = c.platform === 'tiktok'
      ? `https://www.tiktok.com/player/v1/${c.videoId}`
      : `https://www.youtube.com/embed/${c.videoId}`;
    const movie = c.movie ? ` คลิปเกี่ยวกับ${c.movie.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง'} ${c.movie.titleTh || c.movie.title}` : '';
    return `  <url>
    <loc>${site}/clips/${c.id}</loc>
    <video:video>
      <video:thumbnail_loc>${esc(thumb)}</video:thumbnail_loc>
      <video:title>${esc(c.title.slice(0, 100))}</video:title>
      <video:description>${esc(`${c.title}${movie} โดย ${c.authorName || 'ติดจอ'}`.slice(0, 2048))}</video:description>
      <video:player_loc>${esc(player)}</video:player_loc>
      <video:publication_date>${new Date(c.publishedAt).toISOString()}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:uploader>${esc(c.authorName || 'ติดจอ')}</video:uploader>
    </video:video>
  </url>`;
  }).filter(Boolean).join('\n');

  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${body}
</urlset>
`;
});
