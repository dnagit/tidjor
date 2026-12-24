<script setup lang="ts">
// สร้างโพสต์สำหรับ Facebook / LINE / Pantip — ข้อความ + รูปปก + ลิงก์ (มี UTM ดูยอดคนเข้าใน Analytics ได้)
// ระบบไม่โพสต์แทน: กดคัดลอกข้อความ / ดาวน์โหลดรูป แล้วไปโพสต์เอง
definePageMeta({ layout: 'admin', middleware: ['auth', 'admin'] });
const api = useApi();
const config = useRuntimeConfig();

const PLATFORMS = [
  { key: 'facebook', label: 'Facebook', hint: 'ข้อความ + แฮชแท็ก แนบรูปปก' },
  { key: 'line', label: 'LINE OA', hint: 'สั้น 5 เรื่อง ไม่มีแฮชแท็ก' },
  { key: 'pantip', label: 'Pantip', hint: 'กระทู้ยาว 15 เรื่อง ลิงก์ท้ายกระทู้ ชวนคุย' },
] as const;
const auth = useAuthStore();
const route = useRoute();
const platform = ref<'facebook' | 'line' | 'pantip' | 'tiktok'>(route.query.tab === 'tiktok' && auth.isAdmin ? 'tiktok' : 'facebook');

const { data, pending, refresh } = await useAsyncData(
  'admin-social',
  () => (platform.value === 'tiktok' ? Promise.resolve({ posts: [] }) : api.get<{ posts: any[] }>(`/api/social/posts?platform=${platform.value}`)),
  { watch: [platform] },
);
const posts = computed(() => data.value?.posts || []);
const texts = reactive<Record<string, string>>({});
watch(posts, (list) => { for (const p of list) texts[p.kind] = p.text; }, { immediate: true });

const copied = ref('');
async function copy(kind: string) {
  try {
    await navigator.clipboard.writeText(texts[kind] || '');
    copied.value = kind;
    setTimeout(() => { if (copied.value === kind) copied.value = ''; }, 2000);
  } catch {
    copied.value = '';
  }
}
const imgUrl = (p: any, download = false) => `${config.public.apiBase}${p.image}${download ? '&download=1' : ''}`;

useSeoMeta({ title: 'สร้างโพสต์', robots: 'noindex' });
</script>

<template>
  <div>
    <h1 class="text-3xl font-bold mb-2">📣 สร้างโพสต์</h1>
    <p class="text-sm text-gray-600 mb-6 max-w-3xl">
      ข้อความและรูปปกอัปเดตตามข้อมูลวันนี้ · แก้ข้อความได้ก่อนคัดลอก · ลิงก์มี UTM แยกตามช่องทาง (ดูยอดคนเข้าได้ใน Google Analytics)
      · Facebook / LINE / Pantip: ระบบไม่โพสต์แทน กดคัดลอกแล้วไปวางเองได้เลย
    </p>

    <div class="flex flex-wrap gap-2 mb-6">
      <button
        v-for="p in PLATFORMS"
        :key="p.key"
        class="btn-outline text-sm"
        :class="platform === p.key && 'bg-brand-50 border-brand-300'"
        :aria-pressed="platform === p.key"
        @click="platform = p.key"
      >{{ p.label }}</button>
      <button
        v-if="auth.isAdmin"
        class="btn-outline text-sm"
        :class="platform === 'tiktok' && 'bg-brand-50 border-brand-300'"
        :aria-pressed="platform === 'tiktok'"
        @click="platform = 'tiktok'"
      >TikTok</button>
      <span class="text-sm text-gray-500 self-center">{{ platform === 'tiktok' ? 'คลิปที่ทำเองจาก Google Drive · AI เขียนแคปชัน + แฮชแท็ก · โพสต์ผ่าน TikTok Studio' : PLATFORMS.find((p) => p.key === platform)?.hint }}</span>
      <button v-if="platform !== 'tiktok'" class="text-sm text-brand-600 hover:underline ml-auto" @click="refresh()">↻ โหลดใหม่</button>
    </div>

    <TiktokPanel v-if="platform === 'tiktok'" />

    <p v-else-if="pending" class="text-gray-500">กำลังสร้างโพสต์…</p>

    <div v-if="platform !== 'tiktok'" class="grid gap-6 lg:grid-cols-2">
      <section v-for="p in posts" :key="p.kind" class="card p-4">
        <div class="flex items-center justify-between mb-3">
          <h2 class="font-bold">{{ p.label }}</h2>
          <span v-if="p.count != null" class="text-xs text-gray-500">{{ p.count }} เรื่อง</span>
        </div>
        <p v-if="p.error" class="text-sm text-red-600">สร้างไม่สำเร็จ: {{ p.error }}</p>
        <template v-else>
          <div class="flex gap-4 items-start">
            <a :href="imgUrl(p)" target="_blank" rel="noopener" class="shrink-0">
              <img :src="imgUrl(p)" alt="รูปปก" class="w-32 h-32 object-cover rounded border bg-gray-100" loading="lazy" />
            </a>
            <textarea v-model="texts[p.kind]" rows="9" class="input text-sm flex-1 font-mono leading-relaxed" />
          </div>
          <div class="flex flex-wrap gap-2 mt-3">
            <button class="btn-primary text-sm" @click="copy(p.kind)">{{ copied === p.kind ? '✓ คัดลอกแล้ว' : '📋 คัดลอกข้อความ' }}</button>
            <a :href="imgUrl(p, true)" class="btn-outline text-sm">⬇️ ดาวน์โหลดรูป</a>
            <a :href="p.link" target="_blank" rel="noopener" class="btn-outline text-sm">🔗 เปิดลิงก์</a>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>
