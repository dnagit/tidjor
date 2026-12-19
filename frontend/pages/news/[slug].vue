<script setup lang="ts">
const route = useRoute();
const config = useRuntimeConfig();

const { data: article, error } = await useFetch<any>(`/api/news/slug/${route.params.slug}`, {
  baseURL: config.public.apiBase,
});
if (error.value && error.value.statusCode !== 404) {
  throw createError({ statusCode: 503, statusMessage: 'โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' });
}
if (!article.value) throw createError({ statusCode: 404, statusMessage: 'ไม่พบข่าว' });
const a = article.value;
useBreadcrumb([{ name: 'ข่าว', path: '/news' }, { name: a.title, path: `/news/${a.slug}` }]);

// คลิปจากติดจอ (TikTok/YouTube) + VideoObject ให้ Google แสดงในผลค้นหาแบบวิดีโอ
const { data: clips } = await useFetch<{ items: any[] }>('/api/clips', {
  baseURL: config.public.apiBase,
  query: { newsId: a.id, limit: 12 },
});
if (clips.value?.items?.length) {
  useHead({
    script: clips.value.items.slice(0, 5).map((c: any) => ({
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: c.title,
        description: c.title,
        thumbnailUrl: [clipThumb(c, config.public.apiBase)].filter(Boolean),
        uploadDate: c.publishedAt,
        embedUrl: clipEmbedUrl(c).split('?')[0],
        url: c.url,
      }),
    })),
  });
}


// เนื้อข่าว: ย่อหน้าคั่นด้วยบรรทัดว่าง, "## " = หัวข้อย่อย (render เป็นข้อความล้วน ไม่ใช้ v-html)
// [ข้อความ](/path) = ลิงก์ไปหน้าในเว็บเท่านั้น (ลิงก์ภายนอกแสดงเป็นข้อความตามเดิม)
function linkParts(text: string): { t: string; to?: string }[] {
  const out: { t: string; to?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(/\[([^\]\n]+)\]\((\/(?!\/)[^\s)]*)\)/g)) {
    if (m.index! > last) out.push({ t: text.slice(last, m.index) });
    out.push({ t: m[1], to: m[2] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  return out;
}
const blocks = computed(() => a.content.split(/\n{2,}/).map((b: string) => b.trim()).filter(Boolean)
  .map((b: string) => (b.startsWith('## ') ? { h: b.slice(3) } : { parts: linkParts(b) })));

const published = new Date(a.publishedAt);
const siteUrl = config.public.siteUrl.replace(/\/+$/, '');
const pageUrl = `${siteUrl}/news/${a.slug}`;
const image = tmdbImg(a.coverUrl, 'w1280');

useSeoMeta({
  title: a.title,
  description: a.excerpt,
  ogTitle: a.title,
  ogDescription: a.excerpt,
  ogType: 'article',
  // ใส่ขนาดรูปด้วย — ไม่งั้น Facebook/LINE มักไม่แสดงรูปตอนแชร์ครั้งแรก
  ogImage: image || `${siteUrl}${OG_DEFAULT.path}`,
  ogImageSecureUrl: image || undefined,
  ogImageWidth: image ? 1280 : OG_DEFAULT.width,
  ogImageHeight: image ? 720 : OG_DEFAULT.height,
  ogImageAlt: a.title,
  ogImageType: 'image/jpeg',
  twitterCard: 'summary_large_image',
  twitterImage: image || `${siteUrl}${OG_DEFAULT.path}`,
  articlePublishedTime: a.publishedAt,
  articleModifiedTime: a.updatedAt,
});
useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: a.title,
      description: a.excerpt,
      image: image ? [image] : undefined,
      datePublished: a.publishedAt,
      dateModified: a.updatedAt,
      mainEntityOfPage: pageUrl,
      author: { '@type': 'Organization', name: 'ติดจอ', url: siteUrl },
      publisher: { '@type': 'Organization', name: 'ติดจอ', logo: { '@type': 'ImageObject', url: `${siteUrl}/icon-512.png` } },
    }),
  }],
});
</script>

<template>
  <div class="max-w-3xl mx-auto px-4 py-8">
    <nav class="text-sm text-gray-500 mb-4">
      <NuxtLink to="/news" class="hover:text-brand-600">ข่าว</NuxtLink>
      <span v-if="a.movie"> › <NuxtLink :to="mediaPath(a.movie)" class="hover:text-brand-600">{{ a.movie.title }}</NuxtLink></span>
    </nav>

    <article>
      <h1 class="text-2xl md:text-3xl font-bold leading-snug mb-3">{{ a.title }}</h1>
      <div class="flex flex-wrap items-center gap-2 text-sm text-gray-500 mb-6">
        <time :datetime="a.publishedAt">{{ published.toLocaleDateString('th-TH', { dateStyle: 'long' }) }}</time>
        <span>· กองบรรณาธิการติดจอ</span>
        <span
          v-if="a.isAi"
          class="inline-block text-xs text-gray-500 bg-gray-100 rounded-full px-2 py-0.5"
          title="ข่าวนี้ AI เรียบเรียงจากแหล่งข่าวที่อ้างอิงด้านล่าง ไม่ได้เขียนโดยนักข่าว"
        >✨ AI เรียบเรียงจากแหล่งข่าว</span>
      </div>

      <img
        v-if="a.coverUrl"
        :src="tmdbImg(a.coverUrl, 'w1280')"
        :srcset="tmdbSrcset(a.coverUrl, [780, 1280])"
        sizes="(min-width: 768px) 768px, 100vw"
        width="1280" height="720" fetchpriority="high" :alt="a.movie?.title || ''"
        class="w-full rounded-xl mb-6 aspect-video object-cover bg-gray-100"
      />

      <div class="text-gray-800 leading-relaxed text-[1.05rem]">
        <template v-for="(b, i) in blocks" :key="i">
          <h2 v-if="b.h" class="text-xl font-bold mt-8 mb-3">{{ b.h }}</h2>
          <p v-else class="mb-4 whitespace-pre-line"><template v-for="(x, j) in b.parts" :key="j"><NuxtLink v-if="x.to" :to="x.to" class="text-brand-600 hover:underline">{{ x.t }}</NuxtLink><template v-else>{{ x.t }}</template></template></p>
        </template>
      </div>

      <ShareButtons class="mt-6" :title="a.title" :path="`/news/${a.slug}`" content-type="news" :item-id="a.slug" />

      <NuxtLink v-if="a.movie" :to="mediaPath(a.movie)" class="card p-4 mt-8 flex gap-4 items-center hover:shadow-md transition">
        <img v-if="a.movie.posterUrl" :src="tmdbImg(a.movie.posterUrl, 'w185')" width="64" height="96" loading="lazy" alt="" class="w-16 h-24 object-cover rounded" />
        <NoImage v-else class="w-16 h-24 rounded shrink-0" />
        <div>
          <p class="text-xs text-gray-500">{{ a.movie.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง' }}ในข่าวนี้</p>
          <p class="font-bold">{{ a.movie.title }}</p>
          <p class="text-sm text-brand-600 mt-1">ดูรายละเอียด อ่านรีวิว และเพิ่มใน Watchlist →</p>
        </div>
      </NuxtLink>

      <section v-if="a.sources?.length" class="mt-8 text-sm">
        <h2 class="font-semibold text-gray-700 mb-2">แหล่งอ้างอิง</h2>
        <ul class="space-y-1">
          <li v-for="s in a.sources" :key="s.url">
            <a :href="s.url" target="_blank" rel="noopener nofollow" class="text-gray-500 hover:text-brand-600 break-words">{{ s.name }}</a>
          </li>
        </ul>
      </section>
    </article>

    <ClipRow class="mt-10" :clips="clips?.items || []" />

    <NewsComments :news-id="a.id" />

    <AdSpace from="news" class="!px-0 mt-8" />

    <section v-if="a.related?.length" class="mt-12">
      <h2 class="text-xl font-bold mb-4">ข่าวล่าสุด</h2>
      <div class="grid sm:grid-cols-2 gap-4">
        <NewsCard v-for="n in a.related" :key="n.id" :news="n" compact />
      </div>
    </section>
  </div>
</template>
