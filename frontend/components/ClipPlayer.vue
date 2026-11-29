<script setup lang="ts">
// popup เล่นคลิป — วางไว้ใน layout ครั้งเดียว
const { current, close } = useClipPlayer();
const config = useRuntimeConfig();
watch(current, (v) => { if (import.meta.client) document.body.style.overflow = v ? 'hidden' : ''; });
</script>

<template>
  <Teleport to="body">
    <div v-if="current" class="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-3" @click.self="close" @keydown.esc="close">
      <div class="w-full max-w-[380px] max-h-full flex flex-col">
        <div class="flex items-center justify-between gap-3 mb-2 text-white">
          <p class="text-sm font-medium line-clamp-1">{{ current.title }}</p>
          <button type="button" class="p-1.5 text-white/80 hover:text-white shrink-0" aria-label="ปิด" @click="close"><Icon name="x" class="w-6 h-6" /></button>
        </div>
        <div class="relative w-full rounded-xl overflow-hidden bg-black" :class="current.platform === 'tiktok' ? 'aspect-[9/16] max-h-[78vh]' : 'aspect-[9/16] max-h-[78vh]'">
          <iframe :src="clipEmbedUrl(current)" :title="current.title" class="absolute inset-0 w-full h-full"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write" allowfullscreen />
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 mt-3">
          <NuxtLink v-if="current.movie" :to="mediaPath(current.movie)" class="text-sm text-brand-300 hover:underline" @click="close">
            ดูหน้า {{ current.movie.titleTh || current.movie.title }} →
          </NuxtLink>
          <a :href="current.platform === 'tiktok' ? config.public.tiktokUrl : current.url" target="_blank" rel="noopener"
            class="ml-auto rounded-lg bg-white text-ink text-sm font-semibold px-3 py-1.5 hover:bg-gray-100"
            @click="track('follow_click', { platform: current.platform })">
            {{ current.platform === 'tiktok' ? 'ติดตามบน TikTok' : 'ดูบน YouTube' }}
          </a>
        </div>
      </div>
    </div>
  </Teleport>
</template>
