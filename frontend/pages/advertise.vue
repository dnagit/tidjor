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

const key = useRuntimeConfig().public.adsKey as string;
const copied = ref(false);
async function copy() {
  try {
    await navigator.clipboard.writeText(atob(key));
    copied.value = true;
    track('ads_contact', { method: 'copy' });
    setTimeout(() => { copied.value = false; }, 2000);
  } catch { /* เบราว์เซอร์ไม่อนุญาต — อีเมลยังเลือกคัดลอกเองได้ */ }
}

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
        <div class="mt-7 rounded-xl2 bg-white/10 p-5 md:p-6 max-w-xl">
          <p class="text-sm text-white/60">อีเมลติดต่อโฆษณา</p>
          <p class="mt-1 text-lg md:text-xl font-bold break-all"><ContactEmail ads :subject="subject" :body="body" class="text-brand-400 hover:underline" @click="track('ads_contact', { method: 'email' })" /></p>
          <div class="mt-4 flex flex-wrap gap-2">
            <ContactEmail ads label="ส่งอีเมล" :subject="subject" :body="body"
              class="rounded-full bg-brand-500 px-5 py-2.5 text-sm font-bold text-ink hover:bg-brand-400 transition cursor-pointer" @click="track('ads_contact', { method: 'email' })" />
            <button type="button" class="rounded-full border border-white/30 px-5 py-2.5 text-sm font-semibold hover:bg-white/10 transition" aria-live="polite" @click="copy">
              {{ copied ? 'คัดลอกแล้ว' : 'คัดลอกอีเมล' }}
            </button>
          </div>
        </div>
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
