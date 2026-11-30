// https://nuxt.com/docs/api/configuration/nuxt-config
const GOOGLE_FONTS = 'https://fonts.googleapis.com/css2?family=Bai+Jamjuree:wght@500;600;700&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap';

export default defineNuxtConfig({
  compatibilityDate: '2025-05-01',
  devtools: { enabled: true },
  ssr: true,

  devServer: {
    port: 3003,
  },

  modules: [
    '@nuxtjs/tailwindcss',
    '@pinia/nuxt',
    '@vueuse/nuxt',
  ],

  css: ['~/assets/css/main.css'],

  app: {
    head: {
      htmlAttrs: { lang: 'th' },
      titleTemplate: '%s | ติดจอ',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'theme-color', content: '#FFC107' },
      ],
      link: [
        // ไอคอนไฟล์เล็ก (เดิมใช้ logo.jpg 111 KB ซึ่งแย่งแบนด์วิดท์กับรูปแรกของหน้า)
        // โลโก้ "ติดจอ" ตัดเส้นแสงและ TID JOR ออกให้ตัวอักษรใหญ่เต็มกรอบ · ?v= เปลี่ยนเมื่อเปลี่ยนรูป ให้เบราว์เซอร์โหลดใหม่
        { rel: 'icon', type: 'image/x-icon', sizes: '16x16 32x32 48x48', href: '/favicon.ico?v=3' },
        { rel: 'icon', type: 'image/png', sizes: '96x96', href: '/favicon-96x96.png?v=3' },
        { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/favicon-192x192.png?v=3' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png?v=3' },
        { rel: 'preconnect', href: 'https://image.tmdb.org' },
        // ฟอนต์: โหลดแบบไม่บล็อกการแสดงผล (media=print แล้วสลับเป็น all เมื่อโหลดเสร็จ)
        // หน้าแสดงด้วยฟอนต์ระบบก่อน แล้วค่อยเปลี่ยนเป็นฟอนต์จริง — ไม่ต้องรอไฟล์จากอีกโดเมนก่อนวาดหน้า
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        { rel: 'preload', as: 'style', href: GOOGLE_FONTS },
        { rel: 'stylesheet', href: GOOGLE_FONTS, media: 'print', onload: "this.media='all'" },
      ],
    },
  },

  runtimeConfig: {
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE || 'http://localhost:4000',
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || 'http://localhost:3000',
      siteName: process.env.NUXT_PUBLIC_SITE_NAME || 'ติดจอ',
      gaId: process.env.NUXT_PUBLIC_GA_ID || '',
      // base64 ของอีเมลติดต่อ (ดู components/ContactEmail.vue) — ไม่ส่งอีเมลตรง ๆ ไปในหน้าเว็บ
      contactKey: Buffer.from(process.env.NUXT_PUBLIC_CONTACT_EMAIL || '').toString('base64'),
      // อีเมลติดต่อโฆษณา (base64) — เปลี่ยนได้ด้วย ADS_EMAIL ใน .env แล้ว build ใหม่
      adsKey: process.env.ADS_EMAIL ? Buffer.from(process.env.ADS_EMAIL).toString('base64') : 'c2hldnNoZW5rbzgwMEBnbWFpbC5jb20=',
      tiktokUrl: process.env.NUXT_PUBLIC_TIKTOK_URL || 'https://www.tiktok.com/@tidjor',
      // ลิงก์โซเชียลอื่น ๆ ของแบรนด์ (คั่นด้วย ,) — ใส่ใน Organization.sameAs ให้ Google รู้ว่าเป็นเจ้าเดียวกัน
      socialLinks: process.env.NUXT_PUBLIC_SOCIAL_LINKS || '',
    },
  },

  // หน้า admin ใช้ session ฝั่ง client (localStorage) → ปิด SSR กันหลุด login ตอน refresh
  routeRules: {
    // รูปที่อัปโหลด (เก็บเป็น path) — เว็บจริง nginx ส่งไปหลังบ้านเอง อันนี้ให้ใช้ได้บน local ด้วย
    '/uploads/**': { proxy: `${process.env.NUXT_PUBLIC_API_BASE || 'http://localhost:4000'}/uploads/**` },
    '/admin/**': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    // หน้าส่วนตัว: server ไม่รู้ว่าใครล็อกอิน ถ้าสร้างที่ server จะได้ข้อมูลว่าง (รีเฟรช Watchlist แล้วขึ้น 0 เรื่อง)
    // ปิด SSR แล้ว <meta robots> ไม่อยู่ใน HTML → บอก Google ผ่าน header แทน
    '/watchlist': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/account': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    // หน้าแรกเหมือนกันทุกคน (สถานะ login อยู่ฝั่ง browser) → cache ผล render 1 นาที ลด TTFB
    // (นานกว่านี้ คะแนน/รีวิวใหม่จะขึ้นหน้าแรกช้า)
    '/': { swr: 60 },
  },

  // โปรเจกต์อยู่ใน ~/Documents (iCloud sync) → iCloud คอยแตะไฟล์ .nuxt/.DS_Store ทำให้ dev restart วนไม่หยุด
  // สั่ง watcher ไม่ต้องสน path พวกนี้ (ทางแก้ถาวรคือย้ายโปรเจกต์ออกนอก iCloud Documents)
  ignore: ['**/.DS_Store', '**/.nuxt/**', '**/node_modules/**'],

  vite: {
    server: {
      watch: {
        ignored: ['**/.nuxt/**', '**/node_modules/**', '**/.git/**', '**/.DS_Store', '**/dist/**'],
      },
    },
  },

});
