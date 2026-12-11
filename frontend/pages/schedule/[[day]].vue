<script setup lang="ts">
// ตารางซีรีส์ออนรายวัน
//   /schedule          "ซีรีส์ออนวันนี้" (วันตามเวลาไทย)
//   /schedule/saturday "ซีรีส์วันเสาร์ มีเรื่องอะไรบ้าง" — ตรงกับคำที่คนไทยค้น ("วันเสาร์มีซีรีส์อะไรบ้าง")
// ข้อมูลวันออนมาจากรายการตอนใน TMDB (อัปเดตทุกเช้า) แบ่งตามภาษา
import { LANG_NAMES } from '~/utils/landing';
import { calendarPath, monthKey, thaiMonth } from '~/utils/calendar';
import { DAYS, WEEK_ORDER, dayIndex, schedulePath, todayIndex } from '~/utils/schedule';

const route = useRoute();
const config = useRuntimeConfig();
const daySlug = route.params.day ? String(route.params.day) : '';
const fixedDay = daySlug ? dayIndex(daySlug) : -1;
if (daySlug && fixedDay < 0) throw createError({ statusCode: 404, statusMessage: 'ไม่พบหน้านี้' });

const isToday = !daySlug;
const today = todayIndex();
const day = isToday ? today : fixedDay;
const dayTh = DAYS[day].th;

const { data, error } = await useFetch<{ items: any[] }>('/api/movies/schedule', { baseURL: config.public.apiBase });
if (error.value) throw createError({ statusCode: 503, statusMessage: 'โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' });

const all = computed(() => data.value?.items || []);
const items = computed(() => all.value.filter((m) => (m.airDays || []).includes(day)));
const countByDay = computed(() => {
  const c: Record<number, number> = {};
  for (const m of all.value) for (const d of m.airDays || []) c[d] = (c[d] || 0) + 1;
  return c;
});

// แบ่งตามภาษา — ลำดับตามความนิยมในไทย
const LANG_ORDER = ['ko', 'zh', 'th', 'ja', 'en'];
const groups = computed(() => {
  const by: Record<string, any[]> = {};
  for (const m of items.value) {
    const k = LANG_ORDER.includes(m.originalLanguage) ? m.originalLanguage : 'other';
    (by[k] ||= []).push(m);
  }
  return [...LANG_ORDER, 'other'].filter((k) => by[k]?.length).map((k) => ({
    key: k,
    title: k === 'other' ? 'ซีรีส์ประเทศอื่น' : `ซีรีส์${LANG_NAMES[k]}`,
    items: by[k],
  }));
});

const THAI = /[฀-๿]/;
const name = (m: any) => m.titleTh || m.title;
const highlights = computed(() => [...items.value]
  .sort((a, b) => (THAI.test(name(b)) ? 1 : 0) - (THAI.test(name(a)) ? 1 : 0) || (b.popularity || 0) - (a.popularity || 0))
  .slice(0, 4).map(name));

const thDate = (d: string) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const daysText = (m: any) => {
  const ds: number[] = m.airDays || [];
  if (ds.length >= 7) return 'ออนทุกวัน';
  if (ds.length >= 5 && [1, 2, 3, 4, 5].every((d) => ds.includes(d))) return 'ออนจันทร์–ศุกร์';
  return `ออนทุก${WEEK_ORDER.filter((d) => ds.includes(d)).map((d) => DAYS[d].th.replace('วัน', '')).join('-')}`;
};

const monthName = thaiMonth(monthKey(0));
const h1 = isToday ? `ซีรีส์ออนวันนี้ (${dayTh})` : `ซีรีส์${dayTh} มีเรื่องอะไรบ้าง`;
const title = isToday
  ? 'ซีรีส์ออนวันนี้ ตารางซีรีส์เกาหลี จีน ไทย ญี่ปุ่น อัปเดตทุกวัน ดูที่ไหน'
  : `ซีรีส์${dayTh} มีเรื่องอะไรบ้าง ${monthName} ตารางซีรีส์เกาหลี จีน ไทย ออน${dayTh}`;
const description = computed(() => (items.value.length
  ? `${isToday ? 'ซีรีส์ที่ออนตอนใหม่วันนี้' : `ซีรีส์ที่ออนตอนใหม่ทุก${dayTh}`} ${items.value.length} เรื่อง เช่น ${highlights.value.join(', ')} พร้อมตอนถัดไปและแพลตฟอร์มที่ดูได้ในไทย อัปเดตทุกวัน`
  : `ตารางซีรีส์ออน${dayTh} อัปเดตทุกวันจากติดจอ`));

useSeoMeta({
  title,
  description,
  ogTitle: `${title} - ติดจอ`,
  ogDescription: description,
  robots: () => (items.value.length >= 3 ? 'index, follow' : 'noindex, follow'),
});
useBreadcrumb([
  { name: 'ตารางซีรีส์', path: '/schedule' },
  ...(isToday ? [] : [{ name: `ซีรีส์${dayTh}`, path: schedulePath(day) }]),
]);
useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: computed(() => JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: h1,
      numberOfItems: items.value.length,
      itemListElement: items.value.slice(0, 50).map((m, i) => ({
        '@type': 'ListItem', position: i + 1, url: `${config.public.siteUrl}${mediaPath(m)}`, name: name(m),
      })),
    })),
  }],
});
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 py-8">
    <nav class="text-sm text-gray-500 mb-3">
      <NuxtLink to="/upcoming" class="hover:underline">เข้าฉายเร็ว ๆ นี้</NuxtLink> ›
      <template v-if="!isToday"><NuxtLink to="/schedule" class="hover:underline">ตารางซีรีส์</NuxtLink> › </template>{{ isToday ? 'ซีรีส์ออนวันนี้' : `ซีรีส์${dayTh}` }}
    </nav>
    <h1 class="text-3xl font-bold mb-3">{{ h1 }}</h1>
    <p class="text-gray-700 mb-2 max-w-3xl leading-relaxed">
      <template v-if="items.length">
        {{ isToday ? 'วันนี้' : `ทุก${dayTh}` }}มีซีรีส์ออนตอนใหม่ {{ items.length }} เรื่อง
        <template v-if="groups.length > 1">({{ groups.map((g) => `${g.title.replace('ซีรีส์', '')} ${g.items.length}`).join(', ') }})</template>
        เช่น {{ highlights.join(', ') }}
      </template>
      <template v-else>ยังไม่มีซีรีส์ที่ออน{{ dayTh }}ในตอนนี้</template>
    </p>
    <p class="text-sm text-gray-500 mb-6">
      วันออนตามวันที่ออกอากาศในประเทศต้นทาง (เกาหลี/ญี่ปุ่นเร็วกว่าไทย 2 ชม.) · แพลตฟอร์มในไทยอาจลงช้ากว่าเล็กน้อย · อัปเดตอัตโนมัติทุกเช้า
    </p>

    <!-- เลือกวัน -->
    <div class="flex flex-wrap gap-2 mb-8">
      <NuxtLink
        v-for="d in WEEK_ORDER"
        :key="d"
        :to="schedulePath(d)"
        class="btn-outline text-sm"
        :class="d === day && 'bg-brand-50 border-brand-300'"
        :aria-current="d === day ? 'page' : undefined"
      >{{ DAYS[d].th }}<span v-if="d === today" class="ml-1 text-brand-600">(วันนี้)</span> <span class="text-gray-400">{{ countByDay[d] || 0 }}</span></NuxtLink>
    </div>

    <p v-if="groups.length > 1" class="text-sm mb-8 flex flex-wrap gap-x-4 gap-y-1">
      <a v-for="g in groups" :key="g.key" :href="`#${g.key}`" class="text-brand-600 hover:underline">{{ g.title }} ({{ g.items.length }})</a>
    </p>

    <section v-for="g in groups" :id="g.key" :key="g.key" class="mb-10 scroll-mt-20">
      <h2 class="text-2xl font-bold mb-6">{{ g.title }}ที่ออน{{ isToday ? 'วันนี้' : dayTh }}</h2>
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-10 md:gap-y-12">
        <div v-for="m in g.items" :key="m.id">
          <p class="inline-flex items-center text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 rounded-full px-2.5 py-0.5 mb-2">
            {{ daysText(m) }}
          </p>
          <MovieCard :movie="m" />
          <p v-if="m.nextEpisodeAt" class="text-xs text-gray-600 mt-1">
            ตอนถัดไป<template v-if="m.nextEpisodeNo"> EP{{ m.nextEpisodeNo }}</template> · {{ thDate(m.nextEpisodeAt) }}
          </p>
          <p v-if="m.providers?.length" class="text-xs text-gray-500 mt-0.5 line-clamp-1">ดูได้ที่ {{ m.providers.join(', ') }}</p>
        </div>
      </div>
    </section>

    <div class="border-t pt-4 mt-4 text-sm flex flex-wrap gap-x-6 gap-y-2">
      <NuxtLink :to="calendarPath('series', monthKey(0))" class="text-brand-600 hover:underline">ซีรีส์ใหม่ {{ monthName }} ›</NuxtLink>
      <NuxtLink :to="calendarPath('series', monthKey(0), 'ko')" class="text-brand-600 hover:underline">ซีรีส์เกาหลีใหม่ {{ monthName }} ›</NuxtLink>
      <NuxtLink :to="calendarPath('series', monthKey(0), 'zh')" class="text-brand-600 hover:underline">ซีรีส์จีนใหม่ {{ monthName }} ›</NuxtLink>
      <NuxtLink to="/upcoming" class="text-brand-600 hover:underline">เข้าฉายเร็ว ๆ นี้ ›</NuxtLink>
    </div>
  </div>
</template>
