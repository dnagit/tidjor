<script setup lang="ts">
// แถวคลิปแบบปัดได้ (หน้าหนัง / ข่าว / หน้าแรก)
defineProps<{ clips: any[]; title?: string; showMovie?: boolean; more?: boolean }>();
</script>

<template>
  <section v-if="clips?.length">
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-xl md:text-2xl font-bold flex items-center gap-2"><Icon name="play" class="w-6 h-6 text-brand-500" />{{ title || 'คลิปจากติดจอ' }}</h2>
      <NuxtLink v-if="more" to="/clips" class="text-sm text-brand-600 font-medium hover:underline">ดูทั้งหมด</NuxtLink>
    </div>
    <div class="-mx-4 px-4 flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-4 pb-2 scrollbar-none">
      <ClipCard v-for="c in clips" :key="c.id" :clip="c" :show-movie="showMovie" class="w-[40%] sm:w-[28%] md:w-[20%] lg:w-[16%] shrink-0 snap-start" />
    </div>
  </section>
</template>

<style scoped>
.scrollbar-none { scrollbar-width: none; }
.scrollbar-none::-webkit-scrollbar { display: none; }
</style>
