<script setup lang="ts">
const config = useRuntimeConfig();
const { data } = await useFetch<{ items: any[] }>('/api/reviews/feed', {
  baseURL: config.public.apiBase,
  query: { limit: 30 },
});
useSeoMeta({
  title: 'รีวิวล่าสุด',
  description: 'รีวิวหนังล่าสุดจากชาวติดจอ',
});
</script>

<template>
  <div class="max-w-4xl mx-auto px-4 py-8">
    <h1 class="text-3xl font-bold mb-6">📝 รีวิวล่าสุด</h1>
    <div class="space-y-4">
      <article v-for="r in data?.items" :key="r.id" class="card p-4">
        <div class="flex gap-4">
          <NuxtLink :to="mediaPath(r.movie)" class="shrink-0">
            <img v-if="r.movie.posterUrl" :src="tmdbImg(r.movie.posterUrl, 'w185')" width="80" height="112" loading="lazy" alt="" class="w-20 h-28 object-cover rounded" />
            <NoImage v-else class="w-20 h-28 rounded" />
          </NuxtLink>
          <div class="flex-1 min-w-0">
            <NuxtLink :to="mediaPath(r.movie)" class="font-bold hover:text-brand-600">
              {{ r.movie.titleTh || r.movie.title }}
            </NuxtLink>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm mt-1">
              <span class="inline-flex items-center gap-0.5 rounded-md bg-brand-50 px-1.5 py-0.5 text-xs font-bold text-brand-700 whitespace-nowrap">★ {{ r.rating }}<span class="font-normal text-gray-500">/10</span></span>
              <span class="text-gray-500">โดย {{ r.user.displayName }} · {{ new Date(r.createdAt).toLocaleDateString('th-TH') }}</span>
              <AiBadge v-if="r.user.isBot" />
            </div>
            <SpoilerNote v-if="r.hasSpoiler" />
            <p v-else class="text-gray-700 mt-2 whitespace-pre-line line-clamp-4 break-words">{{ r.content }}</p>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
