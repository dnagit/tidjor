<script setup lang="ts">
// การ์ดหนัง/ซีรีส์: โปสเตอร์ → แถวคะแนน (สูงสุด 3 อัน บรรทัดเดียว) → ชื่อ (สูงเท่ากัน 2 บรรทัด) → ปี
const props = defineProps<{
  movie: {
    slug: string;
    title: string;
    titleTh?: string;
    posterUrl?: string;
    averageRating?: number;
    ratingCount?: number;
    likePercent?: number | null;
    likeCount?: number;
    tmdbRating?: number | null;
    tmdbVotes?: number | null;
    rtScore?: number | null;
    releaseDate?: string;
    mediaType?: 'movie' | 'tv';
    numberOfSeasons?: number;
    genres?: { nameTh: string; slug: string }[];
  };
}>();

type Score = { key: string; text: string; title: string };
const scores = computed(() => {
  const m = props.movie;
  const list: Score[] = [];
  if (m.averageRating && m.ratingCount !== 0) list.push({ key: 'star', text: m.averageRating.toFixed(1), title: `คะแนนติดจอ ${m.averageRating.toFixed(1)}/10` });
  if (m.likePercent != null) list.push({ key: 'like', text: `${m.likePercent}%`, title: `ผู้ชมติดจอ ${m.likePercent}% ชอบเรื่องนี้ (ให้ 7/10 ขึ้นไป) จาก ${m.likeCount} คน` });
  if (m.rtScore != null) list.push({ key: 'rt', text: `${m.rtScore}%`, title: `Rotten Tomatoes: นักวิจารณ์ ${m.rtScore}% ให้ความเห็นเชิงบวก` });
  if (showTmdb(m)) list.push({ key: 'tmdb', text: m.tmdbRating!.toFixed(1), title: `คะแนนผู้ชมทั่วโลกจาก TMDB ${m.tmdbRating!.toFixed(1)}/10 จาก ${m.tmdbVotes!.toLocaleString()} โหวต` });
  return list.slice(0, 3);
});
const year = computed(() => (props.movie.releaseDate ? new Date(props.movie.releaseDate).getFullYear() : ''));
</script>

<template>
  <NuxtLink :to="mediaPath(movie)" class="group flex flex-col h-full rounded-xl bg-white border border-gray-200/80 shadow-sm overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-brand-400 outline-none">
    <div class="aspect-[2/3] bg-gray-100 overflow-hidden relative">
      <span v-if="movie.mediaType === 'tv'" class="absolute top-2 left-2 z-10 text-[11px] font-medium bg-ink/80 backdrop-blur text-white rounded-md px-1.5 py-0.5">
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
        class="w-full h-full object-cover transition duration-300 group-hover:scale-105"
        loading="lazy"
      />
      <NoImage v-else class="w-full h-full" />
    </div>

    <div class="flex flex-col flex-1 px-3 pt-2.5 pb-3">
      <!-- คะแนน: บรรทัดเดียวเสมอ -->
      <div class="flex items-center gap-2.5 h-6 overflow-hidden text-[13px] font-bold tabular-nums whitespace-nowrap">
        <span v-for="s in scores" :key="s.key" class="flex items-center gap-1 shrink-0" :title="s.title">
          <Icon v-if="s.key === 'star'" name="star" filled class="w-4 h-4 text-brand-500" />
          <Icon v-else-if="s.key === 'like'" name="thumb" filled class="w-4 h-4" :class="movie.likePercent! >= 60 ? 'text-green-600' : 'text-gray-400'" />
          <span v-else-if="s.key === 'rt'" class="text-[9px] leading-none rounded px-1 py-[3px] bg-red-600 text-white">RT</span>
          <span v-else class="text-[9px] leading-none rounded px-1 py-[3px] bg-[#0d253f] text-[#90cea1]">TMDB</span>
          <span :class="s.key === 'star' ? 'text-gray-900' : s.key === 'like' ? 'text-green-700' : s.key === 'rt' ? 'text-red-700' : 'text-[#0d7da0]'">{{ s.text }}</span>
        </span>
        <span v-if="!scores.length" class="text-xs font-normal text-gray-400">ยังไม่มีคะแนน</span>
      </div>

      <h3 class="mt-1 font-semibold text-[15px] leading-snug line-clamp-2 min-h-[2.75em] text-gray-900 group-hover:text-brand-700 transition">
        {{ movie.titleTh || movie.title }}
      </h3>
      <p v-if="year" class="mt-auto pt-1 text-xs text-gray-500">{{ year }}</p>
    </div>
  </NuxtLink>
</template>
