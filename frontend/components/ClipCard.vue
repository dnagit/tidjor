<script setup lang="ts">
const props = defineProps<{ clip: any; showMovie?: boolean }>();
const { play } = useClipPlayer();
const config = useRuntimeConfig();
const thumb = computed(() => clipThumb(props.clip, config.public.apiBase));
</script>

<template>
  <div class="min-w-0">
    <!-- ลิงก์ไปหน้าคลิป (ให้ Google เจอ) แต่กดแล้วเล่นใน popup เหมือนเดิม -->
    <a :href="`/clips/${clip.id}`" class="relative block w-full aspect-[9/16] rounded-xl overflow-hidden bg-ink group text-left" :aria-label="`เล่นคลิป ${clip.title}`" @click.prevent="play(clip)">
      <img v-if="thumb" :src="thumb" :alt="clip.title" loading="lazy" class="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-300" />
      <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
      <span class="absolute top-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">{{ clip.platform === 'tiktok' ? 'TikTok' : 'YouTube' }}</span>
      <span class="absolute inset-0 flex items-center justify-center">
        <span class="w-12 h-12 rounded-full bg-white/90 text-ink flex items-center justify-center shadow-lg group-hover:scale-110 transition"><Icon name="play" filled class="w-5 h-5 ml-0.5" /></span>
      </span>
      <p class="absolute bottom-0 inset-x-0 p-2.5 text-white text-xs md:text-sm font-medium leading-snug line-clamp-3">{{ clip.title }}</p>
    </a>
    <NuxtLink v-if="showMovie && clip.movie" :to="mediaPath(clip.movie)" class="block text-xs text-gray-500 hover:text-brand-600 mt-1.5 truncate">
      {{ clip.movie.titleTh || clip.movie.title }}
    </NuxtLink>
  </div>
</template>
