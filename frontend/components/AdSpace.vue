<script setup lang="ts">
// แถบชวนลงโฆษณา (ยังไม่มีโฆษณาจริง) → /advertise   · from = ตำแหน่ง (ดูใน GA ว่าจุดไหนมีคนกด)
defineProps<{ from: string }>();
</script>

<template>
  <aside class="max-w-7xl mx-auto px-4 py-4 md:py-6" aria-label="พื้นที่โฆษณา">
    <NuxtLink to="/advertise"
      class="group flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl2 border border-dashed border-brand-300 bg-brand-50 px-4 py-4 md:px-6 hover:border-brand-500 transition"
      @click="track('ads_space_click', { from })">
      <Icon name="megaphone" class="w-7 h-7 text-brand-600" />
      <span class="flex-1 min-w-[11rem]">
        <span class="block font-bold text-ink leading-snug">พื้นที่โฆษณา</span>
        <span class="block text-sm text-gray-600">ลงโฆษณากับติดจอ ให้คนรักหนังและซีรีส์เห็นแบรนด์ของคุณ</span>
      </span>
      <span class="inline-flex items-center gap-1 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white whitespace-nowrap">
        ติดต่อโฆษณา<Icon name="chevron" class="w-4 h-4" />
      </span>
    </NuxtLink>
  </aside>
</template>
