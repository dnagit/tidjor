<script setup lang="ts">
const config = useRuntimeConfig();
const page = ref(1);
const { data } = await useFetch<{ items: any[]; totalPages: number; total: number }>('/api/clips', {
  baseURL: config.public.apiBase,
  query: computed(() => ({ page: page.value, limit: 24 })),
});
useSeoMeta({
  title: 'คลิปรีวิวหนังและซีรีส์สั้น ๆ',
  description: 'รวมคลิปสั้นจากติดจอ รีวิวหนังและซีรีส์ เกร็ดหนังที่คุณอาจพลาด ข่าวหนังใหม่ ดูจบในนาทีเดียว',
  ogTitle: 'คลิปจากติดจอ',
});
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 py-6 md:py-8">
    <div class="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div>
        <h1 class="text-2xl md:text-3xl font-bold flex items-center gap-2"><Icon name="play" class="w-7 h-7 text-brand-500" />คลิปจากติดจอ</h1>
        <p class="text-gray-600 mt-1">รีวิวสั้น เกร็ดหนัง และข่าวหนังใหม่ ดูจบในนาทีเดียว</p>
      </div>
      <a :href="config.public.tiktokUrl" target="_blank" rel="noopener" class="btn bg-ink text-white hover:bg-black text-sm" @click="track('follow_click', { platform: 'tiktok', from: 'clips_page' })">
        ติดตามบน TikTok
      </a>
    </div>

    <div v-if="data?.items?.length" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-4">
      <ClipCard v-for="c in data.items" :key="c.id" :clip="c" show-movie />
    </div>
    <p v-else class="text-gray-500 py-10 text-center">ยังไม่มีคลิป</p>

    <div v-if="(data?.totalPages || 0) > 1" class="flex justify-center items-center gap-3 mt-8">
      <button class="btn-outline text-sm" :disabled="page <= 1" @click="page--">← ก่อนหน้า</button>
      <span class="text-sm text-gray-600">{{ page }} / {{ data?.totalPages }}</span>
      <button class="btn-outline text-sm" :disabled="page >= (data?.totalPages || 1)" @click="page++">ถัดไป →</button>
    </div>
  </div>
</template>
