<script setup lang="ts">
const route = useRoute();
const config = useRuntimeConfig();
const auth = useAuthStore();

const { data, error } = await useFetch<any>(`/api/users/profile/${encodeURIComponent(String(route.params.username))}`, {
  baseURL: config.public.apiBase,
});

if (error.value && error.value.statusCode !== 404) throw createError({ statusCode: 503 });
if (!data.value) throw createError({ statusCode: 404 });

const u = data.value.user;
const stats = data.value.stats;
const isMe = computed(() => !!auth.user && auth.user.id === u.id);
const thaiDate = (d: string) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
const joined = new Date(u.createdAt).toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });

useSeoMeta({
  title: `${u.displayName} (@${u.username})`,
  description: u.bio || `รีวิวหนังและซีรีส์โดย ${u.displayName} บนติดจอ`,
  ogTitle: `${u.displayName} - ติดจอ`,
  ogDescription: u.bio || `รีวิวหนังและซีรีส์โดย ${u.displayName} บนติดจอ`,
  // ยังไม่มีรีวิว = หน้าว่าง → ไม่ให้ Google เก็บ
  robots: data.value.reviews.length ? 'index, follow' : 'noindex, follow',
});
</script>

<template>
  <div>
    <section class="bg-ink text-white">
      <div class="max-w-4xl mx-auto px-4 py-8 md:py-10 flex items-start gap-4 md:gap-6">
        <img v-if="u.avatarUrl" :src="u.avatarUrl" :alt="u.displayName" width="112" height="112" class="w-20 h-20 md:w-28 md:h-28 rounded-full object-cover shrink-0 ring-2 ring-white/15" />
        <div v-else class="w-20 h-20 md:w-28 md:h-28 rounded-full bg-brand-500 text-ink flex items-center justify-center text-3xl md:text-4xl font-bold shrink-0">
          {{ u.displayName?.[0]?.toUpperCase() }}
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 class="text-2xl md:text-3xl font-bold leading-tight break-words min-w-0">{{ u.displayName }}</h1>
            <AiBadge v-if="u.isBot" />
          </div>
          <p class="text-white/60 text-sm mt-1 break-all">@{{ u.username }} · เข้าร่วม {{ joined }}</p>
          <p v-if="u.bio" class="mt-3 text-white/85 leading-relaxed break-words">{{ u.bio }}</p>
          <dl class="flex flex-wrap gap-x-6 gap-y-2 mt-4 text-sm">
            <div class="flex items-baseline gap-1.5"><dd class="text-lg font-bold">{{ stats.reviews.toLocaleString('th-TH') }}</dd><dt class="text-white/60">รีวิว</dt></div>
            <div class="flex items-baseline gap-1.5"><dd class="text-lg font-bold">{{ stats.ratings.toLocaleString('th-TH') }}</dd><dt class="text-white/60">เรื่องที่ให้คะแนน</dt></div>
            <div v-if="stats.ratings" class="flex items-baseline gap-1.5"><dd class="text-lg font-bold text-brand-400">★ {{ stats.average.toFixed(1) }}</dd><dt class="text-white/60">คะแนนเฉลี่ยที่ให้</dt></div>
            <div v-if="stats.comments" class="flex items-baseline gap-1.5"><dd class="text-lg font-bold">{{ stats.comments.toLocaleString('th-TH') }}</dd><dt class="text-white/60">คอมเมนต์</dt></div>
          </dl>
          <div v-if="isMe" class="flex flex-wrap gap-2 mt-5">
            <NuxtLink to="/watchlist" class="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-400 transition"><Icon name="bookmark" class="w-4 h-4" />Watchlist</NuxtLink>
            <NuxtLink to="/account" class="inline-flex items-center gap-1.5 rounded-lg border border-white/25 px-4 py-2 text-sm font-semibold hover:bg-white/10 transition"><Icon name="settings" class="w-4 h-4" />ตั้งค่าบัญชี</NuxtLink>
          </div>
        </div>
      </div>
    </section>

    <div class="max-w-4xl mx-auto px-4 py-8">
      <h2 class="text-xl font-bold mb-4">{{ isMe ? 'รีวิวของฉัน' : `รีวิวของ ${u.displayName}` }}</h2>
      <div v-if="data.reviews.length" class="space-y-3 md:space-y-4">
        <div v-for="r in data.reviews" :key="r.id" class="card p-3 md:p-4 flex gap-3 md:gap-4">
          <NuxtLink :to="mediaPath(r.movie)" class="shrink-0">
            <img v-if="r.movie.posterUrl" :src="tmdbImg(r.movie.posterUrl, 'w185')" width="80" height="120" loading="lazy" alt="" class="w-16 h-24 md:w-20 md:h-[120px] object-cover rounded-lg" />
            <NoImage v-else class="w-16 h-24 md:w-20 md:h-[120px] rounded-lg" />
          </NuxtLink>
          <div class="flex-1 min-w-0">
            <NuxtLink :to="mediaPath(r.movie)" class="font-semibold hover:text-brand-600 block truncate">
              {{ r.movie.titleTh || r.movie.title }}
            </NuxtLink>
            <div class="flex flex-wrap items-center gap-2 mt-1">
              <span class="inline-flex items-center gap-0.5 rounded-md bg-brand-50 px-1.5 py-0.5 text-xs font-bold text-brand-700 whitespace-nowrap">★ {{ r.rating }}<span class="font-normal text-gray-500">/10</span></span>
              <span class="text-xs text-gray-500">{{ thaiDate(r.createdAt) }}</span>
            </div>
            <p v-if="r.hasSpoiler" class="text-sm text-gray-500 mt-2 italic">รีวิวนี้มีสปอยล์ เปิดอ่านในหน้าเรื่อง</p>
            <p v-else class="text-sm text-gray-700 mt-2 line-clamp-3 break-words">{{ r.content }}</p>
          </div>
        </div>
        <p v-if="stats.reviews > data.reviews.length" class="text-center text-sm text-gray-500 pt-2">แสดง {{ data.reviews.length }} รีวิวล่าสุด จากทั้งหมด {{ stats.reviews.toLocaleString('th-TH') }}</p>
      </div>
      <div v-else class="card px-6 py-12 text-center">
        <span class="mx-auto w-14 h-14 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center"><Icon name="pen" class="w-7 h-7" /></span>
        <p class="mt-3 font-semibold">{{ isMe ? 'คุณยังไม่ได้เขียนรีวิว' : 'ยังไม่มีรีวิว' }}</p>
        <template v-if="isMe">
          <p class="text-sm text-gray-600 mt-1">เลือกเรื่องที่ดูแล้ว แล้วบอกคนอื่นว่าคุณคิดยังไง</p>
          <NuxtLink to="/movies?sort=popularity" class="btn-primary text-sm mt-4">เลือกเรื่องมารีวิว</NuxtLink>
        </template>
      </div>
    </div>
  </div>
</template>
