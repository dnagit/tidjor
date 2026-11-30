<script setup lang="ts">
const site = useRuntimeConfig().public.siteUrl as string;
const FORMATS = [
  { icon: 'layers', title: 'แบนเนอร์บนเว็บไซต์', text: 'หน้าแรก หน้ารวมหนังและซีรีส์ หน้าเรื่อง หรือหน้าข่าว' },
  { icon: 'news', title: 'บทความสปอนเซอร์', text: 'แนะนำหนัง ซีรีส์ งานอีเวนต์ หรือบริการ พร้อมป้ายบอกผู้อ่านว่าเป็นโฆษณา' },
  { icon: 'play', title: 'คลิปสั้น', text: 'คลิปบนช่องของติดจอ และแสดงในหน้าเว็บ พร้อมป้ายบอกผู้ชมว่าเป็นโฆษณา' },
];
const BRIEF = ['ชื่อแบรนด์หรือบริษัท', 'สิ่งที่อยากโปรโมต', 'รูปแบบโฆษณาที่สนใจ', 'ช่วงเวลาที่ต้องการ', 'งบประมาณโดยประมาณ', 'ชื่อและช่องทางติดต่อกลับ'];
const subject = 'สนใจลงโฆษณากับติดจอ';
const body = `สวัสดีทีมงานติดจอ\r\n\r\n${BRIEF.map((b) => `${b}: `).join('\r\n')}\r\n`;

useSeoMeta({
  title: 'ติดต่อลงโฆษณา',
  description: 'ลงโฆษณากับติดจอ เว็บไซต์รีวิวหนังและซีรีส์ของไทย แบนเนอร์ บทความสปอนเซอร์ และคลิปสั้น ติดต่อสอบถามรายละเอียดได้ทางอีเมล',
  ogTitle: 'ติดต่อลงโฆษณากับติดจอ',
  ogUrl: `${site}/advertise`,
});
</script>

<template>
  <div>
    <section class="bg-ink text-white">
      <div class="max-w-5xl mx-auto px-4 py-12 md:py-16">
        <h1 class="font-display text-3xl md:text-4xl font-bold leading-tight">ลงโฆษณากับติดจอ</h1>
        <p class="mt-3 max-w-xl text-white/75 leading-relaxed">ให้แบรนด์ของคุณอยู่ตรงหน้าคนที่กำลังเลือกว่าจะดูอะไรต่อ</p>
        <ContactBox ads class="mt-7" label="อีเมลติดต่อโฆษณา" :subject="subject" :body="body" />
      </div>
    </section>

    <div class="max-w-5xl mx-auto px-4 py-10 md:py-12 space-y-10">
      <section>
        <h2 class="text-xl md:text-2xl font-bold mb-4">รูปแบบโฆษณา</h2>
        <div class="grid md:grid-cols-3 gap-3 md:gap-4">
          <div v-for="f in FORMATS" :key="f.title" class="card p-5">
            <Icon :name="f.icon" class="w-7 h-7 text-brand-500" />
            <h3 class="mt-3 font-bold">{{ f.title }}</h3>
            <p class="mt-1 text-sm text-gray-600 leading-relaxed">{{ f.text }}</p>
          </div>
        </div>
      </section>

      <div class="grid md:grid-cols-2 gap-8">
        <section>
          <h2 class="text-xl font-bold mb-3">ข้อมูลที่ควรแจ้งมา</h2>
          <ul class="space-y-2 text-gray-700">
            <li v-for="b in BRIEF" :key="b" class="flex gap-2"><Icon name="check" class="w-5 h-5 mt-0.5 text-brand-500" />{{ b }}</li>
          </ul>
        </section>
        <section>
          <h2 class="text-xl font-bold mb-3">เงื่อนไขการลงโฆษณา</h2>
          <ul class="space-y-2 text-gray-700">
            <li class="flex gap-2"><Icon name="check" class="w-5 h-5 mt-0.5 text-brand-500" />โฆษณาทุกชิ้นมีป้ายบอกชัดเจน</li>
            <li class="flex gap-2"><Icon name="check" class="w-5 h-5 mt-0.5 text-brand-500" />โฆษณาไม่มีผลต่อคะแนนและรีวิว</li>
            <li class="flex gap-2"><Icon name="x" class="w-5 h-5 mt-0.5 text-red-500" />ไม่รับการพนัน เว็บดูหนังละเมิดลิขสิทธิ์ และสินค้าหรือบริการผิดกฎหมาย</li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>
