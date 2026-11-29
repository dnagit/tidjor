// BreadcrumbList (JSON-LD) — Google แสดง "ติดจอ › ข่าว › ..." ในผลค้นหาแทน URL ยาว ๆ
export function useBreadcrumb(items: { name: string; path: string }[]) {
  const site = useRuntimeConfig().public.siteUrl.replace(/\/+$/, '');
  useHead({
    script: [{
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [{ name: 'ติดจอ', path: '/' }, ...items].map((it, i) => ({
          '@type': 'ListItem', position: i + 1, name: it.name, item: `${site}${it.path}`,
        })),
      }),
    }],
  });
}
