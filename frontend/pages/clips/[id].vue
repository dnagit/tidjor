<script setup lang="ts">
// หน้าคลิปเดี่ยว — วิดีโอเป็นเนื้อหาหลักของหน้า (Google จัดทำดัชนีวิดีโอได้) + VideoObject + อยู่ใน /video-sitemap.xml
const route = useRoute();
const config = useRuntimeConfig();
const { data: clip, error } = await useFetch<any>(`/api/clips/${route.params.id}`, { baseURL: config.public.apiBase });
if (error.value && error.value.statusCode !== 404) throw createError({ statusCode: 503, statusMessage: 'โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' });
if (!clip.value) throw createError({ statusCode: 404, statusMessage: 'ไม่พบคลิป' });
const c = clip.value;

const siteUrl = config.public.siteUrl.replace(/\/+$/, '');
const path = `/clips/${c.id}`;
const isTiktok = c.platform === 'tiktok';
const embed = isTiktok
  ? `https://www.tiktok.com/player/v1/${c.videoId}?music_info=1&description=1&rel=0`
  : `https://www.youtube-nocookie.com/embed/${c.videoId}?rel=0&playsinline=1`;
const thumb = clipThumb(c, config.public.apiBase);
const movieName = c.movie ? (c.movie.titleTh || c.movie.title) : '';
const description = `${c.title}${movieName ? ` คลิปเกี่ยวกับ${c.movie.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง'} ${movieName}` : ''} โดย ${c.authorName || 'ติดจอ'} ดูได้บน ${isTiktok ? 'TikTok' : 'YouTube'}`;

useBreadcrumb([{ name: 'คลิป', path: '/clips' }, { name: c.title, path }]);
useSeoMeta({
  title: c.title, description, ogTitle: c.title, ogDescription: description, ogType: 'video.other',
  ogImage: thumb || undefined, twitterCard: 'summary_large_image',
});
useHead({
  link: [{ rel: 'canonical', href: `${siteUrl}${path}` }],
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: c.title,
      description,
      thumbnailUrl: thumb ? [thumb] : undefined,
      uploadDate: c.publishedAt,
      embedUrl: embed,
      url: `${siteUrl}${path}`,
      author: { '@type': 'Organization', name: c.authorName || 'ติดจอ' },
      ...(c.movie ? { about: { '@type': c.movie.mediaType === 'tv' ? 'TVSeries' : 'Movie', name: movieName, url: `${siteUrl}${mediaPath(c.movie)}` } } : {}),
    }),
  }],
});
const date = new Date(c.publishedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
</script>

<template>
  <div class="max-w-5xl mx-auto px-4 py-6 md:py-8">
    <NuxtLink to="/clips" class="text-sm text-brand-600">← คลิปทั้งหมด</NuxtLink>
    <div class="mt-3 grid gap-6" :class="isTiktok ? 'md:grid-cols-[360px_1fr]' : ''">
      <div class="rounded-xl overflow-hidden bg-ink mx-auto w-full" :class="isTiktok ? 'aspect-[9/16] max-w-[360px]' : 'aspect-video'">
        <iframe :src="embed" :title="c.title" class="w-full h-full" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" />
      </div>
      <div class="min-w-0">
        <h1 class="text-xl md:text-2xl font-bold leading-snug">{{ c.title }}</h1>
        <p class="text-sm text-gray-500 mt-1">{{ c.authorName || 'ติดจอ' }} · {{ date }} · {{ isTiktok ? 'TikTok' : 'YouTube' }}</p>
        <NuxtLink v-if="c.movie" :to="mediaPath(c.movie)" class="card p-3 mt-4 flex gap-3 items-center hover:border-brand-300">
          <img v-if="c.movie.posterUrl" :src="tmdbImg(c.movie.posterUrl, 'w92')" :alt="movieName" class="w-12 rounded" width="48" height="72">
          <div class="min-w-0">
            <p class="text-xs text-gray-500">คลิปนี้พูดถึง{{ c.movie.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง' }}</p>
            <p class="font-semibold truncate">{{ movieName }}</p>
            <p class="text-xs text-brand-600">ดูเรื่องย่อ รีวิว และให้คะแนน →</p>
          </div>
        </NuxtLink>
        <NuxtLink v-if="c.news" :to="`/news/${c.news.slug}`" class="block text-sm text-brand-600 mt-3">อ่านบทความ: {{ c.news.title }}</NuxtLink>
        <div class="flex flex-wrap gap-2 mt-4">
          <a :href="c.url" target="_blank" rel="noopener" class="btn-outline text-sm">ดูบน {{ isTiktok ? 'TikTok' : 'YouTube' }}</a>
          <a v-if="isTiktok" :href="config.public.tiktokUrl" target="_blank" rel="noopener" class="btn bg-ink text-white hover:bg-black text-sm" @click="track('follow_click', { platform: c.platform, from: 'clip_page' })">ติดตามติดจอ</a>
        </div>
      </div>
    </div>

    <section v-if="c.more?.length" class="mt-10">
      <h2 class="text-lg md:text-xl font-bold mb-4">คลิปอื่น ๆ</h2>
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 md:gap-4">
        <ClipCard v-for="x in c.more" :key="x.id" :clip="x" show-movie />
      </div>
    </section>
  </div>
</template>
