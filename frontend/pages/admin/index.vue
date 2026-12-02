<script setup lang="ts">
definePageMeta({ layout: 'admin', middleware: ['auth', 'admin'] });
const api = useApi();
const { data } = await useAsyncData('admin-dashboard', () => api.get<any>('/api/admin/dashboard'));
// รายงานรายสัปดาห์ (จันทร์–อาทิตย์) — ทุกเช้าวันจันทร์ส่งสรุปเข้ากระดิ่งด้วย
const { data: weekly } = await useAsyncData('admin-weekly', () => api.get<any>('/api/admin/weekly'));
const num = (x: number | null) => (x == null ? '—' : x.toLocaleString('th-TH'));
const delta = (x: number | null) => (x == null ? '' : `${x >= 0 ? '+' : ''}${x.toLocaleString('th-TH')}`);
const wk = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' });

useSeoMeta({ title: 'Dashboard', robots: 'noindex' });
</script>

<template>
  <div>
    <h1 class="text-3xl font-bold mb-6">📊 Dashboard</h1>

    <!-- Stats -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
      <div class="card p-4">
        <p class="text-sm text-gray-500">ผู้ใช้</p>
        <p class="text-3xl font-bold text-brand-600">{{ data?.stats.users || 0 }}</p>
      </div>
      <div class="card p-4">
        <p class="text-sm text-gray-500">หนัง</p>
        <p class="text-3xl font-bold text-brand-600">{{ data?.stats.movies || 0 }}</p>
      </div>
      <div class="card p-4">
        <p class="text-sm text-gray-500">รีวิว</p>
        <p class="text-3xl font-bold text-brand-600">{{ data?.stats.reviews || 0 }}</p>
      </div>
      <div class="card p-4">
        <p class="text-sm text-gray-500">คอมเมนต์</p>
        <p class="text-3xl font-bold text-brand-600">{{ data?.stats.comments || 0 }}</p>
      </div>
    </div>

    <!-- รายงานรายสัปดาห์ -->
    <section id="weekly" class="card p-4 mb-8 scroll-mt-20">
      <h2 class="font-bold mb-1">📈 รายงานรายสัปดาห์</h2>
      <p class="text-xs text-gray-500 mb-3">จันทร์–อาทิตย์ · ทุกเช้าวันจันทร์ 09:00 ส่งสรุปสัปดาห์ที่แล้วเข้ากระดิ่ง · หน้าใน sitemap เริ่มนับตั้งแต่รายงานครั้งแรก</p>
      <div class="overflow-x-auto">
        <table class="w-full text-sm whitespace-nowrap">
          <thead class="text-gray-500 text-left">
            <tr class="border-b">
              <th class="py-2 pr-4 font-medium">สัปดาห์</th>
              <th class="py-2 pr-4 font-medium text-right">หนังใหม่</th>
              <th class="py-2 pr-4 font-medium text-right">ซีรีส์ใหม่</th>
              <th class="py-2 pr-4 font-medium text-right">เรื่องย่อ AI แปล</th>
              <th class="py-2 pr-4 font-medium text-right">รีวิวจากผู้ใช้</th>
              <th class="py-2 font-medium text-right">หน้าใน sitemap</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in weekly?.rows" :key="r.weekStart" class="border-b last:border-0" :class="r.current && 'bg-brand-50/50'">
              <td class="py-2 pr-4">{{ wk(r.weekStart) }} – {{ wk(r.weekEnd) }}<span v-if="r.current" class="text-xs text-gray-500"> (สัปดาห์นี้)</span></td>
              <td class="py-2 pr-4 text-right">{{ num(r.newMovies) }}</td>
              <td class="py-2 pr-4 text-right">{{ num(r.newSeries) }}</td>
              <td class="py-2 pr-4 text-right">{{ num(r.aiOverviews) }}</td>
              <td class="py-2 pr-4 text-right">{{ num(r.reviews) }}</td>
              <td class="py-2 text-right">
                {{ num(r.sitemap) }}
                <span v-if="r.sitemapDelta != null" class="text-xs" :class="r.sitemapDelta >= 0 ? 'text-emerald-600' : 'text-red-600'">{{ delta(r.sitemapDelta) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <div class="grid md:grid-cols-2 gap-6">
      <section class="card p-4">
        <h2 class="font-bold mb-3">🔥 หนังยอดนิยม</h2>
        <ul class="space-y-2">
          <li v-for="m in data?.topMovies" :key="m.id" class="flex justify-between text-sm">
            <NuxtLink :to="mediaPath(m)" class="hover:text-brand-600">{{ m.title }}</NuxtLink>
            <span class="text-gray-500">⭐ {{ m.averageRating?.toFixed(1) }} · {{ m.reviewCount }} รีวิว</span>
          </li>
        </ul>
      </section>

      <section class="card p-4">
        <h2 class="font-bold mb-3">📝 รีวิวล่าสุด</h2>
        <ul class="space-y-2">
          <li v-for="r in data?.recentReviews" :key="r.id" class="text-sm">
            <span class="font-medium">{{ r.user.displayName }}</span>
            รีวิว <NuxtLink :to="mediaPath(r.movie)" class="text-brand-600">{{ r.movie.title }}</NuxtLink>
            ({{ r.rating }}/10)
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
