<script setup lang="ts">
defineProps<{
  movie: {
    slug: string;
    title: string;
    titleTh?: string;
    posterUrl?: string;
    averageRating?: number;
    ratingCount?: number;
    likePercent?: number | null;
    likeCount?: number;
    releaseDate?: string;
    mediaType?: 'movie' | 'tv';
    numberOfSeasons?: number;
    genres?: { nameTh: string; slug: string }[];
  };
}>();
</script>

<template>
  <NuxtLink :to="mediaPath(movie)" class="card block h-full overflow-hidden hover:shadow-md transition group">
    <div class="aspect-[2/3] bg-gray-100 overflow-hidden relative">
      <span v-if="movie.mediaType === 'tv'" class="absolute top-2 left-2 z-10 text-xs font-medium bg-ink/80 text-white rounded px-1.5 py-0.5">
        ซีรีส์{{ movie.numberOfSeasons ? ` · ${movie.numberOfSeasons} ซีซั่น` : '' }}
      </span>
      <img
        v-if="movie.posterUrl"
        :src="tmdbImg(movie.posterUrl, 'w342')"
        :srcset="tmdbSrcset(movie.posterUrl, [185, 342, 500])"
        sizes="(min-width: 1024px) 16vw, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw"
        width="342"
        height="513"
        :alt="movie.titleTh || movie.title"
        class="w-full h-full object-cover group-hover:scale-105 transition"
        loading="lazy"
      />
      <NoImage v-else class="w-full h-full" />
    </div>
    <div class="p-3">
      <h3 class="font-semibold line-clamp-2 leading-tight">
        {{ movie.titleTh || movie.title }}
      </h3>
      <div class="flex items-center justify-between mt-2 text-sm">
        <!-- คะแนน 2 แบบ: ดาวเฉลี่ย /10 + % ผู้ชม (ผู้ใช้จริง) ที่ให้ 7 ขึ้นไป -->
        <span class="flex items-center gap-3 font-semibold">
          <span v-if="movie.averageRating" class="flex items-center gap-1 text-brand-700" :title="`คะแนนเฉลี่ย ${movie.averageRating.toFixed(1)}/10`">
            <Icon name="star" filled class="w-4 h-4 text-brand-500" />{{ movie.averageRating.toFixed(1) }}
          </span>
          <span v-if="movie.likePercent != null" class="flex items-center gap-1" :class="movie.likePercent >= 60 ? 'text-green-700' : 'text-gray-600'" :title="`ผู้ชม ${movie.likePercent}% ชอบเรื่องนี้ (ให้ 7/10 ขึ้นไป) จาก ${movie.likeCount} คน`">
            <Icon name="thumb" :filled="movie.likePercent >= 60" class="w-4 h-4" />{{ movie.likePercent }}%
          </span>
        </span>
        <span v-if="movie.releaseDate" class="text-gray-500 text-xs">
          {{ new Date(movie.releaseDate).getFullYear() }}
        </span>
      </div>
    </div>
  </NuxtLink>
</template>
