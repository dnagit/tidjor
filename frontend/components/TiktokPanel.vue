<script setup lang="ts">
// แท็บ TikTok ในหน้า /admin/social — คลิปที่ทีมทำเองจาก Google Drive → AI เขียนแคปชัน → ส่งเข้า TikTok
const api = useApi();
const route = useRoute();

const STATUS: Record<string, { label: string; cls: string }> = {
  NEW: { label: 'รอแคปชัน', cls: 'bg-gray-100 text-gray-700' },
  READY: { label: 'พร้อมส่ง', cls: 'bg-blue-100 text-blue-800' },
  UPLOADING: { label: 'กำลังอัปโหลด', cls: 'bg-amber-100 text-amber-800' },
  SENT: { label: 'ส่งแล้ว', cls: 'bg-emerald-100 text-emerald-800' },
  POSTED: { label: 'โพสต์แล้ว', cls: 'bg-emerald-600 text-white' },
  FAILED: { label: 'ไม่สำเร็จ', cls: 'bg-red-100 text-red-700' },
  SKIPPED: { label: 'ข้าม', cls: 'bg-gray-200 text-gray-500' },
};
const RESULT: Record<string, string> = {
  connected: '✓ เชื่อมบัญชี TikTok แล้ว',
  denied: 'ยกเลิกการเชื่อมบัญชี (ไม่ได้กดอนุญาต)',
  expired: 'ลิงก์เชื่อมบัญชีหมดอายุ ลองกดเชื่อมใหม่',
  forbidden: 'ต้องเป็นแอดมินจึงเชื่อมบัญชีได้',
  error: 'เชื่อมบัญชีไม่สำเร็จ ตรวจ TIKTOK_CLIENT_KEY / SECRET และ Redirect URI',
};
const notice = ref(RESULT[String(route.query.tiktok || '')] || '');

const { data: st, refresh: refreshStatus } = await useAsyncData('tiktok-status', () => api.get<any>('/api/tiktok/status'));
const { data: list, refresh: refreshList, pending } = await useAsyncData('tiktok-posts', () => api.get<any[]>('/api/tiktok/posts'));
const all = computed(() => list.value || []);
const MAX_TAGS = 5; // TikTok ให้ใส่แฮชแท็กได้ไม่เกิน 5 อัน
const FILTERS = [
  { key: 'todo', label: 'ยังไม่ได้โพสต์', test: (p: any) => ['NEW', 'READY', 'UPLOADING', 'FAILED'].includes(p.status) },
  { key: 'done', label: 'มีใน TikTok แล้ว', test: (p: any) => ['SENT', 'POSTED'].includes(p.status) },
  { key: 'skip', label: 'ข้าม', test: (p: any) => p.status === 'SKIPPED' },
  { key: 'all', label: 'ทั้งหมด', test: () => true },
] as const;
const filter = ref<(typeof FILTERS)[number]['key']>('todo');
const count = (k: string) => all.value.filter(FILTERS.find((f) => f.key === k)!.test).length;
const posts = computed(() => all.value.filter(FILTERS.find((f) => f.key === filter.value)!.test));
const tagCount = (id: string) => (edits[id]?.tags.match(/#?[^\s#,]+/g) || []).length;

const edits = reactive<Record<string, { caption: string; tags: string }>>({});
watch(all, (rows) => {
  for (const p of rows) edits[p.id] = { caption: p.caption || '', tags: (p.hashtags || []).map((t: string) => `#${t}`).join(' ') };
}, { immediate: true });

const busy = ref('');
const err = ref('');
async function act(key: string, fn: () => Promise<any>) {
  busy.value = key; err.value = '';
  try {
    await fn();
    await Promise.all([refreshList(), refreshStatus()]);
  } catch (e: any) {
    err.value = e?.data?.error || e?.message || 'ไม่สำเร็จ';
    await refreshList();
  } finally { busy.value = ''; }
}
const connect = () => act('connect', async () => { const { url } = await api.get<any>('/api/tiktok/connect'); window.location.href = url; });
const disconnect = () => { if (confirm('ยกเลิกการเชื่อมบัญชี TikTok?')) act('disconnect', () => api.post('/api/tiktok/disconnect')); };
const scan = () => act('scan', async () => {
  const r = await api.post<any>('/api/tiktok/scan');
  notice.value = r.skipped ? r.skipped : `ตรวจแล้ว: คลิปในโฟลเดอร์ ${r.files} · ใหม่ ${r.added} · เขียนแคปชัน ${r.captioned}${r.sent ? ` · ส่ง ${r.sent}` : ''}`;
});
const save = (p: any) => act(`save-${p.id}`, () => api.patch(`/api/tiktok/posts/${p.id}`, { caption: edits[p.id].caption, hashtags: edits[p.id].tags }));
const rewrite = (p: any) => act(`ai-${p.id}`, () => api.post(`/api/tiktok/posts/${p.id}/caption`));
const send = (p: any) => act(`send-${p.id}`, async () => {
  await api.patch(`/api/tiktok/posts/${p.id}`, { caption: edits[p.id].caption, hashtags: edits[p.id].tags });
  await api.post(`/api/tiktok/posts/${p.id}/send`);
  notice.value = `กำลังอัปโหลด "${p.fileName}" เข้า TikTok — ปิดหน้านี้ได้ สถานะจะอัปเดตเอง`;
});
// ระหว่างมีคลิปกำลังอัปโหลด → โหลดรายการใหม่ทุก 5 วินาที
let timer: ReturnType<typeof setInterval> | null = null;
watch(all, (rows) => {
  const uploading = rows.some((p: any) => p.status === 'UPLOADING');
  if (uploading && !timer) timer = setInterval(() => { if (!busy.value) refreshList(); }, 5000);
  if (!uploading && timer) { clearInterval(timer); timer = null; refreshStatus(); }
}, { immediate: true });
onBeforeUnmount(() => { if (timer) clearInterval(timer); });
const markPosted = (p: any, on: boolean) => {
  if (on && !confirm(`ทำเครื่องหมายว่า "${p.fileName}" โพสต์หรือตั้งเวลาใน TikTok แล้ว?`)) return;
  act(`mark-${p.id}`, () => api.patch(`/api/tiktok/posts/${p.id}`, { alreadyPosted: on }));
};
const skip = (p: any, on: boolean) => act(`skip-${p.id}`, () => api.patch(`/api/tiktok/posts/${p.id}`, { skip: on }));

const copied = ref('');
async function copy(p: any) {
  const tags = edits[p.id].tags.trim();
  await navigator.clipboard.writeText([edits[p.id].caption.trim(), tags].filter(Boolean).join('\n\n')).catch(() => {});
  copied.value = p.id;
  setTimeout(() => { if (copied.value === p.id) copied.value = ''; }, 2000);
}
const mb = (n: number | null) => (n ? `${(n / 1048576).toFixed(1)} MB` : '');
const when = (d: string) => new Date(d).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
const studio = computed(() => st.value?.publish !== 'api');
const ready = computed(() => st.value && st.value.driveConfigured && st.value.folderSet && (studio.value || st.value.appConfigured));
const STUDIO_URL = 'https://www.tiktok.com/tiktokstudio/upload';
const downloadUrl = (p: any) => `https://drive.google.com/uc?export=download&id=${p.driveFileId}`;
</script>

<template>
  <div>
    <p v-if="notice" class="mb-4 rounded-lg bg-brand-50 border border-brand-200 px-4 py-2 text-sm">{{ notice }}</p>
    <p v-if="err" class="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">{{ err }}</p>

    <section v-if="st" class="card p-4 mb-6">
      <div class="flex flex-wrap items-start gap-4 justify-between">
        <div class="space-y-1 text-sm">
          <p v-if="!studio"><span :class="st.appConfigured ? 'text-emerald-600' : 'text-red-600'">{{ st.appConfigured ? '✓' : '✗' }}</span> แอป TikTok (TIKTOK_CLIENT_KEY / SECRET)</p>
          <p><span :class="st.driveConfigured ? 'text-emerald-600' : 'text-red-600'">{{ st.driveConfigured ? '✓' : '✗' }}</span> ไฟล์ key ของ Google (GDRIVE_KEY_FILE)</p>
          <p><span :class="st.folderSet ? 'text-emerald-600' : 'text-red-600'">{{ st.folderSet ? '✓' : '✗' }}</span> โฟลเดอร์ Drive (TIKTOK_DRIVE_FOLDER)</p>
          <p v-if="!studio">
            <span :class="st.connected ? 'text-emerald-600' : 'text-red-600'">{{ st.connected ? '✓' : '✗' }}</span>
            บัญชี TikTok: <b v-if="st.connected">{{ st.account }}</b><span v-else class="text-gray-500">ยังไม่ได้เชื่อม</span>
            <span v-if="st.connected && st.connectionExpires" class="text-gray-500 text-xs"> (ต้องเชื่อมใหม่ก่อน {{ when(st.connectionExpires) }})</span>
          </p>
        </div>
        <div v-if="studio" class="text-sm text-gray-600 max-w-md">
          <p class="font-semibold text-gray-800 mb-1">ขั้นตอนต่อคลิป (TikTok Studio)</p>
          <ol class="list-decimal pl-5 space-y-0.5 text-xs">
            <li>⬇️ ดาวน์โหลดคลิป</li>
            <li>📋 คัดลอกแคปชัน + แฮชแท็ก</li>
            <li>🎬 เปิด TikTok Studio → อัปโหลด วางแคปชัน เลือก "ทุกคน" → โพสต์หรือตั้งเวลา (ล่วงหน้าได้ถึง ~10 วัน)</li>
            <li>✓ กด "โพสต์/ตั้งเวลาแล้ว" ที่นี่ คลิปจะย้ายไปกลุ่ม "มีใน TikTok แล้ว"</li>
          </ol>
        </div>
        <div v-else class="text-sm text-gray-600 space-y-1 max-w-sm">
          <p>
            โหมด: <b>{{ st.mode === 'direct' ? `โพสต์ทันที (${st.privacy})` : 'ส่งเข้ากล่องร่าง' }}</b>
          </p>
          <p v-if="st.mode === 'inbox'" class="text-xs">คลิปจะเข้า "กล่องจดหมาย/ร่าง" ในแอป TikTok → เปิดแอป วางแคปชันที่คัดลอกจากที่นี่ แล้วกดโพสต์</p>
          <p>ส่งอัตโนมัติ: <b>{{ st.auto ? `เปิด · ไม่เกิน ${st.daily} คลิป/24 ชม.` : 'ปิด (กดส่งเอง)' }}</b> · 24 ชม. ล่าสุดส่งไป {{ st.sent24 }}</p>
        </div>
      </div>
      <div class="flex flex-wrap gap-2 mt-4">
        <a v-if="studio" :href="STUDIO_URL" target="_blank" rel="noopener" class="btn-primary text-sm">🎬 เปิด TikTok Studio</a>
        <button v-if="!studio && !st.connected" class="btn-primary text-sm" :disabled="!st.appConfigured || busy === 'connect'" @click="connect">🔗 เชื่อมบัญชี TikTok</button>
        <button v-else-if="!studio" class="btn-outline text-sm" :disabled="busy === 'disconnect'" @click="disconnect">ยกเลิกการเชื่อม</button>
        <button class="btn-outline text-sm" :disabled="!ready || busy === 'scan'" @click="scan">{{ busy === 'scan' ? 'กำลังตรวจ…' : '↻ ตรวจ Drive ตอนนี้' }}</button>
      </div>
      <p v-if="!studio && !st.appConfigured" class="text-xs text-gray-500 mt-3">Redirect URI ที่ต้องใส่ในแอป TikTok: <code class="bg-gray-100 px-1 rounded">{{ st.redirectUri }}</code></p>
    </section>

    <div v-if="all.length" class="flex flex-wrap gap-2 mb-4">
      <button
        v-for="f in FILTERS"
        :key="f.key"
        class="btn-outline text-sm"
        :class="filter === f.key && 'bg-brand-50 border-brand-300'"
        :aria-pressed="filter === f.key"
        @click="filter = f.key"
      >{{ f.label }} <span class="text-gray-500">({{ count(f.key) }})</span></button>
    </div>

    <p v-if="pending && !all.length" class="text-gray-500">กำลังโหลด…</p>
    <p v-else-if="all.length && !posts.length" class="text-gray-500 text-sm">ไม่มีคลิปในกลุ่มนี้</p>
    <p v-else-if="!all.length" class="text-gray-500 text-sm">ยังไม่มีคลิป — วางไฟล์ .mp4 ในโฟลเดอร์ Drive (ตั้งชื่อไฟล์ให้บอกเนื้อหา เช่น "รีวิว Dune ไม่สปอย.mp4") แล้วกดตรวจ Drive</p>

    <div class="grid gap-4 lg:grid-cols-2">
      <section v-for="p in posts" :key="p.id" class="card p-4" :class="p.status === 'SKIPPED' && 'opacity-60'">
        <div class="flex items-start justify-between gap-3 mb-2">
          <a :href="`https://drive.google.com/file/d/${p.driveFileId}/view`" target="_blank" rel="noopener" class="font-semibold break-all hover:underline">🎬 {{ p.fileName }}</a>
          <span class="shrink-0 text-xs rounded-full px-2 py-0.5" :class="STATUS[p.status]?.cls">{{ p.tiktokState === 'MANUAL' ? 'มีใน TikTok แล้ว' : studio && p.status === 'READY' ? 'รอโพสต์' : STATUS[p.status]?.label || p.status }}</span>
        </div>
        <p class="text-xs text-gray-500 mb-3">
          {{ mb(p.size) }} · พบเมื่อ {{ when(p.createdAt) }}
          <template v-if="p.sentAt"> · ส่งเมื่อ {{ when(p.sentAt) }}</template>
          <template v-if="p.status === 'SENT' && p.tiktokState === 'SEND_TO_USER_INBOX'"> · รอกดโพสต์ในแอป TikTok</template>
        </p>
        <p v-if="p.error" class="text-sm text-red-600 mb-2">{{ p.error }}</p>

        <label class="block text-xs text-gray-500 mb-1">แคปชัน</label>
        <textarea v-model="edits[p.id].caption" rows="4" class="input text-sm w-full leading-relaxed" placeholder="กด ✨ ให้ AI เขียน หรือพิมพ์เอง" />
        <label class="block text-xs text-gray-500 mt-2 mb-1">
          แฮชแท็ก <span :class="tagCount(p.id) > MAX_TAGS ? 'text-red-600 font-semibold' : ''">{{ tagCount(p.id) }}/{{ MAX_TAGS }}</span>
          <span v-if="tagCount(p.id) > MAX_TAGS" class="text-red-600"> · เกิน {{ MAX_TAGS }} อัน ระบบจะเก็บแค่ {{ MAX_TAGS }} อันแรกตอนบันทึก</span>
        </label>
        <input v-model="edits[p.id].tags" class="input text-sm w-full" placeholder="#ติดจอ #รีวิวหนัง" />

        <div class="flex flex-wrap gap-2 mt-3">
          <a v-if="studio" :href="downloadUrl(p)" target="_blank" rel="noopener" class="btn-outline text-sm">⬇️ ดาวน์โหลด</a>
          <button class="btn-outline text-sm" :disabled="!!busy" @click="copy(p)">{{ copied === p.id ? '✓ คัดลอกแล้ว' : '📋 คัดลอก' }}</button>
          <a v-if="studio && !['SENT', 'POSTED'].includes(p.status)" :href="STUDIO_URL" target="_blank" rel="noopener" class="btn-outline text-sm">🎬 TikTok Studio</a>
          <template v-if="!['SENT', 'POSTED', 'UPLOADING'].includes(p.status)">
            <button class="btn-outline text-sm" :disabled="!!busy" @click="save(p)">💾 บันทึก</button>
            <button class="btn-outline text-sm" :disabled="!!busy" @click="rewrite(p)">{{ busy === `ai-${p.id}` ? 'กำลังเขียน…' : '✨ AI เขียนใหม่' }}</button>
            <button
              v-if="!studio && p.status !== 'SKIPPED' && p.canSend"
              class="btn-primary text-sm"
              :disabled="!!busy || !st?.connected || !edits[p.id].caption.trim()"
              @click="send(p)"
            >{{ busy === `send-${p.id}` ? 'กำลังส่ง…' : p.status === 'FAILED' ? '↻ ลองส่งใหม่' : '🚀 ส่งเข้า TikTok' }}</button>
            <button :class="studio ? 'btn-primary text-sm' : 'btn-outline text-sm'" :disabled="!!busy" @click="markPosted(p, true)">{{ studio ? '✓ โพสต์/ตั้งเวลาแล้ว' : '✓ มีใน TikTok แล้ว' }}</button>
            <button class="text-sm text-gray-500 hover:underline ml-auto" :disabled="!!busy" @click="skip(p, p.status !== 'SKIPPED')">{{ p.status === 'SKIPPED' ? 'เลิกข้าม' : 'ข้ามคลิปนี้' }}</button>
          </template>
          <button v-if="p.tiktokState === 'MANUAL'" class="text-sm text-gray-500 hover:underline ml-auto" :disabled="!!busy" @click="markPosted(p, false)">ยกเลิก (ยังไม่มีใน TikTok)</button>
        </div>
      </section>
    </div>
  </div>
</template>
