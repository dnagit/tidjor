<script setup lang="ts">
const route = useRoute();
const router = useRouter();
const config = useRuntimeConfig();

// หน้านี้ใช้ทั้ง /movies และ /series (pages/series/index.vue) — ใต้ /series ล็อกเป็นซีรีส์
const isSeries = route.path.startsWith('/series');

// URL เดิม /movies?type=tv → 301 ไป /series (คงตัวกรองอื่นไว้)
if (!isSeries && route.query.type === 'tv') {
  await navigateTo({ path: '/series', query: { ...route.query, type: undefined } }, { redirectCode: 301 });
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const q = ref(str(route.query.q));
const qInput = ref(q.value); // ช่องพิมพ์ — ค้นจริงเมื่อหยุดพิมพ์ 350ms
const genre = ref(str(route.query.genre));
const lang = ref(str(route.query.lang));
const year = ref(str(route.query.year));
const sort = ref(str(route.query.sort)); // '' = ค่าเริ่มต้น (มีคำค้น → ใกล้เคียงที่สุด, ไม่มี → ยอดนิยม)
const type = ref(isSeries ? 'tv' : str(route.query.type)); // movie | tv | '' (ทั้งหมด)
const page = ref(Number(route.query.page) || 1);

const applySearch = useDebounceFn((v: string) => { q.value = v.trim(); }, 350);
watch(qInput, (v) => applySearch(v));

const query = computed(() => ({
  q: q.value || undefined,
  genre: genre.value || undefined,
  lang: lang.value || undefined,
  year: year.value || undefined,
  type: type.value || undefined,
  sort: sort.value || undefined,
  page: page.value,
  limit: 24,
}));

const { data, pending } = await useFetch<{ items: any[]; total: number; totalPages: number }>('/api/movies', {
  baseURL: config.public.apiBase,
  query,
  watch: [query],
});

const { data: genres } = await useFetch<{ items: any[] }>('/api/genres', { baseURL: config.public.apiBase });
// เฉพาะหมวดที่มีเรื่องของประเภทที่เลือก (TMDB ใช้หมวดของหนังกับซีรีส์คนละชุด) — หมวดที่มีเยอะขึ้นก่อน
const countFor = (g: any, t: string) => (t === 'tv' ? g.tvCount : t === 'movie' ? g.filmCount : g.filmCount + g.tvCount) || 0;
const genreList = computed(() => (genres.value?.items || [])
  .filter((g) => !HIDDEN_GENRES.includes(g.slug) && countFor(g, type.value) > 0)
  .sort((a, b) => countFor(b, type.value) - countFor(a, type.value)));

const LANGS = [
  { v: '', label: 'ทุกภาษา' },
  { v: 'th', label: '🇹🇭 ไทย' },
  { v: 'ko', label: '🇰🇷 เกาหลี' },
  { v: 'ja', label: '🇯🇵 ญี่ปุ่น' },
  { v: 'zh', label: '🇨🇳 จีน' },
  { v: 'en', label: '🇺🇸 อังกฤษ' },
  { v: 'hi', label: '🇮🇳 อินเดีย' },
];
const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: thisYear + 2 - 1980 }, (_, i) => String(thisYear + 1 - i));

// ===== ตัวกรอง ↔ URL (สองทาง) =====
// เปลี่ยนตัวกรอง → กลับไปหน้า 1 และเขียนลง URL · กดลิงก์/ย้อนกลับ → อ่านจาก URL กลับมา
const KEYS = ['q', 'genre', 'lang', 'year', 'type', 'sort', 'page'] as const;
const toUrlQuery = (v: any) => ({
  q: v.q, genre: v.genre, lang: v.lang, year: v.year, sort: v.sort,
  type: isSeries ? undefined : v.type,
  page: v.page > 1 ? String(v.page) : undefined,
});
const keyOf = (o: any) => KEYS.map((k) => (k === 'page' && String(o[k]) === '1' ? '' : str(o[k]))).join('|');

let fromUrl = false; // กำลังอ่านค่าจาก URL — อย่ารีเซ็ตเลขหน้า
watch([q, genre, lang, year, sort], () => { if (!fromUrl) page.value = 1; });
watch(query, (v, old) => {
  const next = toUrlQuery(v);
  if (keyOf(next) === keyOf(route.query)) return;
  // เปลี่ยนหน้า = เพิ่มประวัติ (กดย้อนกลับได้) · เปลี่ยนตัวกรอง = แทนที่
  const onlyPage = v.page !== old.page && keyOf({ ...next, page: '' }) === keyOf({ ...toUrlQuery(old), page: '' });
  router[onlyPage ? 'push' : 'replace']({ query: next });
});
watch(() => route.query, (rq) => {
  if (route.path !== (isSeries ? '/series' : '/movies')) return;
  if (keyOf(rq) === keyOf(toUrlQuery(query.value))) return; // เราเพิ่งเขียนเอง
  fromUrl = true;
  q.value = str(rq.q); qInput.value = q.value;
  genre.value = str(rq.genre); lang.value = str(rq.lang); year.value = str(rq.year); sort.value = str(rq.sort);
  if (!isSeries) type.value = str(rq.type);
  page.value = Number(rq.page) || 1;
  nextTick(() => { fromUrl = false; });
});
watch(page, () => { if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' }); });

// เปลี่ยนประเภท: ซีรีส์อยู่ที่ /series, หนัง/ทั้งหมดอยู่ที่ /movies (หมวดที่ไม่มีในประเภทใหม่ → เอาออก)
function setType(t: string) {
  const g = (genres.value?.items || []).find((x) => x.slug === genre.value);
  const keep = g && countFor(g, t) > 0 ? genre.value : '';
  const filters = { ...toUrlQuery(query.value), genre: keep || undefined, type: undefined, page: undefined };
  if (t === 'tv' && !isSeries) return navigateTo({ path: '/series', query: filters });
  if (t !== 'tv' && isSeries) return navigateTo({ path: '/movies', query: { ...filters, type: t || undefined } });
  genre.value = keep;
  type.value = t;
  page.value = 1;
}

// ===== ลิงก์จริงให้ Google ตามได้ =====
// href = หน้ารวมแบบสะอาด (หมวดเดียว/ภาษาเดียว) ไม่สร้าง URL ผสมนับไม่ถ้วน · คลิกปกติ = ใช้ร่วมกับตัวกรองเดิม
function onLink(e: MouseEvent, fn: () => void) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; // เปิดแท็บใหม่ตาม href
  e.preventDefault();
  fn();
}
const plain = computed(() => !q.value && !year.value && !sort.value);
const pageHref = (n: number) => (plain.value
  ? landingPath({ type: type.value, genre: genre.value, lang: lang.value, page: n })
  : router.resolve({ path: route.path, query: toUrlQuery({ ...query.value, page: n }) }).href);
const pageNumbers = computed(() => {
  const last = data.value?.totalPages || 1;
  const set = new Set([1, last]);
  for (let n = page.value - 2; n <= page.value + 2; n++) if (n >= 1 && n <= last) set.add(n);
  return [...set].sort((a, b) => a - b);
});

// มือถือ: เลื่อนแถวหมวดให้เห็นปุ่มที่เลือกอยู่
const genreRow = ref<HTMLElement | null>(null);
function revealGenre() {
  const row = genreRow.value;
  const on = row?.querySelector<HTMLElement>('.chip-filter-on');
  if (row && on) row.scrollTo({ left: on.offsetLeft - row.offsetLeft - row.clientWidth / 2 + on.clientWidth / 2 });
}
onMounted(revealGenre);
watch(genre, () => nextTick(revealGenre));

const activeCount = computed(() => [q.value, genre.value, lang.value, year.value].filter(Boolean).length);
function clearAll() {
  qInput.value = ''; q.value = ''; genre.value = ''; lang.value = ''; year.value = ''; sort.value = '';
}

// พิมพ์ค้นหาในหน้านี้ → นับเมื่อหยุดพิมพ์ 1.5 วินาที (ไม่นับทุกตัวอักษร)
const trackSearch = useDebounceFn((term: string) => {
  if (term.trim()) track('search', { search_term: term.trim(), search_from: isSeries ? 'series_page' : 'movies_page' });
}, 1500);
watch(q, (v) => trackSearch(v));

const genreName = computed(() => (genres.value?.items || []).find((g) => g.slug === genre.value)?.nameTh || '');
const isLanding = computed(() => !!(genreName.value || LANG_NAMES[lang.value]));
const name = computed(() => landingName({ type: type.value, genreName: genreName.value, lang: lang.value }));
const heading = computed(() => (isLanding.value ? name.value : `${name.value}ทั้งหมด`));
const pageSuffix = computed(() => (page.value > 1 ? ` หน้า ${page.value}` : ''));
const examples = computed(() => (data.value?.items || []).slice(0, 3).map((m) => m.titleTh || m.title).join(', '));
const intro = computed(() => (data.value?.total
  ? `รวม${name.value} ${data.value.total.toLocaleString('th-TH')} เรื่อง${examples.value ? ` เช่น ${examples.value}` : ''} อ่านรีวิว ดูคะแนน และเช็กว่าดูได้ที่ไหนในไทย`
  : ''));

useSeoMeta({
  title: () => (q.value ? `ค้นหา: ${q.value}` : `${heading.value} รีวิว คะแนน ดูได้ที่ไหน${pageSuffix.value}`),
  description: () => intro.value || 'สำรวจหนังและซีรีส์ อ่านรีวิวและคะแนนจากคนไทย',
  // ผลค้นหาในเว็บ / หน้าที่ไม่มีเรื่องเลย → ไม่ให้ Google เก็บ
  robots: () => (q.value || !data.value?.items?.length ? 'noindex, follow' : 'index, follow'),
  ogTitle: () => (q.value ? `ค้นหา: ${q.value} - ติดจอ` : `${heading.value} - ติดจอ`),
  ogDescription: () => intro.value || 'สำรวจหนังและซีรีส์จากทั่วโลก',
  ogImage: '/logo.jpg',
  twitterCard: 'summary_large_image',
});
useBreadcrumb([
  { name: isSeries ? 'ซีรีส์' : 'หนัง', path: isSeries ? '/series' : '/movies?type=movie' },
  ...(isLanding.value ? [{ name: name.value, path: landingPath({ type: type.value, genre: genre.value, lang: lang.value }) }] : []),
]);
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 py-6 md:py-8">
    <h1 class="text-2xl md:text-3xl font-bold" :class="isLanding ? 'mb-1' : 'mb-4'">{{ heading }}</h1>
    <p v-if="isLanding && !q && intro" class="text-gray-600 text-sm md:text-base mb-4">{{ intro }}</p>

    <!-- ===== ตัวกรอง ===== -->
    <div class="card p-3 md:p-4 mb-5 space-y-3">
      <!-- ค้นหา -->
      <div class="relative">
        <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">🔍</span>
        <input
          v-model="qInput" type="search" class="input w-full pl-9 pr-9 py-2.5 text-base"
          :placeholder="`ค้นหา${isSeries ? 'ซีรีส์' : 'หนัง ซีรีส์'} พิมพ์ไทยหรืออังกฤษก็ได้ พิมพ์ผิดก็เจอ`"
          autocomplete="off" aria-label="ค้นหา"
        />
        <button v-if="qInput" type="button" class="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full text-gray-400 hover:bg-gray-100" aria-label="ล้างคำค้น" @click="qInput = ''; q = ''">✕</button>
      </div>

      <!-- ประเภท + เรียง + ปี -->
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex rounded-lg bg-gray-100 p-1" aria-label="ประเภท">
          <a
            v-for="t in [{ v: '', label: 'ทั้งหมด' }, { v: 'movie', label: '🎬 หนัง' }, { v: 'tv', label: '📺 ซีรีส์' }]" :key="t.v"
            :href="landingPath({ type: t.v })" :aria-current="type === t.v ? 'true' : undefined"
            class="px-3 py-1.5 rounded-md text-sm font-medium transition"
            :class="type === t.v ? 'bg-white shadow text-brand-700' : 'text-gray-600 hover:text-gray-900'"
            @click="onLink($event, () => setType(t.v))"
          >{{ t.label }}</a>
        </div>
        <div class="flex gap-2 ml-auto w-full sm:w-auto">
          <select v-model="sort" class="input py-1.5 text-sm flex-1 sm:flex-none sm:w-44" aria-label="เรียงตาม">
            <option value="">{{ q ? 'ใกล้เคียงที่สุด' : 'ยอดนิยม' }}</option>
            <option v-if="q" value="popularity">ยอดนิยม</option>
            <option value="averageRating">คะแนนสูงสุด</option>
            <option value="releaseDate">ใหม่ล่าสุด</option>
            <option value="reviewCount">รีวิวเยอะที่สุด</option>
          </select>
          <select v-model="year" class="input py-1.5 text-sm flex-1 sm:flex-none sm:w-32" aria-label="ปี">
            <option value="">ทุกปี</option>
            <option v-for="y in YEARS" :key="y" :value="y">{{ y }}</option>
          </select>
        </div>
      </div>

      <!-- หมวด (เลื่อนซ้าย-ขวาได้บนมือถือ) -->
      <div class="-mx-3 md:mx-0 px-3 md:px-0 flex gap-2 overflow-x-auto md:flex-wrap pb-1 scrollbar-none" aria-label="หมวดหมู่" ref="genreRow">
        <a :href="landingPath({ type })" class="chip-filter" :class="!genre && 'chip-filter-on'" @click="onLink($event, () => { genre = ''; })">ทุกหมวด</a>
        <a v-for="g in genreList" :key="g.id" :href="landingPath({ type, genre: g.slug })" class="chip-filter" :class="genre === g.slug && 'chip-filter-on'" @click="onLink($event, () => { genre = genre === g.slug ? '' : g.slug; })">
          {{ g.nameTh }}
        </a>
      </div>

      <!-- ภาษา -->
      <div class="-mx-3 md:mx-0 px-3 md:px-0 flex gap-2 overflow-x-auto pb-1 scrollbar-none" aria-label="ภาษา">
        <a v-for="l in LANGS" :key="l.v" :href="landingPath({ type, lang: l.v })" class="chip-filter" :class="lang === l.v && 'chip-filter-on'" @click="onLink($event, () => { lang = l.v; })">
          {{ l.label }}
        </a>
      </div>
    </div>

    <div class="flex items-center justify-between mb-4 text-sm">
      <p class="text-gray-500">
        <template v-if="pending">กำลังค้นหา...</template>
        <template v-else>พบ {{ (data?.total || 0).toLocaleString('th-TH') }} เรื่อง<template v-if="q"> สำหรับ “{{ q }}”</template></template>
      </p>
      <button v-if="activeCount" type="button" class="text-brand-600 hover:underline" @click="clearAll">ล้างตัวกรอง ({{ activeCount }})</button>
    </div>

    <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 md:gap-4" :class="pending && 'opacity-60 transition'">
      <MovieCard v-for="m in data?.items" :key="m.id" :movie="m" />
    </div>

    <div v-if="!pending && !data?.items?.length" class="text-center py-12 text-gray-500">
      <p class="text-4xl mb-2">🔎</p>
      <p>ไม่เจอเรื่องที่ตรงกับตัวกรอง</p>
      <button v-if="activeCount" type="button" class="btn-outline text-sm mt-3" @click="clearAll">ล้างตัวกรองทั้งหมด</button>
    </div>

    <!-- เลขหน้า (ลิงก์จริง) -->
    <nav v-if="data?.totalPages && data.totalPages > 1" class="flex flex-wrap justify-center items-center gap-1.5 mt-8" aria-label="เลขหน้า">
      <a v-if="page > 1" :href="pageHref(page - 1)" rel="prev" class="page-link" aria-label="หน้าก่อนหน้า" @click="onLink($event, () => { page--; })">←</a>
      <template v-for="(n, i) in pageNumbers" :key="n">
        <span v-if="i > 0 && n - pageNumbers[i - 1] > 1" class="px-1 text-gray-400">…</span>
        <a :href="pageHref(n)" :rel="plain ? undefined : 'nofollow'" class="page-link" :class="n === page && 'page-link-on'" :aria-current="n === page ? 'page' : undefined" @click="onLink($event, () => { page = n; })">{{ n }}</a>
      </template>
      <a v-if="page < data.totalPages" :href="pageHref(page + 1)" rel="next" class="page-link" aria-label="หน้าถัดไป" @click="onLink($event, () => { page++; })">→</a>
    </nav>

    <AdSpace from="listing" class="!px-0 mt-6" />
  </div>
</template>

<style scoped>
.chip-filter {
  @apply shrink-0 whitespace-nowrap rounded-full border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-700 transition hover:border-brand-300;
}
.chip-filter-on {
  @apply border-brand-500 bg-brand-500 text-white hover:border-brand-500;
}
.page-link {
  @apply min-w-[2.5rem] h-10 px-2 inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white text-sm text-gray-700 hover:border-brand-300;
}
.page-link-on {
  @apply border-brand-500 bg-brand-500 text-white font-semibold;
}
.scrollbar-none { scrollbar-width: none; }
.scrollbar-none::-webkit-scrollbar { display: none; }
</style>
