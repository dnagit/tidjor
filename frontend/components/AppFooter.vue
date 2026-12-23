<script setup lang="ts">
import { calendarPath, monthKey, thaiMonth } from '~/utils/calendar';
const { reset } = useConsent();
const config = useRuntimeConfig();

// ลิงก์โซเชียลของแบรนด์: TikTok + NUXT_PUBLIC_SOCIAL_LINKS (Facebook / YouTube ฯลฯ)
const links = [config.public.tiktokUrl, ...String(config.public.socialLinks || '').split(',')]
  .map((s) => s.trim()).filter(Boolean);
const SOCIAL = [
  { key: 'tiktok', label: 'TikTok', test: /tiktok\.com/, path: 'M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48z' },
  { key: 'facebook', label: 'Facebook', test: /facebook\.com|fb\.com/, path: 'M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.33-.04-1.57-.14-2.88-.14C11.9 2 10 3.66 10 6.7v2.8H7v4h3V22h4z' },
  { key: 'youtube', label: 'YouTube', test: /youtube\.com|youtu\.be/, path: 'M21.58 7.19a2.5 2.5 0 0 0-1.76-1.77C18.26 5 12 5 12 5s-6.26 0-7.82.42a2.5 2.5 0 0 0-1.76 1.77C2 8.75 2 12 2 12s0 3.25.42 4.81a2.5 2.5 0 0 0 1.76 1.77C5.74 19 12 19 12 19s6.26 0 7.82-.42a2.5 2.5 0 0 0 1.76-1.77C22 15.25 22 12 22 12s0-3.25-.42-4.81zM10 15V9l5.2 3z' },
];
const socials = SOCIAL.map((s) => ({ ...s, href: links.find((l) => s.test.test(l)) })).filter((s) => s.href);

const COLUMNS = [
  {
    title: 'สำรวจ',
    links: [
      { to: '/movies?type=movie', label: 'หนัง' },
      { to: '/series', label: 'ซีรีส์' },
      { to: '/upcoming', label: 'เข้าฉายเร็ว ๆ นี้' },
      { to: '/schedule', label: 'ซีรีส์ออนวันนี้' },
      { to: calendarPath('series', monthKey(0)), label: `ซีรีส์ใหม่${thaiMonth(monthKey(0)).replace(/ \d+$/, '')}` },
      { to: calendarPath('movies', monthKey(0)), label: `หนังเข้าโรง${thaiMonth(monthKey(0)).replace(/ \d+$/, '')}` },
      { to: '/movies?sort=popularity', label: 'ยอดนิยม' },
    ],
  },
  {
    title: 'อ่าน & ดู',
    links: [
      { to: '/news', label: 'ข่าวหนังและซีรีส์' },
      { to: '/lists', label: 'ลิสต์แนะนำ' },
      { to: '/clips', label: 'คลิปจากติดจอ' },
      { to: '/reviews', label: 'รีวิวล่าสุด' },
    ],
  },
];
const year = new Date().getFullYear();
</script>

<template>
  <footer class="bg-ink text-white/70 mt-12">
    <div class="max-w-7xl mx-auto px-4 pt-10 pb-6 md:pt-14">
      <div class="grid grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr_1fr] gap-x-6 gap-y-8">
        <!-- แบรนด์ -->
        <div class="col-span-2 md:col-span-1">
          <NuxtLink to="/" class="inline-flex items-center gap-3">
            <span class="bg-white rounded-xl p-1.5 inline-flex">
              <img src="/logo-mark.webp" width="300" height="287" alt="ติดจอ" class="w-12 h-12 object-contain" loading="lazy" />
            </span>
            <span>
              <span class="block font-display text-xl font-bold text-white leading-none">ติดจอ</span>
              <span class="block text-xs text-white/50 mt-1">Tid Jor</span>
            </span>
          </NuxtLink>
          <p class="text-sm mt-4 leading-relaxed max-w-xs">
            รีวิวหนังและซีรีส์โดยคนไทย เพื่อคนไทย — ให้คะแนน บอกว่าดูได้ที่ไหน และอัปเดตเรื่องใหม่ทุกวัน
          </p>
          <div v-if="socials.length" class="flex gap-2 mt-5">
            <a
              v-for="s in socials" :key="s.key" :href="s.href" target="_blank" rel="noopener"
              :aria-label="`ติดจอบน ${s.label}`" :title="s.label"
              class="w-10 h-10 rounded-full bg-white/10 hover:bg-brand-500 hover:text-ink text-white flex items-center justify-center transition"
              @click="track('follow_click', { platform: s.key, from: 'footer' })"
            >
              <svg viewBox="0 0 24 24" class="w-5 h-5" fill="currentColor" aria-hidden="true"><path :d="s.path" /></svg>
            </a>
          </div>
        </div>

        <!-- ลิงก์ -->
        <nav v-for="col in COLUMNS" :key="col.title" :aria-label="col.title">
          <p class="text-white font-semibold text-sm mb-3">{{ col.title }}</p>
          <ul class="space-y-2.5 text-sm">
            <li v-for="l in col.links" :key="l.to">
              <NuxtLink :to="l.to" class="hover:text-brand-400 transition">{{ l.label }}</NuxtLink>
            </li>
          </ul>
        </nav>

        <div>
          <p class="text-white font-semibold text-sm mb-3">เกี่ยวกับ</p>
          <ul class="space-y-2.5 text-sm">
            <li><NuxtLink to="/privacy" class="hover:text-brand-400 transition">นโยบายความเป็นส่วนตัว</NuxtLink></li>
            <li><NuxtLink to="/terms" class="hover:text-brand-400 transition">ข้อตกลงการใช้งาน</NuxtLink></li>
            <li><button type="button" class="hover:text-brand-400 transition" @click="reset()">ตั้งค่าคุกกี้</button></li>
            <li><NuxtLink to="/contact" class="hover:text-brand-400 transition">ติดต่อเรา</NuxtLink></li>
            <li><NuxtLink to="/advertise" class="hover:text-brand-400 transition">ติดต่อโฆษณา</NuxtLink></li>
            <li><NuxtLink to="/auth/register" class="hover:text-brand-400 transition">สมัครสมาชิก</NuxtLink></li>
          </ul>
        </div>
      </div>

      <div class="border-t border-white/10 mt-10 pt-5 flex flex-col md:flex-row md:items-center md:justify-between gap-2 text-xs text-white/40">
        <p>© {{ year }} ติดจอ (Tid Jor) · สงวนลิขสิทธิ์</p>
        <p>ข้อมูลหนังและภาพจาก TMDB · ข้อมูลดูได้ที่ไหนจาก JustWatch · บางเนื้อหาเรียบเรียงโดย AI มีป้ายกำกับ</p>
      </div>
    </div>
  </footer>
</template>
