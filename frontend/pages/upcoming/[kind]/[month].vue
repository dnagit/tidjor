<script setup lang="ts">
// ปฏิทินรายเดือน: /upcoming/series/2026-12 "ซีรีส์ใหม่ ธันวาคม 2569" และ /upcoming/movies/2026-12 "หนังเข้าโรง ธันวาคม 2569"
// แบ่งตามภาษา (เกาหลี/จีน/ญี่ปุ่น/ไทย/ฝรั่ง) ตรงกับคำที่คนไทยค้น — ข้อมูลอัปเดตอัตโนมัติจาก TMDB
import { LANG_NAMES } from '~/utils/landing';
import { CALENDAR_OFFSETS, calendarPath, isValidMonth, monthKey, shiftMonth, thaiMonth, type CalendarKind } from '~/utils/calendar';

const route = useRoute();
const config = useRuntimeConfig();
const kind = route.params.kind as CalendarKind;
const month = String(route.params.month);
if ((kind !== 'series' && kind !== 'movies') || !isValidMonth(month)) {
  throw createError({ statusCode: 404, statusMessage: 'ไม่พบหน้านี้' });
}
const isTv = kind === 'series';
const noun = isTv ? 'ซีรีส์' : 'หนัง';

const { data, error } = await useFetch<{ items: any[] }>('/api/movies/calendar', {
  baseURL: config.public.apiBase,
  query: { type: isTv ? 'tv' : 'movie', month },
});
if (error.value) throw createError({ statusCode: 503, statusMessage: 'โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' });
const items = computed(() => data.value?.items || []);

const monthTh = thaiMonth(month);
const yearAd = month.slice(0, 4);
const current = monthKey(0);
const isPast = month < current;
const isFuture = month > current;

// กลุ่มตามภาษาต้นฉบับ — ลำดับตามความนิยมในไทย
const LANG_ORDER = ['ko', 'zh', 'ja', 'th', 'en'];
const groups = computed(() => {
  const by: Record<string, any[]> = {};
  for (const m of items.value) {
    const k = LANG_ORDER.includes(m.originalLanguage) ? m.originalLanguage : 'other';
    (by[k] ||= []).push(m);
  }
  return [...LANG_ORDER, 'other']
    .filter((k) => by[k]?.length)
    .map((k) => ({
      key: k,
      title: k === 'other' ? `${noun}ประเทศอื่น` : `${noun}${LANG_NAMES[k]}`,
      items: by[k],
    }));
});

// เรื่องเด่นของเดือน (ใช้ในคำโปรย/description) — ให้น้ำหนักเรื่องที่คนไทยสนใจ:
// มีชื่อไทย / เป็นเรื่องเอเชีย / มีรีวิวในเว็บ ก่อนความดังใน TMDB (ไม่งั้นรายการฝรั่งที่คนไทยไม่รู้จักขึ้นนำ)
const THAI = /[\u0E00-\u0E7F]/;
const ASIAN = ['ko', 'zh', 'ja', 'th'];
const interest = (m: any) => Math.log10(1 + (m.popularity || 0))
  + (THAI.test(m.titleTh || m.title || '') ? 2 : 0)
  + (ASIAN.includes(m.originalLanguage) ? 1.5 : 0)
  + Math.min(m.reviewCount || 0, 3);
const highlights = computed(() =>
  [...items.value].sort((a, b) => interest(b) - interest(a)).slice(0, 5).map((m) => m.titleTh || m.title));

const verb = isTv ? (isPast ? 'ออนแล้ว' : 'ออนใหม่') : (isPast ? 'เข้าฉายแล้ว' : 'เข้าฉาย');
const intro = computed(() => {
  if (!items.value.length) return `ยังไม่มีข้อมูล${noun}ที่${verb}ในเดือน${monthTh}`;
  const parts = groups.value.map((g) => `${g.title.replace(noun, '')} ${g.items.length} เรื่อง`).join(', ');
  const seasons = isTv ? items.value.filter((m) => m.airSeason > 1).length : 0;
  return `${noun}ที่${verb}เดือน${monthTh} (${yearAd}) มีทั้งหมด ${items.value.length} เรื่อง แบ่งเป็น ${parts}`
    + (seasons ? ` รวมซีซั่นใหม่ของเรื่องเดิม ${seasons} เรื่อง` : '')
    + (highlights.value.length ? ` เรื่องเด่น เช่น ${highlights.value.slice(0, 3).join(', ')}` : '');
});

const thDay = (d: string) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
const otherKind: CalendarKind = isTv ? 'movies' : 'series';
const prev = shiftMonth(month, -1);
const next = shiftMonth(month, 1);
const navMonths = CALENDAR_OFFSETS.map((o) => monthKey(o));

const title = isTv
  ? `ซีรีส์ใหม่ ${monthTh} (${yearAd}) เกาหลี จีน ญี่ปุ่น ไทย ออนวันไหน ดูที่ไหน`
  : `หนังเข้าโรง ${monthTh} (${yearAd}) หนังใหม่เดือนนี้ วันฉาย รีวิว`;
const description = computed(() => (items.value.length
  ? `รวม${noun}${verb} ${monthTh} ${items.value.length} เรื่อง${highlights.value.length ? ` เช่น ${highlights.value.slice(0, 4).join(', ')}` : ''} ดูวัน${isTv ? 'ออน' : 'ฉาย'}${isTv ? ' แพลตฟอร์มที่ดูได้' : ''} และรีวิวจากคนไทย`
  : `ปฏิทิน${noun}${verb} ${monthTh} อัปเดตทุกวันจากติดจอ`));

useSeoMeta({
  title,
  description,
  ogTitle: `${title} - ติดจอ`,
  ogDescription: description,
  // เดือนที่ไม่มีข้อมูลเลย → ไม่ให้ Google เก็บ (หน้าบาง)
  robots: () => (items.value.length ? 'index, follow' : 'noindex, follow'),
});
useBreadcrumb([
  { name: 'เข้าฉายเร็ว ๆ นี้', path: '/upcoming' },
  { name: `${noun} ${monthTh}`, path: calendarPath(kind, month) },
]);
useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: computed(() => JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `${noun}${verb} ${monthTh}`,
      numberOfItems: items.value.length,
      itemListElement: items.value.slice(0, 50).map((m, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${config.public.siteUrl}${mediaPath(m)}`,
        name: m.titleTh || m.title,
      })),
    })),
  }],
});
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 py-8">
    <nav class="text-sm text-gray-500 mb-3">
      <NuxtLink to="/upcoming" class="hover:underline">เข้าฉายเร็ว ๆ นี้</NuxtLink> › {{ noun }} {{ monthTh }}
    </nav>
    <h1 class="text-3xl font-bold mb-3">{{ isTv ? `ซีรีส์ใหม่ ${monthTh}` : `หนังเข้าโรง ${monthTh}` }}</h1>
    <p class="text-gray-700 mb-2 max-w-3xl leading-relaxed">{{ intro }}</p>
    <p class="text-sm text-gray-500 mb-6">
      วัน{{ isTv ? 'ออน' : 'ฉาย' }}เป็นวันแรกที่ออกอากาศ/ฉายในประเทศต้นทาง ในไทยอาจต่างกัน · {{ isFuture ? 'อาจเลื่อนได้ ' : '' }}อัปเดตอัตโนมัติทุกวัน
    </p>

    <!-- เลือกเดือน / ประเภท -->
    <div class="flex flex-wrap gap-2 mb-8">
      <NuxtLink
        v-for="k in navMonths"
        :key="k"
        :to="calendarPath(kind, k)"
        class="btn-outline text-sm"
        :class="k === month && 'bg-brand-50 border-brand-300'"
        :aria-current="k === month ? 'page' : undefined"
      >{{ thaiMonth(k).replace(/ \d+$/, '') }}</NuxtLink>
      <NuxtLink :to="calendarPath(otherKind, month)" class="btn-outline text-sm">
        {{ isTv ? '🎬 หนัง' : '📺 ซีรีส์' }}{{ monthTh }}
      </NuxtLink>
    </div>

    <!-- สารบัญตามภาษา -->
    <p v-if="groups.length > 1" class="text-sm mb-8 flex flex-wrap gap-x-4 gap-y-1">
      <a v-for="g in groups" :key="g.key" :href="`#${g.key}`" class="text-brand-600 hover:underline">{{ g.title }} ({{ g.items.length }})</a>
    </p>

    <section v-for="g in groups" :id="g.key" :key="g.key" class="mb-10 scroll-mt-20">
      <h2 class="text-2xl font-bold mb-6">{{ g.title }} {{ monthTh }}</h2>
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-10 md:gap-y-12">
        <div v-for="m in g.items" :key="m.id">
          <p class="inline-flex items-center text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 rounded-full px-2.5 py-0.5 mb-2">
            {{ thDay(m.airDate) }}<template v-if="m.airSeason > 1"> · ซีซั่น {{ m.airSeason }}</template>
          </p>
          <MovieCard :movie="m" />
          <p v-if="m.providers?.length" class="text-xs text-gray-500 mt-1 line-clamp-1">ดูได้ที่ {{ m.providers.join(', ') }}</p>
        </div>
      </div>
    </section>
    <p v-if="!items.length" class="text-gray-500 mb-10">ยังไม่มีข้อมูล{{ noun }}ในเดือนนี้</p>

    <div class="flex justify-between text-sm border-t pt-4 mt-4">
      <span v-if="!isValidMonth(prev)" />
      <NuxtLink v-if="isValidMonth(prev)" :to="calendarPath(kind, prev)" class="text-brand-600 hover:underline">‹ {{ noun }} {{ thaiMonth(prev) }}</NuxtLink>
      <NuxtLink v-if="isValidMonth(next)" :to="calendarPath(kind, next)" class="text-brand-600 hover:underline">{{ noun }} {{ thaiMonth(next) }} ›</NuxtLink>
    </div>
  </div>
</template>
