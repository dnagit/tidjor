<script setup lang="ts">
// หนัง/ซีรีส์แห่งปี 2026 — โหวตจากสมาชิกจริง (ไม่นับ AI) · ให้ดาวได้ทันที ยังไม่เข้าสู่ระบบก็กดได้
// คะแนนที่กดก่อนเข้าสู่ระบบเก็บใน localStorage แล้วส่งให้อัตโนมัติเมื่อกลับมาหน้านี้หลังเข้าสู่ระบบ
const YEAR = 2026;
const PATH = '/best-2026';
const PENDING_KEY = `tj_pending_best_${YEAR}`;
const NOTE_MAX = 280;

const route = useRoute();
const router = useRouter();
const config = useRuntimeConfig();
const auth = useAuthStore();
const api = useApi();
const { earned } = useCoins();
const { consent, ready: consentReady } = useConsent();
const cookieBannerOpen = computed(() => consentReady.value && consent.value === null); // แถบคุกกี้อยู่ล่างจอ → ไม่วางแถบซ้อน

const type = computed<'movie' | 'tv'>(() => (route.query.type === 'tv' ? 'tv' : 'movie'));
const noun = computed(() => (type.value === 'tv' ? 'ซีรีส์' : 'หนัง'));
const { data, error, refresh } = await useFetch<any>(`/api/best/${YEAR}`, {
  baseURL: config.public.apiBase,
  query: { type },
});
if (error.value) throw createError({ statusCode: 503, statusMessage: 'โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' });

// ---------- คะแนนของฉัน + ที่กดไว้ก่อนเข้าสู่ระบบ ----------
type Pending = { movieId: string; rating: number; content?: string; title: string; type: string };
const mine = ref<Record<string, { rating: number; hasText?: boolean }>>({});
const pending = ref<Pending[]>([]);
const toast = ref('');
const noteFor = ref<string | null>(null); // เรื่องที่เปิดช่อง "ชอบอะไรในเรื่องนี้?"
const note = ref('');
const sending = ref(false);

const loadPending = () => { try { pending.value = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]'); } catch { pending.value = []; } };
const savePending = () => (pending.value.length ? localStorage.setItem(PENDING_KEY, JSON.stringify(pending.value)) : localStorage.removeItem(PENDING_KEY));
const say = (t: string, ms = 3500) => { toast.value = t; setTimeout(() => { if (toast.value === t) toast.value = ''; }, ms); };

async function loadMine() {
  if (!auth.isAuthenticated) return;
  const r = await api.get<any>(`/api/best/${YEAR}/mine`, { type: type.value }).catch(() => null);
  if (r?.ratings) mine.value = { ...mine.value, ...r.ratings };
}

// เข้าสู่ระบบแล้วกลับมา → ส่งคะแนนที่ค้างไว้ให้
async function flushPending() {
  if (!pending.value.length || !(await auth.ensure())) return;
  let ok = 0;
  for (const p of [...pending.value]) {
    try {
      const r = await api.post<any>('/api/reviews', { movieId: p.movieId, rating: p.rating, ...(p.content ? { content: p.content } : {}) });
      earned(r?.coins);
      pending.value = pending.value.filter((x) => x.movieId !== p.movieId);
      ok++;
    } catch { /* เก็บไว้ลองใหม่ครั้งหน้า */ }
  }
  savePending();
  if (ok) { say(`✓ บันทึกคะแนนที่ให้ไว้ ${ok} เรื่องแล้ว ขอบคุณที่ร่วมโหวต!`, 6000); track('best_vote_flush', { count: ok }); refresh(); }
}

onMounted(async () => {
  loadPending();
  for (const p of pending.value) mine.value[p.movieId] = { rating: p.rating, hasText: !!p.content };
  await flushPending();
  await loadMine();
});
watch(type, () => { noteFor.value = null; loadMine(); });

async function rate(m: any, n: number) {
  mine.value = { ...mine.value, [m.id]: { rating: n, hasText: mine.value[m.id]?.hasText } };
  noteFor.value = m.id;
  note.value = '';
  track('best_vote', { item_id: m.slug, rating: n, logged_in: auth.isAuthenticated });
  if (!(await auth.ensure())) {
    pending.value = [...pending.value.filter((x) => x.movieId !== m.id), { movieId: m.id, rating: n, title: m.titleTh || m.title, type: type.value }];
    savePending();
    return;
  }
  try {
    const r = await api.post<any>('/api/reviews', { movieId: m.id, rating: n });
    earned(r?.coins);
  } catch {
    say('บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง');
  }
}

async function sendNote(m: any) {
  const content = note.value.trim().slice(0, NOTE_MAX);
  const rating = mine.value[m.id]?.rating;
  if (!content || !rating) return;
  if (!auth.isAuthenticated) {
    pending.value = pending.value.map((x) => (x.movieId === m.id ? { ...x, content } : x));
    savePending();
    mine.value[m.id] = { rating, hasText: true };
    noteFor.value = null;
    return;
  }
  sending.value = true;
  try {
    const r = await api.post<any>('/api/reviews', { movieId: m.id, rating, content });
    earned(r?.coins);
    mine.value[m.id] = { rating, hasText: true };
    noteFor.value = null;
    say('✓ ส่งความเห็นแล้ว');
    track('best_note', { item_id: m.slug });
  } catch {
    say('ส่งไม่สำเร็จ ลองใหม่อีกครั้ง');
  } finally { sending.value = false; }
}

const loginNext = computed(() => `${PATH}${type.value === 'tv' ? '?type=tv' : ''}`);
const pendingHere = computed(() => pending.value.length);

// ---------- ค้นหาเรื่องที่ไม่อยู่ในรายการ ----------
const q = ref('');
const found = ref<any[]>([]);
let timer: ReturnType<typeof setTimeout> | undefined;
const pool = computed(() => {
  const s = q.value.trim().toLowerCase();
  const list = data.value?.pool || [];
  if (!s) return list;
  const own = list.filter((m: any) => `${m.titleTh || ''} ${m.title}`.toLowerCase().includes(s));
  const ids = new Set(own.map((m: any) => m.id));
  return [...own, ...found.value.filter((m) => !ids.has(m.id))];
});
watch([q, type], ([s]) => {
  clearTimeout(timer);
  found.value = [];
  if (s.trim().length < 2) return;
  timer = setTimeout(async () => {
    const r = await $fetch<any>('/api/movies', { baseURL: config.public.apiBase, query: { q: s.trim(), year: YEAR, type: type.value, limit: 12 } }).catch(() => null);
    const now = Date.now();
    found.value = (r?.items || []).filter((m: any) => m.posterUrl && m.releaseDate && new Date(m.releaseDate).getTime() <= now);
  }, 350);
});

const setType = (t: 'movie' | 'tv') => router.replace({ query: t === 'tv' ? { type: 'tv' } : {} });
const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) : '');

// ---------- SEO ----------
const siteUrl = config.public.siteUrl.replace(/\/+$/, '');
const title = `หนังแห่งปี ${YEAR} โหวตโดยคนไทย`;
const description = `ปีนี้คุณดูหนังไปกี่เรื่อง? มาให้คะแนนหนังและซีรีส์แห่งปี ${YEAR} อันดับคำนวณจากคะแนนสมาชิกจริงเท่านั้น ไม่นับ AI ทุกคะแนนเท่ากัน`;
useBreadcrumb([{ name: title, path: PATH }]);
useSeoMeta({
  title,
  description,
  ogTitle: title,
  ogDescription: description,
  ogImage: `${siteUrl}/covers/best-${YEAR}.jpg`,
  ogImageWidth: 1280,
  ogImageHeight: 720,
  twitterCard: 'summary_large_image',
  twitterImage: `${siteUrl}/covers/best-${YEAR}.jpg`,
});
</script>

<template>
  <div>
    <!-- หัวหน้า -->
    <section class="bg-ink text-white">
      <div class="max-w-5xl mx-auto px-4 py-8 md:py-12">
        <p class="text-brand-400 font-semibold text-sm mb-2">🏆 แคมเปญส่งท้ายปี</p>
        <h1 class="text-3xl md:text-5xl font-bold leading-tight">{{ noun }}แห่งปี {{ YEAR }}<br class="sm:hidden" /> โหวตโดยคนไทย</h1>
        <p class="text-white/75 mt-3 max-w-2xl">ปีนี้คุณดู{{ noun }}ไปกี่เรื่อง? เรื่องไหนที่คุณกล้าให้ 10/10 กดดาวให้เรื่องที่ดูแล้วได้เลย แล้วมาดูกันว่าเรื่องไหนถูกใจคนไทยที่สุด</p>
        <dl class="flex flex-wrap gap-x-6 gap-y-2 mt-5 text-sm">
          <div class="flex items-baseline gap-1.5"><dd class="text-2xl font-bold text-brand-400 tabular-nums">{{ (data?.voters || 0).toLocaleString('th-TH') }}</dd><dt class="text-white/60">คนร่วมโหวต</dt></div>
          <div class="flex items-baseline gap-1.5"><dd class="text-2xl font-bold tabular-nums">{{ (data?.ratings || 0).toLocaleString('th-TH') }}</dd><dt class="text-white/60">คะแนนที่ให้</dt></div>
        </dl>
        <div class="flex gap-2 mt-6" role="tablist">
          <button v-for="t in (['movie', 'tv'] as const)" :key="t" type="button" role="tab" :aria-selected="type === t"
            class="px-4 py-2 rounded-full text-sm font-semibold transition"
            :class="type === t ? 'bg-brand-500 text-ink' : 'bg-white/10 text-white hover:bg-white/20'"
            @click="setType(t)">{{ t === 'tv' ? 'ซีรีส์' : 'หนัง' }}</button>
        </div>
      </div>
    </section>

    <div class="max-w-5xl mx-auto px-4">
      <!-- อันดับตอนนี้ -->
      <section class="mt-8">
        <h2 class="text-xl md:text-2xl font-bold">อันดับ{{ noun }}แห่งปีตอนนี้</h2>
        <p class="text-sm text-gray-500 mt-1">คะแนนเฉลี่ยจากสมาชิกจริง · ติดอันดับเมื่อมีคนให้คะแนนอย่างน้อย {{ data?.minVotes }} คน · อัปเดตทุกนาที</p>

        <ol v-if="data?.ranked?.length" class="mt-4 space-y-2">
          <li v-for="(m, i) in data.ranked" :key="m.id">
            <NuxtLink :to="mediaPath(m)" class="card p-3 flex items-center gap-3 hover:shadow-md transition">
              <span class="w-8 text-center text-xl font-bold tabular-nums" :class="i < 3 ? 'text-brand-600' : 'text-gray-400'">{{ i + 1 }}</span>
              <img :src="tmdbImg(m.posterUrl, 'w92')" width="46" height="69" loading="lazy" alt="" class="w-[46px] h-[69px] object-cover rounded" />
              <div class="min-w-0 flex-1">
                <p class="font-semibold truncate">{{ m.titleTh || m.title }}</p>
                <p class="text-xs text-gray-500">{{ m.votes.toLocaleString('th-TH') }} คนให้คะแนน</p>
              </div>
              <span class="text-lg font-bold text-brand-700 tabular-nums shrink-0">★ {{ m.score.toFixed(1) }}</span>
            </NuxtLink>
          </li>
        </ol>
        <div v-else class="card p-6 mt-4 text-center text-gray-600">
          ยังไม่มี{{ noun }}ที่มีคนให้คะแนนครบ {{ data?.minVotes }} คน มาเป็นคนแรก ๆ ที่โหวตกันเลย 👇
        </div>

        <div v-if="data?.rising?.length" class="mt-5">
          <h3 class="font-semibold text-sm text-gray-700 mb-2">ใกล้ติดอันดับ (ยังมีคนให้คะแนนไม่ครบ {{ data.minVotes }} คน)</h3>
          <div class="flex flex-wrap gap-2">
            <NuxtLink v-for="m in data.rising" :key="m.id" :to="mediaPath(m)"
              class="text-sm rounded-full border border-gray-200 bg-white px-3 py-1.5 hover:border-brand-300">
              {{ m.titleTh || m.title }} <span class="text-gray-400">· ขาดอีก {{ data.minVotes - m.votes }}</span>
            </NuxtLink>
          </div>
        </div>
      </section>

      <!-- ให้คะแนน -->
      <section class="mt-10">
        <h2 class="text-xl md:text-2xl font-bold">ให้คะแนน{{ noun }}ที่คุณดูปีนี้</h2>
        <p class="text-sm text-gray-500 mt-1">กดดาวเรื่องที่ดูแล้วเท่านั้น ยังไม่ดูข้ามไปได้เลย · ให้กี่ดาวก็มีค่าเท่ากัน</p>
        <div v-if="pendingHere && !auth.isAuthenticated" class="mt-4 rounded-xl bg-brand-50 border border-brand-200 p-3 flex flex-wrap items-center gap-3">
          <p class="text-sm flex-1 min-w-[12rem]">ให้คะแนนไว้ <b>{{ pendingHere }}</b> เรื่อง · เข้าสู่ระบบเพื่อนับคะแนน <span class="text-gray-500">(คะแนนที่กดไว้ไม่หาย)</span></p>
          <NuxtLink :to="`/auth/register?next=${encodeURIComponent(loginNext)}`" class="btn-primary !py-1.5 text-sm">สมัครฟรี</NuxtLink>
          <NuxtLink :to="`/auth/login?next=${encodeURIComponent(loginNext)}`" class="btn-outline !py-1.5 text-sm">เข้าสู่ระบบ</NuxtLink>
        </div>
        <label class="relative block mt-4">
          <span class="sr-only">ค้นหา{{ noun }}ปี {{ YEAR }}</span>
          <Icon name="search" class="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input v-model="q" type="search" :placeholder="`หาเรื่องที่ไม่อยู่ในรายการ เช่น ชื่อ${noun}`"
            class="w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
        </label>

        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mt-4">
          <div v-for="m in pool" :key="m.id" class="card p-2.5 flex flex-col">
            <NuxtLink :to="mediaPath(m)" class="flex gap-2.5 items-start">
              <img :src="tmdbImg(m.posterUrl, 'w154')" width="56" height="84" loading="lazy" alt="" class="w-14 h-[84px] object-cover rounded shrink-0" />
              <div class="min-w-0">
                <p class="font-semibold text-sm leading-snug line-clamp-2">{{ m.titleTh || m.title }}</p>
                <p class="text-xs text-gray-500 mt-0.5">{{ fmtDate(m.releaseDate) }}</p>
                <p v-if="mine[m.id]" class="text-xs font-bold text-brand-700 mt-1">คุณให้ {{ mine[m.id].rating }}/10</p>
              </div>
            </NuxtLink>
            <div class="mt-2"><StarRating :model-value="mine[m.id]?.rating || 0" size="sm" fluid :show-value="false" @update:model-value="(n: number) => rate(m, n)" /></div>

            <form v-if="noteFor === m.id && !mine[m.id]?.hasText" class="mt-2" @submit.prevent="sendNote(m)">
              <label :for="`note-${m.id}`" class="text-xs font-medium text-gray-700">ชอบอะไรในเรื่องนี้? <span class="text-gray-400 font-normal">(ไม่บังคับ ห้ามสปอยล์)</span></label>
              <textarea :id="`note-${m.id}`" v-model="note" rows="2" :maxlength="NOTE_MAX" placeholder="ประโยคเดียวก็พอ"
                class="w-full mt-1 rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
              <div class="flex gap-2 mt-1">
                <button type="submit" class="btn-primary !py-1 !px-3 text-xs" :disabled="sending || !note.trim()">ส่ง</button>
                <button type="button" class="text-xs text-gray-500" @click="noteFor = null">ข้าม</button>
              </div>
            </form>
          </div>
        </div>
        <p v-if="!pool.length" class="text-center text-gray-500 py-8">ไม่พบเรื่องนี้ใน{{ noun }}ที่ฉายปี {{ YEAR }}</p>
      </section>

      <!-- กติกา -->
      <section class="mt-10 card p-5 text-sm text-gray-700">
        <h2 class="font-bold text-base mb-2">กติกาการจัดอันดับ</h2>
        <ul class="list-disc pl-5 space-y-1">
          <li>นับเฉพาะคะแนนจากสมาชิกจริง ไม่นับรีวิวที่เขียนโดย AI</li>
          <li>1 คน ให้คะแนนได้ 1 ครั้งต่อเรื่อง ให้ใหม่ได้ ระบบใช้คะแนนล่าสุด</li>
          <li>ทุกคะแนนมีน้ำหนักเท่ากัน อันดับคือคะแนนเฉลี่ยตรง ๆ ไม่มีการถ่วงน้ำหนัก</li>
          <li>ติดอันดับเมื่อมีสมาชิกให้คะแนนอย่างน้อย {{ data?.minVotes }} คน กันเรื่องที่มีคนให้ 10 แค่คนเดียวขึ้นที่ 1</li>
          <li>{{ noun === 'ซีรีส์' ? 'ซีรีส์ที่เริ่มฉาย หรือมีซีซั่นใหม่' : 'หนังที่เข้าฉาย' }}ในปี {{ YEAR }} และฉายแล้วเท่านั้น</li>
        </ul>
      </section>

      <ShareButtons class="mt-6" :title="title" :path="loginNext" content-type="best" :item-id="`best-${YEAR}-${type}`"
        :text="`ปีนี้คุณดู${noun}ไปกี่เรื่อง? เรื่องไหนที่คุณกล้าให้ 10/10 มาโหวต${noun}แห่งปี ${YEAR} กัน`" />
      <div class="h-24" />
    </div>

    <!-- ให้คะแนนไว้แล้วแต่ยังไม่เข้าสู่ระบบ -->
    <div v-if="pendingHere && !auth.isAuthenticated && !cookieBannerOpen" class="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0 z-40 bg-white border-t border-gray-200 shadow-lg">
      <div class="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
        <p class="text-sm flex-1 min-w-[12rem]">ให้คะแนนไว้ <b>{{ pendingHere }}</b> เรื่อง · เข้าสู่ระบบเพื่อนับคะแนน <span class="text-gray-500">(คะแนนที่กดไว้ไม่หาย)</span></p>
        <NuxtLink :to="`/auth/register?next=${encodeURIComponent(loginNext)}`" class="btn-primary !py-2 text-sm">สมัครฟรี</NuxtLink>
        <NuxtLink :to="`/auth/login?next=${encodeURIComponent(loginNext)}`" class="btn-outline !py-2 text-sm">เข้าสู่ระบบ</NuxtLink>
      </div>
    </div>

    <div v-if="toast" class="fixed left-1/2 -translate-x-1/2 bottom-40 md:bottom-24 z-50 bg-ink text-white text-sm rounded-full px-4 py-2 shadow-lg" role="status">{{ toast }}</div>
  </div>
</template>
