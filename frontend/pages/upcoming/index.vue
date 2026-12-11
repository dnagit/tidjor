<script setup lang="ts">
// หนังเข้าโรง / ซีรีส์ออนใหม่ — จัดกลุ่มตามเดือน (สร้างจากข้อมูล TMDB อัตโนมัติ)
import { CALENDAR_OFFSETS, calendarPath, monthKey, thaiMonth } from '~/utils/calendar';
import { DAYS, WEEK_ORDER, schedulePath } from '~/utils/schedule';
const config = useRuntimeConfig();
const DAY = 24 * 60 * 60 * 1000;
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const now = Date.now();

// ซีรีส์: seasons=1 → นับซีซั่นใหม่ของซีรีส์เก่าด้วย (เช่น Signal ซีซั่น 2) วันที่อยู่ใน airDate
const fetchRange = (type: string, from: number, to: number, order = 'asc') =>
  useFetch<{ items: any[] }>('/api/movies', {
    baseURL: config.public.apiBase,
    query: { type, from: ymd(from), to: ymd(to), sort: 'releaseDate', order, limit: 50, ...(type === 'tv' && { seasons: 1 }) },
  });
const dateOf = (m: any) => m.airDate || m.releaseDate;

const [{ data: upcomingMovies }, { data: nowMovies }, { data: upcomingSeries }, { data: nowSeries }] = await Promise.all([
  fetchRange('movie', now, now + 120 * DAY),
  fetchRange('movie', now - 21 * DAY, now - DAY, 'desc'),
  fetchRange('tv', now, now + 120 * DAY),
  fetchRange('tv', now - 30 * DAY, now - DAY, 'desc'),
]);

const thMonth = (d: string) => new Date(d).toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
// "YYYY-MM" ของวันที่ (เวลาไทย) → ลิงก์ไปหน้ารายเดือน
const keyOf = (d: string) => new Date(new Date(d).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 7);
const calendarMonths = CALENDAR_OFFSETS.filter((o) => o >= 0).map((o) => monthKey(o));
const thDay = (d: string) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });

function byMonth(items: any[] = []) {
  const groups: { month: string; key: string; items: any[] }[] = [];
  for (const m of items) {
    const month = thMonth(dateOf(m));
    const g = groups.at(-1);
    if (g?.month === month) g.items.push(m);
    else groups.push({ month, key: keyOf(dateOf(m)), items: [m] });
  }
  return groups;
}
const movieGroups = computed(() => byMonth(upcomingMovies.value?.items));
const seriesGroups = computed(() => byMonth(upcomingSeries.value?.items));

// แท็บอยู่ใน URL (?tab=tv) — ลิงก์ "ซีรีส์ใกล้ออน" จากหน้าแรกเปิดแท็บซีรีส์ได้ตรง
const route = useRoute();
const router = useRouter();
const tab = computed<'movie' | 'tv'>({
  get: () => (route.query.tab === 'tv' ? 'tv' : 'movie'),
  set: (v) => { router.replace({ query: { ...route.query, tab: v === 'tv' ? 'tv' : undefined } }); },
});
const monthNow = new Date().toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });

useSeoMeta({
  title: `หนังเข้าโรง ซีรีส์ออนใหม่ ${monthNow}`,
  description: `ปฏิทินหนังเข้าโรงและซีรีส์ออนใหม่ ${monthNow} และเดือนถัดไป ดูวันฉาย ดูได้ที่ไหน อ่านรีวิวก่อนดู อัปเดตทุกวัน`,
  ogTitle: `หนังเข้าโรง ซีรีส์ออนใหม่ ${monthNow} - ติดจอ`,
});
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 py-8">
    <h1 class="text-3xl font-bold mb-2">🗓️ หนังเข้าโรง ซีรีส์ออนใหม่</h1>
    <p class="text-gray-600 mb-6">ปฏิทินวันฉาย {{ monthNow }} และเดือนถัดไป อัปเดตทุกวัน · วันฉายอาจต่างกันในแต่ละประเทศ</p>

    <div class="flex gap-2 mb-4">
      <button class="btn-outline text-sm" :class="tab === 'movie' && 'bg-brand-50 border-brand-300'" :aria-pressed="tab === 'movie'" @click="tab = 'movie'">🎬 หนัง</button>
      <button class="btn-outline text-sm" :class="tab === 'tv' && 'bg-brand-50 border-brand-300'" :aria-pressed="tab === 'tv'" @click="tab = 'tv'">📺 ซีรีส์</button>
    </div>

    <!-- หน้ารายเดือน (ลิงก์ทั้งสองแบบอยู่ใน HTML ให้ Google เจอ) -->
    <div class="text-sm mb-8 space-y-1">
      <p class="flex flex-wrap gap-x-4 gap-y-1">
        <span class="text-gray-500">📺 ซีรีส์รายเดือน:</span>
        <NuxtLink v-for="k in calendarMonths" :key="`s${k}`" :to="calendarPath('series', k)" class="text-brand-600 hover:underline">ซีรีส์ใหม่ {{ thaiMonth(k) }}</NuxtLink>
      </p>
      <p class="flex flex-wrap gap-x-4 gap-y-1">
        <span class="text-gray-500">📅 ตารางซีรีส์รายวัน:</span>
        <NuxtLink to="/schedule" class="text-brand-600 hover:underline">ซีรีส์ออนวันนี้</NuxtLink>
        <NuxtLink v-for="d in WEEK_ORDER" :key="`d${d}`" :to="schedulePath(d)" class="text-brand-600 hover:underline">ซีรีส์{{ DAYS[d].th }}</NuxtLink>
      </p>
      <p class="flex flex-wrap gap-x-4 gap-y-1">
        <span class="text-gray-500">🎬 หนังรายเดือน:</span>
        <NuxtLink v-for="k in calendarMonths" :key="`m${k}`" :to="calendarPath('movies', k)" class="text-brand-600 hover:underline">หนังเข้าโรง {{ thaiMonth(k) }}</NuxtLink>
      </p>
    </div>

    <!-- หนัง: ทั้งสองส่วนอยู่ใน HTML เสมอ (ซ่อนด้วย v-show) ให้ Google อ่านได้ครบ -->
    <div v-show="tab === 'movie'">
      <section v-for="g in movieGroups" :key="g.month" class="mb-10">
        <h2 class="text-2xl font-bold mb-6 flex flex-wrap items-baseline gap-x-3">
          หนังเข้าฉาย{{ g.month }}
          <NuxtLink :to="calendarPath('movies', g.key)" class="text-sm font-normal text-brand-600 hover:underline">ดูทั้งเดือน ›</NuxtLink>
        </h2>
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-10 md:gap-y-12">
          <div v-for="m in g.items" :key="m.id">
            <p class="inline-flex items-center text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 rounded-full px-2.5 py-0.5 mb-2">{{ thDay(m.releaseDate) }}</p>
            <MovieCard :movie="m" />
          </div>
        </div>
      </section>
      <p v-if="!movieGroups.length" class="text-gray-500 mb-10">ยังไม่มีข้อมูลหนังที่กำลังจะเข้าฉาย</p>

      <section v-if="nowMovies?.items?.length" class="mb-10">
        <h2 class="text-2xl font-bold mb-6">เพิ่งเข้าฉาย</h2>
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-10 md:gap-y-12">
          <div v-for="m in nowMovies.items" :key="m.id">
            <p class="inline-flex items-center text-xs text-gray-600 bg-gray-100 rounded-full px-2.5 py-0.5 mb-2">{{ thDay(m.releaseDate) }}</p>
            <MovieCard :movie="m" />
          </div>
        </div>
      </section>
    </div>

    <div v-show="tab === 'tv'">
      <section v-for="g in seriesGroups" :key="g.month" class="mb-10">
        <h2 class="text-2xl font-bold mb-6 flex flex-wrap items-baseline gap-x-3">
          ซีรีส์ใกล้ออน{{ g.month }}
          <NuxtLink :to="calendarPath('series', g.key)" class="text-sm font-normal text-brand-600 hover:underline">ดูทั้งเดือน ›</NuxtLink>
        </h2>
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-10 md:gap-y-12">
          <div v-for="m in g.items" :key="m.id">
            <p class="inline-flex items-center text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 rounded-full px-2.5 py-0.5 mb-2">{{ thDay(dateOf(m)) }}<template v-if="m.airSeason > 1"> · ซีซั่น {{ m.airSeason }}</template></p>
            <MovieCard :movie="m" />
          </div>
        </div>
      </section>
      <p v-if="!seriesGroups.length" class="text-gray-500 mb-10">ยังไม่มีข้อมูลซีรีส์ที่กำลังจะออน</p>

      <section v-if="nowSeries?.items?.length" class="mb-10">
        <h2 class="text-2xl font-bold mb-6">เพิ่งออน</h2>
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-10 md:gap-y-12">
          <div v-for="m in nowSeries.items" :key="m.id">
            <p class="inline-flex items-center text-xs text-gray-600 bg-gray-100 rounded-full px-2.5 py-0.5 mb-2">{{ thDay(dateOf(m)) }}<template v-if="m.airSeason > 1"> · ซีซั่น {{ m.airSeason }}</template></p>
            <MovieCard :movie="m" />
          </div>
        </div>
      </section>
    </div>

    <p class="text-sm text-gray-500 mt-4">
      อยากรู้ข่าวล่าสุดของเรื่องที่รอ? อ่าน <NuxtLink to="/news" class="text-brand-600 hover:underline">ข่าวหนังและซีรีส์</NuxtLink>
    </p>
  </div>
</template>
