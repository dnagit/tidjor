// รวม URL ที่เป็นหน้าเดียวกันให้เหลือแบบเดียว (301): www → ไม่มี www, /series/ → /series
export default defineEventHandler((event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return;
  const site = new URL(useRuntimeConfig(event).public.siteUrl || 'http://localhost:3000');
  const host = getRequestHost(event, { xForwardedHost: true });
  const [path, query] = event.path.split(/\?(.*)/s);

  const www = host === `www.${site.host}`;
  // ไม่แตะ /_nuxt, /api และ path แปลก ๆ อย่าง //evil.com/
  const slash = path.length > 1 && path.endsWith('/') && !path.includes('//') && !/^\/(_|api\/)/.test(path);
  if (!www && !slash) return;

  const to = `${slash ? path.replace(/\/+$/, '') : path}${query ? `?${query}` : ''}`;
  return sendRedirect(event, www ? `${site.origin}${to.replace(/^\/+/, '/')}` : to, 301);
});
