<script setup lang="ts">
// เรื่องย่อรายตอน (ซีซั่นล่าสุด) — ข้อมูลจาก Movie.episodes (episodes.service: TMDB ไทยก่อน ไม่มีค่อย AI แปลจากอังกฤษ)
const route = useRoute();
const config = useRuntimeConfig();
const { data: movie, error } = await useFetch<any>(`/api/movies/slug/${route.params.slug}`, { baseURL: config.public.apiBase });
if (error.value && error.value.statusCode !== 404) throw createError({ statusCode: 503, statusMessage: 'โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' });
if (!movie.value || movie.value.mediaType !== 'tv') throw createError({ statusCode: 404, statusMessage: 'ไม่พบซีรีส์' });
const m = movie.value;
const basePath = mediaPath(m);
const path = `${basePath}/episodes`;
if (route.path !== path) await navigateTo(path, { redirectCode: 301 });

const name = m.titleTh || m.title;
const season = m.episodes?.season || 1;
const list: any[] = m.episodes?.list || [];
const today = new Date().toISOString().slice(0, 10);
const withText = list.filter((e) => e.overview);
const aired = list.filter((e) => e.airDate && e.airDate <= today);
const next = list.find((e) => e.airDate && e.airDate > today);
const anyAi = withText.some((e) => e.ai);
const seasonLabel = (m.numberOfSeasons || 1) > 1 ? ` ซีซั่น ${season}` : '';
const range = withText.length ? ` EP.1-${Math.max(...withText.map((e) => e.n))}` : '';

const siteUrl = config.public.siteUrl.replace(/\/+$/, '');
const title = `เรื่องย่อ ${name}${seasonLabel} ทุกตอน${range}`;
const description = withText.length
  ? `เรื่องย่อ${name}${seasonLabel} รายตอน ${withText.length} ตอนที่ออนแล้ว${next ? ` ตอนต่อไป EP.${next.n} ออน ${thaiDate(next.airDate)}` : ''} อ่านก่อนดูหรือย้อนดูตอนที่พลาด`
  : `ตารางออนและเรื่องย่อ${name}${seasonLabel} รายตอน อัปเดตเมื่อมีตอนใหม่`;
const image = tmdbImg(m.backdropUrl || m.posterUrl, 'w1280');

useBreadcrumb([{ name: 'ซีรีส์', path: '/series' }, { name, path: basePath }, { name: 'เรื่องย่อทุกตอน', path }]);
useSeoMeta({ title, description, ogTitle: title, ogDescription: description, ogImage: image, ogType: 'article', twitterCard: 'summary_large_image' });
// เรื่องย่อไม่ถึง 2 ตอน → ยังไม่ให้ Google เก็บ (เนื้อหาน้อย)
useHead({
  link: [{ rel: 'canonical', href: `${siteUrl}${path}` }],
  meta: withText.length < 2 ? [{ name: 'robots', content: 'noindex, follow' }] : [],
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'TVSeason',
      name: `${name}${seasonLabel || ' ซีซั่น 1'}`,
      seasonNumber: season,
      url: `${siteUrl}${path}`,
      partOfSeries: { '@type': 'TVSeries', name, url: `${siteUrl}${basePath}` },
      episode: aired.map((e) => ({
        '@type': 'TVEpisode',
        episodeNumber: e.n,
        ...(e.name ? { name: e.name } : { name: `ตอนที่ ${e.n}` }),
        ...(e.airDate ? { datePublished: e.airDate } : {}),
        ...(e.overview ? { description: e.overview } : {}),
      })),
    }),
  }],
});
</script>

<template>
  <div class="max-w-3xl mx-auto px-4 py-6 md:py-10">
    <NuxtLink :to="basePath" class="text-sm text-brand-600">← {{ name }}</NuxtLink>
    <div class="flex gap-4 mt-3 mb-6">
      <img v-if="m.posterUrl" :src="tmdbImg(m.posterUrl, 'w185')" :alt="name" class="w-20 md:w-24 rounded-lg shadow shrink-0 self-start" width="96" height="144">
      <div class="min-w-0">
        <h1 class="text-2xl md:text-3xl font-bold leading-tight">เรื่องย่อ {{ name }}{{ seasonLabel }} ทุกตอน</h1>
        <p v-if="m.titleTh && m.title !== m.titleTh" class="text-gray-500 mt-0.5">{{ m.title }}</p>
        <p class="text-gray-600 text-sm mt-2">
          ทั้งหมด {{ list.length }} ตอน · ออนแล้ว {{ aired.length }} ตอน
          <template v-if="next"> · <strong class="text-gray-800">EP.{{ next.n }} ออน {{ thaiDate(next.airDate) }}</strong></template>
        </p>
      </div>
    </div>

    <p v-if="!list.length" class="text-gray-500 py-8 text-center">ยังไม่มีข้อมูลรายตอน</p>

    <ol class="space-y-3">
      <li v-for="e in list" :id="`ep-${e.n}`" :key="e.n" class="card p-4 md:p-5 scroll-mt-24" :class="e.airDate > today && 'opacity-70'">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 class="font-bold text-lg">ตอนที่ {{ e.n }}<span v-if="e.name" class="font-semibold text-gray-700"> · {{ e.name }}</span></h2>
          <span class="text-xs text-gray-500">
            <template v-if="e.airDate">{{ e.airDate > today ? 'ออน' : 'ออนเมื่อ' }} {{ thaiDate(e.airDate) }}</template>
            <template v-if="e.runtime"> · {{ e.runtime }} นาที</template>
          </span>
        </div>
        <p v-if="e.overview" class="text-gray-700 leading-relaxed mt-2">{{ e.overview }}</p>
        <p v-else-if="e.airDate && e.airDate <= today" class="text-gray-400 text-sm mt-2">ยังไม่มีเรื่องย่อตอนนี้</p>
        <p v-else class="text-gray-400 text-sm mt-2">ยังไม่ออน</p>
        <p v-if="e.ai" class="text-xs text-gray-500 mt-1.5">✨ แปลโดย AI จากเรื่องย่อตอนภาษาอังกฤษใน TMDB อาจคลาดเคลื่อน</p>
      </li>
    </ol>

    <p class="text-xs text-gray-500 mt-6">
      ข้อมูลรายตอนจาก TMDB อัปเดตทุกวัน{{ anyAi ? ' ตอนที่ยังไม่มีเรื่องย่อไทยแปลโดย AI และจะแทนด้วยเรื่องย่อไทยเมื่อมี' : '' }}
      เรื่องย่อแต่ละตอนอาจเปิดเผยเหตุการณ์ในตอนนั้น
    </p>

    <div class="card p-5 mt-6 flex flex-wrap items-center justify-between gap-3">
      <p class="font-semibold">ดู{{ name }}แล้วเป็นยังไงบ้าง?</p>
      <NuxtLink :to="`${basePath}#rate`" class="btn-primary text-sm">ให้คะแนนเรื่องนี้</NuxtLink>
    </div>
  </div>
</template>
