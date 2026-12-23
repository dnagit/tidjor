<script setup lang="ts">
// วิธีเก็บเหรียญติดจอ — คู่มือทีละขั้น + คำถามที่พบบ่อย (ตัวเลขทุกตัวมาจาก RULES ใน backend)
const config = useRuntimeConfig();
const { data, error } = await useFetch<any>('/api/rewards', { baseURL: config.public.apiBase });
if (error.value) throw createError({ statusCode: 503, statusMessage: 'โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' });
const info = computed(() => data.value);
const R = computed(() => info.value.rules);
const E = computed(() => R.value.earn);

useBreadcrumb([{ name: 'เหรียญติดจอ', path: '/rewards' }, { name: 'วิธีเก็บเหรียญ', path: '/rewards/how' }]);
useSeoMeta({
  title: 'วิธีเก็บเหรียญติดจอ',
  description: 'วิธีสะสมเหรียญติดจอทีละขั้น อ่านข่าว ให้คะแนน คอมเมนต์ และเขียนรีวิวหนังและซีรีส์ แล้วแลกของรางวัล พร้อมคำตอบคำถามที่พบบ่อย',
  robots: () => (info.value.public ? 'index, follow' : 'noindex'),
});

const ways = computed(() => [
  {
    key: 'READ', icon: 'film', to: '/news', link: 'ไปอ่านข่าว',
    steps: [
      'เปิดข่าวหรือลิสต์แนะนำที่สนใจ (ต้องเข้าสู่ระบบก่อน)',
      'อ่านไปตามปกติ ท้ายเรื่องจะมีแถบบอกว่าอ่านไปแล้วเท่าไหร่',
      'เลื่อนอ่านจนจบเรื่อง เมื่อครบเวลา ปุ่ม "รับเหรียญ" จะขึ้นตรงท้ายเรื่อง',
      'ติ๊กยืนยันว่าเป็นคน แล้วกด "รับเหรียญ"',
    ],
    tip: 'นับเวลาเฉพาะตอนที่เปิดหน้านั้นอยู่และมีการเลื่อนหรือแตะจอ ถ้าสลับไปแอปอื่นจะหยุดนับชั่วคราว กลับมาอ่านต่อได้',
  },
  {
    key: 'RATE', icon: 'star', to: '/movies?sort=popularity', link: 'ไปให้คะแนน',
    steps: ['เปิดหน้าหนังหรือซีรีส์ที่เคยดูแล้ว', 'กดดาวในกล่อง "ให้คะแนน" ครั้งเดียว บันทึกทันที ไม่ต้องเขียนข้อความ'],
    tip: 'ให้คะแนนตามที่รู้สึกจริงได้เลย ให้ 1 หรือ 10 ก็ได้เหรียญเท่ากัน · เฉพาะเรื่องที่ฉายแล้ว',
  },
  {
    key: 'COMMENT', icon: 'pen', to: '/reviews', link: 'ไปอ่านรีวิวล่าสุด',
    steps: ['แสดงความคิดเห็นใต้ข่าว หรือใต้รีวิวของคนอื่น', `เขียนอย่างน้อย ${R.value.commentMin} ตัวอักษร เป็นความเห็นของตัวเอง`],
    tip: 'ได้ครั้งเดียวต่อข่าวหรือรีวิวหนึ่งรายการ · ข้อความซ้ำ คัดลอกมาวาง หรือ "55555" ไม่ได้เหรียญ',
  },
  {
    key: 'REVIEW', icon: 'pen', to: '/movies?sort=popularity', link: 'ไปเขียนรีวิว',
    steps: ['ที่หน้าหนังหรือซีรีส์ กด "เขียนรีวิว"', `เล่าว่าชอบหรือไม่ชอบตรงไหน อย่างน้อย ${R.value.reviewMin} ตัวอักษร`],
    tip: 'ได้เหรียญมากที่สุด · รีวิวละเรื่องได้ครั้งเดียว ถ้าแก้รีวิวจนสั้นลงหรือลบทิ้ง เหรียญรีวิวนั้นจะถูกยกเลิก',
  },
]);

const faq = computed(() => [
  { q: 'อ่านจบแล้ว ทำไมปุ่มรับเหรียญยังไม่ขึ้น', a: 'ระบบต้องนับเวลาอ่านให้ครบและเลื่อนถึงท้ายเรื่องก่อน ถ้าเปิดหลายแท็บพร้อมกัน ระบบนับได้ทีละเรื่อง ให้กด "กลับมานับเรื่องนี้" ที่ท้ายเรื่อง' },
  { q: 'ทำไมเหรียญที่เพิ่งได้ยังแลกไม่ได้', a: `เหรียญใหม่ต้องรอ ${R.value.holdDays} วันก่อนใช้แลก ระหว่างนั้นจะอยู่ในช่อง "รอครบ ${R.value.holdDays} วัน" ในหน้าเหรียญของฉัน` },
  { q: 'วันหนึ่งได้สูงสุดเท่าไหร่', a: `รวมทุกกิจกรรมไม่เกินวันละ ${R.value.dailyMax} เหรียญ และแต่ละกิจกรรมมีจำนวนครั้งต่อวัน (ดูตารางด้านบน) เริ่มนับใหม่ทุกเที่ยงคืน` },
  { q: 'สมัครใหม่แลกของได้เลยไหม', a: `บัญชีต้องมีอายุอย่างน้อย ${R.value.accountDays} วันก่อนแลก แต่เริ่มสะสมเหรียญได้ตั้งแต่วันแรก` },
  { q: 'ทำไมต้องติ๊กยืนยันว่าเป็นคน', a: 'เพื่อกันบอทและโปรแกรมอัตโนมัติที่เข้ามาเก็บเหรียญแทนคน การยืนยันใช้ระบบของ Cloudflare ใช้เวลาไม่กี่วินาที' },
  { q: 'ใช้บอทหรือหลายบัญชีเก็บเหรียญได้ไหม', a: 'ไม่ได้ ผิดกติกา ทีมงานตรวจทุกคำขอแลกก่อนส่งของ หากพบจะยกเลิกเหรียญ ไม่อนุมัติการแลก หรือระงับบัญชี' },
  { q: 'แลกของแล้วจะได้เมื่อไหร่', a: 'ทีมงานตรวจและแจ้งผลภายใน 14 วัน ดูสถานะได้ในหน้าเหรียญของฉัน และจะมีแจ้งเตือนที่กระดิ่งมุมขวาบน หากไม่อนุมัติจะคืนเหรียญให้พร้อมบอกเหตุผล' },
  { q: 'เหรียญแลกเป็นเงินหรือโอนให้เพื่อนได้ไหม', a: 'ไม่ได้ เหรียญใช้แลกของรางวัลในเว็บติดจอเท่านั้น' },
]);

useHead(() => ({
  script: info.value.public ? [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.value.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    }),
  }] : [],
}));
</script>

<template>
  <div class="max-w-3xl mx-auto px-4 py-8">
    <nav class="text-sm text-gray-500 mb-4"><NuxtLink to="/rewards" class="hover:text-brand-600">เหรียญติดจอ</NuxtLink> › วิธีเก็บเหรียญ</nav>
    <h1 class="text-2xl md:text-3xl font-bold mb-2">วิธีเก็บเหรียญติดจอ</h1>
    <p class="text-gray-600 mb-8">ทำสิ่งที่ทำอยู่แล้วบนติดจอ อ่านข่าว ให้คะแนน คุยกับเพื่อน ๆ แล้วเก็บเหรียญไว้แลกของรางวัล</p>

    <div v-if="!info.enabled" class="card p-6 text-gray-700 mb-8">ระบบเหรียญติดจอยังไม่เปิดให้ใช้งาน แล้วพบกันเร็ว ๆ นี้</div>

    <!-- ภาพรวม 3 ขั้น -->
    <ol class="grid sm:grid-cols-3 gap-3 mb-12">
      <li v-for="(s, i) in [
        { t: 'เข้าสู่ระบบ', d: 'สมัครฟรี หรือเข้าด้วย Google, Facebook, LINE' },
        { t: 'ทำกิจกรรม', d: 'อ่าน ให้คะแนน คอมเมนต์ เขียนรีวิว' },
        { t: 'แลกของรางวัล', d: `เหรียญใช้ได้หลังครบ ${R.holdDays} วัน` },
      ]" :key="i" class="card p-4">
        <span class="w-8 h-8 rounded-full bg-brand-500 text-white font-bold flex items-center justify-center mb-2">{{ i + 1 }}</span>
        <p class="font-semibold">{{ s.t }}</p>
        <p class="text-sm text-gray-600">{{ s.d }}</p>
      </li>
    </ol>

    <h2 class="text-xl font-bold mb-4">4 วิธีได้เหรียญ</h2>
    <div class="space-y-4 mb-12">
      <section v-for="w in ways" :key="w.key" class="card p-5">
        <div class="flex items-start gap-4">
          <div class="shrink-0 w-14 text-center">
            <p class="text-2xl font-bold text-brand-700 tabular-nums">+{{ E[w.key].amount }}</p>
            <p class="text-[11px] text-gray-500">เหรียญ</p>
          </div>
          <div class="flex-1 min-w-0">
            <h3 class="font-bold text-lg flex items-center gap-2"><Icon :name="w.icon" class="w-5 h-5 text-gray-500" />{{ E[w.key].label }}</h3>
            <p class="text-sm text-gray-500 mb-3">วันละไม่เกิน {{ E[w.key].daily }} ครั้ง</p>
            <ol class="list-decimal pl-5 space-y-1 text-gray-800">
              <li v-for="(s, i) in w.steps" :key="i">{{ s }}</li>
            </ol>
            <p class="text-sm text-gray-600 bg-gray-50 rounded-lg p-3 mt-3">💡 {{ w.tip }}</p>
            <NuxtLink :to="w.to" class="inline-block text-sm text-brand-700 font-medium mt-3 hover:underline">{{ w.link }} →</NuxtLink>
          </div>
        </div>
      </section>
    </div>

    <section class="card p-5 mb-12 bg-brand-50 border-brand-200">
      <h2 class="text-lg font-bold mb-2">ตัวอย่าง 1 วัน</h2>
      <p class="text-gray-800">
        อ่านข่าว {{ E.READ.daily }} เรื่อง (+{{ E.READ.amount * E.READ.daily }}) · ให้คะแนนหนังที่เคยดู {{ E.RATE.daily }} เรื่อง (+{{ E.RATE.amount * E.RATE.daily }})
        · คอมเมนต์ 2 ครั้ง (+{{ E.COMMENT.amount * 2 }}) · เขียนรีวิว 1 เรื่อง (+{{ E.REVIEW.amount }})
        = <b>{{ Math.min(R.dailyMax, E.READ.amount * E.READ.daily + E.RATE.amount * E.RATE.daily + E.COMMENT.amount * 2 + E.REVIEW.amount) }} เหรียญ</b>
        <span class="text-gray-600">(สูงสุดวันละ {{ R.dailyMax }})</span>
      </p>
    </section>

    <h2 class="text-xl font-bold mb-4">แลกของรางวัลยังไง</h2>
    <ol class="list-decimal pl-5 space-y-1.5 text-gray-800 mb-12">
      <li>ไปที่หน้า<NuxtLink to="/rewards" class="text-brand-700 underline">เหรียญของฉัน</NuxtLink> ดูของรางวัลและจำนวนเหรียญที่ใช้</li>
      <li>กด "แลก" กรอกชื่อ เบอร์โทร (และที่อยู่ ถ้าเป็นของที่ส่งทางไปรษณีย์)</li>
      <li>ติ๊กยอมรับกติกาและยืนยันว่าเป็นคน แล้วกด "ยืนยันการแลก"</li>
      <li>รอทีมงานตรวจสอบ ผลจะแจ้งในหน้าเหรียญของฉันและที่กระดิ่งแจ้งเตือน</li>
    </ol>

    <h2 class="text-xl font-bold mb-4">คำถามที่พบบ่อย</h2>
    <div class="card divide-y divide-gray-100 mb-10">
      <details v-for="f in faq" :key="f.q" class="group p-4">
        <summary class="font-semibold cursor-pointer list-none flex justify-between gap-3">
          {{ f.q }}<Icon name="chevron" class="w-5 h-5 text-gray-400 shrink-0 transition group-open:rotate-90" />
        </summary>
        <p class="text-gray-700 mt-2">{{ f.a }}</p>
      </details>
    </div>

    <div class="flex flex-wrap gap-3">
      <NuxtLink to="/rewards" class="btn-primary">ดูเหรียญของฉันและของรางวัล</NuxtLink>
      <NuxtLink to="/rewards#rules" class="btn-outline">อ่านกติกาฉบับเต็ม</NuxtLink>
    </div>
  </div>
</template>
