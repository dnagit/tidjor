<script setup lang="ts">
const config = useRuntimeConfig().public;
const hasContact = !!config.contactKey;
const site = String(config.siteUrl || '').replace(/\/+$/, '');

const TOPICS = [
  { icon: 'film', title: 'แจ้งข้อมูลผิดหรือขอเพิ่มเรื่อง', text: 'ส่งชื่อเรื่องหรือลิงก์หน้า พร้อมจุดที่ต้องแก้', subject: 'แจ้งข้อมูลหนังหรือซีรีส์', body: 'ชื่อเรื่องหรือลิงก์: \r\nสิ่งที่ต้องแก้หรือเพิ่ม: \r\n' },
  { icon: 'user', title: 'ปัญหาบัญชีและการใช้งาน', text: 'บอกชื่อผู้ใช้ อุปกรณ์ และสิ่งที่เกิดขึ้น (ไม่ต้องส่งรหัสผ่าน)', subject: 'แจ้งปัญหาการใช้งาน', body: 'ชื่อผู้ใช้: \r\nอุปกรณ์และเบราว์เซอร์: \r\nสิ่งที่เกิดขึ้น: \r\n' },
  { icon: 'pen', title: 'รายงานเนื้อหาไม่เหมาะสมหรือลิขสิทธิ์', text: 'ส่งลิงก์ของเนื้อหา และเหตุผลที่แจ้ง', subject: 'รายงานเนื้อหา', body: 'ลิงก์เนื้อหา: \r\nเหตุผล: \r\n' },
  { icon: 'settings', title: 'ข้อมูลส่วนบุคคล (PDPA)', text: 'ขอดู แก้ไข หรือลบข้อมูลส่วนบุคคลของคุณ', subject: 'คำขอเรื่องข้อมูลส่วนบุคคล', body: 'ชื่อผู้ใช้: \r\nคำขอ: \r\n' },
];

// บัญชีโซเชียลที่ตั้งไว้ (ชุดเดียวกับท้ายเว็บ)
const NAMES: [RegExp, string][] = [[/tiktok\.com/, 'TikTok'], [/facebook\.com|fb\.com/, 'Facebook'], [/youtube\.com|youtu\.be/, 'YouTube']];
const socials = [config.tiktokUrl, ...String(config.socialLinks || '').split(',')]
  .map((s) => String(s || '').trim()).filter(Boolean)
  .map((href) => ({ href, name: NAMES.find(([re]) => re.test(href))?.[1] || href.replace(/^https?:\/\/(www\.)?/, '') }));

useSeoMeta({
  title: 'ติดต่อเรา',
  description: 'ติดต่อทีมงานติดจอ แจ้งข้อมูลหนังและซีรีส์ ปัญหาการใช้งาน รายงานเนื้อหา คำขอเรื่องข้อมูลส่วนบุคคล และติดต่อโฆษณา',
  ogTitle: 'ติดต่อเรา - ติดจอ',
});
useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({ '@context': 'https://schema.org', '@type': 'ContactPage', name: 'ติดต่อเรา', url: `${site}/contact`, about: { '@id': `${site}/#org` } }),
  }],
});
</script>

<template>
  <div>
    <section class="bg-ink text-white">
      <div class="max-w-5xl mx-auto px-4 py-12 md:py-16">
        <h1 class="font-display text-3xl md:text-4xl font-bold leading-tight">ติดต่อเรา</h1>
        <p class="mt-3 max-w-xl text-white/75 leading-relaxed">มีคำถาม ข้อเสนอแนะ หรือพบข้อมูลผิด บอกทีมงานติดจอได้เลย</p>
        <ContactBox class="mt-7" label="อีเมลทีมงาน" />
        <p v-if="!hasContact" class="mt-6 text-white/75">ติดต่อผ่านช่องทางโซเชียลด้านล่าง</p>
      </div>
    </section>

    <div class="max-w-5xl mx-auto px-4 py-10 md:py-12 space-y-10">
      <section v-if="hasContact">
        <h2 class="text-xl md:text-2xl font-bold mb-1">เลือกเรื่องที่ต้องการติดต่อ</h2>
        <p class="text-sm text-gray-600 mb-4">กดหัวข้อเพื่อเปิดอีเมลที่เติมแบบฟอร์มให้แล้ว</p>
        <div class="grid sm:grid-cols-2 gap-3 md:gap-4">
          <div v-for="t in TOPICS" :key="t.subject" class="card relative p-5 hover:border-brand-400 transition">
            <Icon :name="t.icon" class="w-6 h-6 text-brand-500" />
            <h3 class="mt-2.5 font-bold leading-snug">
              <ContactEmail :label="t.title" :subject="t.subject" :body="t.body" class="after:absolute after:inset-0 hover:text-brand-700" @click="track('contact', { method: 'email', topic: t.subject })" />
            </h3>
            <p class="mt-1 text-sm text-gray-600 leading-relaxed">{{ t.text }}</p>
          </div>
        </div>
      </section>

      <section class="grid md:grid-cols-2 gap-3 md:gap-4">
        <NuxtLink to="/advertise" class="rounded-xl2 border border-brand-200 bg-brand-50 p-5 flex items-center gap-4 hover:border-brand-500 transition">
          <Icon name="megaphone" class="w-7 h-7 text-brand-600" />
          <span class="flex-1"><span class="block font-bold">ติดต่อโฆษณา</span><span class="block text-sm text-gray-600">แบนเนอร์ บทความสปอนเซอร์ และคลิปสั้น</span></span>
          <Icon name="chevron" class="w-5 h-5 text-gray-500" />
        </NuxtLink>
        <div v-if="socials.length" class="card p-5">
          <p class="font-bold">ติดตามติดจอ</p>
          <div class="flex flex-wrap gap-2 mt-3">
            <a v-for="s in socials" :key="s.href" :href="s.href" target="_blank" rel="noopener" class="btn-outline text-sm" @click="track('follow_click', { platform: s.name, from: 'contact' })">{{ s.name }}</a>
          </div>
        </div>
      </section>

      <p class="text-sm text-gray-600">ต้องการลบบัญชี ทำเองได้ที่ <NuxtLink to="/account" class="text-brand-700 underline">ตั้งค่าบัญชี</NuxtLink> · อ่าน <NuxtLink to="/privacy" class="text-brand-700 underline">นโยบายความเป็นส่วนตัว</NuxtLink></p>
    </div>
  </div>
</template>
