<script setup lang="ts">
// canonical ทุกหน้า: ตัด query ที่ไม่เปลี่ยนเนื้อหา (sort, q ฯลฯ) ออก
// เก็บไว้เฉพาะตัวกรองที่ทำให้เป็นหน้าคนละหน้า (หนัง/ซีรีส์, หมวด, ภาษา, หน้าที่ 2+)
const route = useRoute();
const config = useRuntimeConfig();
const site = (config.public.siteUrl || '').replace(/\/+$/, '');
const CANONICAL_PARAMS = ['type', 'genre', 'lang', 'page'];

const canonical = computed(() => {
  const params = new URLSearchParams();
  for (const key of CANONICAL_PARAMS) {
    const v = route.query[key];
    if (typeof v === 'string' && v && !(key === 'page' && v === '1')) params.set(key, v);
  }
  const qs = params.toString();
  const path = route.path.replace(/\/+$/, '') || '/'; // /movies/ กับ /movies = หน้าเดียวกัน
  return `${site}${path}${qs ? `?${qs}` : ''}`;
});

useHead({ link: [{ rel: 'canonical', href: canonical }] });

// ข้อมูลแบรนด์ทั้งเว็บ: Organization (โลโก้ + บัญชีโซเชียล) และ WebSite (ชื่อเว็บในผลค้นหา)
const sameAs = [config.public.tiktokUrl, ...String(config.public.socialLinks || '').split(',')]
  .map((s) => s.trim()).filter(Boolean);
useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${site}/#org`,
          name: 'ติดจอ',
          alternateName: 'Tid Jor',
          url: `${site}/`,
          logo: `${site}/icon-512.png`,
          sameAs,
        },
        {
          '@type': 'WebSite',
          '@id': `${site}/#website`,
          name: 'ติดจอ',
          alternateName: ['Tid Jor', 'tid-jor.com'],
          url: `${site}/`,
          inLanguage: 'th-TH',
          publisher: { '@id': `${site}/#org` },
        },
      ],
    }),
  }],
});
useSeoMeta({
  ogUrl: canonical, ogSiteName: 'ติดจอ', ogLocale: 'th_TH',
  // รูปแชร์เริ่มต้น — หน้าที่มีรูปของตัวเองต้องตั้งทั้งรูปและขนาด (ไม่งั้นได้ขนาดของรูปนี้ไป)
  ogImage: `${site}${OG_DEFAULT.path}`, ogImageWidth: OG_DEFAULT.width, ogImageHeight: OG_DEFAULT.height,
  ogImageAlt: 'ติดจอ รีวิวหนังและซีรีส์', twitterCard: 'summary_large_image', twitterImage: `${site}${OG_DEFAULT.path}`,
});
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
