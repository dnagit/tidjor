<script setup lang="ts">
definePageMeta({ layout: 'admin', middleware: ['auth', 'admin'] });
const api = useApi();
const config = useRuntimeConfig();

const { data, refresh } = await useAsyncData('admin-clips', () => api.get<{ items: any[] }>('/api/clips/admin/all'), { deep: true });
const { data: newsList } = await useAsyncData('admin-clips-news', () => api.get<{ items: any[] }>('/api/news', { limit: 30 }));

// ===== เพิ่มคลิป =====
const url = ref('');
const movie = ref<any>(null);
const newsId = ref('');
const movieQ = ref('');
const movieHits = ref<any[]>([]);
const saving = ref(false);
const message = ref('');

const searchMovie = useDebounceFn(async (q: string) => {
  if (!q.trim()) { movieHits.value = []; return; }
  const r = await $fetch<{ items: any[] }>('/api/movies/suggest', { baseURL: config.public.apiBase, query: { q } }).catch(() => null);
  movieHits.value = r?.items || [];
}, 250);
watch(movieQ, (v) => searchMovie(v));
function pickMovie(m: any) { movie.value = m; movieQ.value = ''; movieHits.value = []; }

const ERRORS: Record<string, string> = {
  unsupported_url: 'ลิงก์นี้ไม่รองรับ — ใช้ลิงก์คลิป TikTok หรือ YouTube',
  clip_exists: 'คลิปนี้เพิ่มไว้แล้ว',
  url_required: 'ใส่ลิงก์คลิปก่อน',
};
async function add() {
  saving.value = true;
  message.value = '';
  try {
    const c = await api.post<any>('/api/clips', { url: url.value, movieId: movie.value?.id, newsId: newsId.value || undefined });
    message.value = `เพิ่มแล้ว ✓ ${c.title}`;
    url.value = ''; movie.value = null; newsId.value = '';
    await refresh();
  } catch (e: any) {
    message.value = ERRORS[e?.data?.error] || `เกิดข้อผิดพลาด: ${e?.data?.error || e.message}`;
  } finally { saving.value = false; }
}

// ===== ดึงคลิปจากช่อง YouTube ทันที (ปกติระบบดึงให้ทุกวัน 12:00) =====
const syncing = ref(false);
const syncMsg = ref('');
async function syncYoutube() {
  syncing.value = true;
  syncMsg.value = 'กำลังดึงคลิปจาก YouTube...';
  try {
    const r = await api.post<{ added: number }>('/api/clips/admin/sync-youtube');
    syncMsg.value = r.added ? `เพิ่มคลิปใหม่ ${r.added} คลิป ✓ (ตรวจว่าผูกเรื่องถูกไหมด้านล่าง)` : 'ไม่มีคลิปใหม่';
    await refresh();
  } catch (e: any) {
    syncMsg.value = e?.data?.error === 'no_channel' ? 'ยังไม่ได้ตั้ง YT_CHANNEL_ID ใน backend/.env' : `เกิดข้อผิดพลาด: ${e?.data?.error || e.message}`;
  } finally { syncing.value = false; }
}

// ===== แก้ไข =====
async function patch(c: any, body: any) {
  await api.patch(`/api/clips/${c.id}`, body);
  await refresh();
}
async function remove(c: any) {
  if (!confirm(`ลบคลิป "${c.title}" ออกจากเว็บ? (คลิปบน TikTok/YouTube ไม่ถูกลบ)`)) return;
  await api.delete(`/api/clips/${c.id}`);
  await refresh();
}
// เปลี่ยนเรื่องที่เกี่ยวข้องของคลิปที่มีอยู่
const relinking = ref<string | null>(null);
const relinkQ = ref('');
const relinkHits = ref<any[]>([]);
const searchRelink = useDebounceFn(async (q: string) => {
  const r = q.trim() ? await $fetch<{ items: any[] }>('/api/movies/suggest', { baseURL: config.public.apiBase, query: { q } }).catch(() => null) : null;
  relinkHits.value = r?.items || [];
}, 250);
watch(relinkQ, (v) => searchRelink(v));
async function relink(c: any, m: any | null) {
  await patch(c, { movieId: m?.id || null });
  relinking.value = null; relinkQ.value = ''; relinkHits.value = [];
}

useSeoMeta({ title: 'จัดการคลิป', robots: 'noindex' });
</script>

<template>
  <div class="max-w-4xl">
    <div class="flex flex-wrap items-start justify-between gap-3 mb-2">
      <h1 class="text-3xl font-bold">🎬 คลิป TikTok / YouTube</h1>
      <button type="button" class="btn-outline text-sm" :disabled="syncing" @click="syncYoutube">{{ syncing ? 'กำลังดึง...' : '⟳ ดึงคลิปจาก YouTube ตอนนี้' }}</button>
    </div>
    <p class="text-sm text-gray-600 mb-1">วางลิงก์คลิปที่โพสต์แล้ว เลือกหนัง/ซีรีส์ที่เกี่ยวข้อง → คลิปจะขึ้นในหน้าเรื่องนั้น หน้าแรก และหน้า /clips</p>
    <p class="text-xs text-gray-500 mb-6">คลิปจากช่อง YouTube ของติดจอ ระบบดึงให้อัตโนมัติทุกวัน 12:00 และให้ AI ผูกกับเรื่องที่เกี่ยวข้อง (เรื่องที่ไม่มั่นใจจะเว้นไว้ให้เลือกเอง)</p>
    <p v-if="syncMsg" class="mb-4 text-sm bg-brand-50 rounded-lg px-3 py-2">{{ syncMsg }}</p>

    <!-- เพิ่มคลิป -->
    <section class="card p-5 mb-8 space-y-3">
      <label class="block text-sm font-medium">ลิงก์คลิป
        <input v-model="url" class="input mt-1" placeholder="https://www.tiktok.com/@tidjor/video/... หรือ https://youtube.com/shorts/..." />
      </label>

      <div class="text-sm font-medium">หนัง/ซีรีส์ที่เกี่ยวข้อง <span class="text-gray-400 font-normal">(ไม่บังคับ)</span></div>
      <div v-if="movie" class="flex items-center gap-2 text-sm">
        <span class="chip">{{ movie.titleTh || movie.title }}</span>
        <button type="button" class="text-gray-500 hover:text-red-600" @click="movie = null">✕ เปลี่ยน</button>
      </div>
      <div v-else class="relative">
        <input v-model="movieQ" class="input" placeholder="พิมพ์ชื่อหนัง/ซีรีส์ เช่น Hellboy" />
        <div v-if="movieHits.length" class="absolute z-10 left-0 right-0 mt-1 bg-white border rounded-lg shadow-lg max-h-64 overflow-y-auto">
          <button v-for="m in movieHits" :key="m.id" type="button" class="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50" @click="pickMovie(m)">
            <img v-if="m.posterUrl" :src="tmdbImg(m.posterUrl, 'w92')" class="w-7 h-10 object-cover rounded" alt="" />
            <span>{{ m.titleTh || m.title }} <span class="text-gray-400">· {{ m.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง' }} {{ m.releaseDate?.slice(0, 4) }}</span></span>
          </button>
        </div>
      </div>

      <label class="block text-sm font-medium">ข่าวที่เกี่ยวข้อง <span class="text-gray-400 font-normal">(ไม่บังคับ)</span>
        <select v-model="newsId" class="input mt-1">
          <option value="">— ไม่ผูกกับข่าว —</option>
          <option v-for="n in newsList?.items" :key="n.id" :value="n.id">{{ n.title }}</option>
        </select>
      </label>

      <div class="flex items-center gap-3">
        <button type="button" class="btn-primary" :disabled="saving || !url.trim()" @click="add">{{ saving ? 'กำลังเพิ่ม...' : 'เพิ่มคลิป' }}</button>
        <span v-if="message" class="text-sm text-gray-700">{{ message }}</span>
      </div>
    </section>

    <!-- รายการ -->
    <div class="space-y-3">
      <article v-for="c in data?.items" :key="c.id" class="card p-3 flex gap-3">
        <img v-if="clipThumb(c, config.public.apiBase)" :src="clipThumb(c, config.public.apiBase)!" class="w-16 h-28 object-cover rounded-lg shrink-0 bg-gray-100" alt="" />
        <div v-else class="w-16 h-28 rounded-lg bg-gray-100 shrink-0" />
        <div class="min-w-0 flex-1 space-y-1.5">
          <input :value="c.title" class="input py-1 text-sm font-medium" @change="patch(c, { title: ($event.target as HTMLInputElement).value })" />
          <p class="text-xs text-gray-500">
            {{ c.platform === 'tiktok' ? 'TikTok' : 'YouTube' }} · {{ new Date(c.publishedAt).toLocaleDateString('th-TH') }}
            · <a :href="c.url" target="_blank" rel="noopener" class="underline">เปิดคลิป</a>
            <span v-if="!c.isPublished" class="chip bg-red-50 text-red-700 ml-1">ซ่อนอยู่</span>
          </p>
          <div class="text-sm">
            <template v-if="relinking !== c.id">
              เรื่อง: <b>{{ c.movie ? (c.movie.titleTh || c.movie.title) : '—' }}</b>
              <button type="button" class="text-brand-600 ml-2" @click="relinking = c.id">เปลี่ยน</button>
              <template v-if="c.news"> · ข่าว: {{ c.news.title }}</template>
            </template>
            <div v-else class="relative">
              <div class="flex gap-2">
                <input v-model="relinkQ" class="input py-1 text-sm" placeholder="ค้นหาหนัง/ซีรีส์" />
                <button type="button" class="text-sm text-gray-500 whitespace-nowrap" @click="relink(c, null)">ไม่ผูก</button>
                <button type="button" class="text-sm text-gray-500" @click="relinking = null">ยกเลิก</button>
              </div>
              <div v-if="relinkHits.length" class="absolute z-10 left-0 right-0 mt-1 bg-white border rounded-lg shadow-lg max-h-56 overflow-y-auto">
                <button v-for="m in relinkHits" :key="m.id" type="button" class="w-full px-3 py-2 text-left text-sm hover:bg-gray-50" @click="relink(c, m)">
                  {{ m.titleTh || m.title }} <span class="text-gray-400">· {{ m.releaseDate?.slice(0, 4) }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        <div class="flex flex-col gap-1 text-sm shrink-0 text-right">
          <button :class="c.isPublished ? 'text-gray-600' : 'text-green-600'" @click="patch(c, { isPublished: !c.isPublished })">{{ c.isPublished ? 'ซ่อน' : 'แสดง' }}</button>
          <button class="text-red-600" @click="remove(c)">ลบ</button>
        </div>
      </article>
      <p v-if="!data?.items?.length" class="text-gray-500">ยังไม่มีคลิป</p>
    </div>
  </div>
</template>
