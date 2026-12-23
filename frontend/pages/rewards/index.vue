<script setup lang="ts">
// เหรียญติดจอ: ยอดของฉัน + ของรางวัล + กติกา (ตัวเลขทุกตัวมาจาก RULES ใน backend)
const config = useRuntimeConfig();
const auth = useAuthStore();
const api = useApi();
const { me, load } = useCoins();

const { data, error } = await useFetch<any>('/api/rewards', { baseURL: config.public.apiBase });
if (error.value) throw createError({ statusCode: 503, statusMessage: 'โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' });
const info = computed(() => data.value);
const rules = computed(() => info.value.rules);
const UPDATED = '19 ธันวาคม 2569';

useSeoMeta({
  title: 'เหรียญติดจอ สะสมแลกของรางวัล',
  description: 'สะสมเหรียญติดจอจากการอ่าน คอมเมนต์ ให้คะแนน และเขียนรีวิวหนังและซีรีส์ แล้วนำมาแลกของรางวัล พร้อมกติกาฉบับเต็ม',
  robots: () => (info.value.public ? 'index, follow' : 'noindex'),
});

const earnRows = computed(() => Object.entries<any>(rules.value.earn).map(([key, r]) => ({ key, ...r, used: me.value?.today?.count?.[key] || 0 })));
const NOTES = computed<Record<string, string>>(() => ({
  READ: 'อ่านจนจบและกดรับเอง เรื่องละครั้งเดียว',
  RATE: 'เรื่องที่ฉายแล้ว เรื่องละครั้งเดียว ให้กี่คะแนนก็ได้เหรียญเท่ากัน',
  COMMENT: `ข้อความอย่างน้อย ${rules.value.commentMin} ตัวอักษร ได้ครั้งเดียวต่อข่าวหรือรีวิว`,
  REVIEW: `เขียนเองอย่างน้อย ${rules.value.reviewMin} ตัวอักษร เรื่องละครั้งเดียว`,
}));

const hist = ref<{ txs: any[]; redemptions: any[] }>({ txs: [], redemptions: [] });
const histFailed = ref(false);
async function reload() {
  if (!auth.user) return;
  const [, h, fresh] = await Promise.all([
    load(),
    api.get<any>('/api/rewards/history').catch(() => null),
    api.get<any>('/api/rewards').catch(() => null), // ทีมงานเห็นของรางวัลก่อนเปิดจริง
  ]);
  histFailed.value = !h;
  if (h) hist.value = h;
  if (fresh) data.value = fresh;
}
onMounted(() => { watch(() => auth.user?.id, reload, { immediate: true }); });

// ---------- แลกของ ----------
const picked = ref<any>(null);
const form = reactive({ name: '', phone: '', address: '', accept: false });
const token = ref('');
const check = ref<any>();
const dialog = ref<HTMLDialogElement>();
const sending = ref(false);
const formError = ref('');
const success = ref('');
async function open(item: any) {
  if (!(await auth.ensure())) return navigateTo(`/auth/login?next=${encodeURIComponent('/rewards')}`);
  picked.value = item;
  formError.value = '';
  success.value = '';
  token.value = '';
  form.accept = false;
  await nextTick();
  dialog.value?.showModal();
}
async function submit() {
  if (sending.value) return;
  sending.value = true;
  formError.value = '';
  try {
    await api.post(`/api/rewards/${picked.value.id}/redeem`, { ...form, turnstile: token.value });
    success.value = `ส่งคำขอแลก "${picked.value.title}" แล้ว ทีมงานจะตรวจสอบและแจ้งผลในหน้านี้`;
    track('redeem_reward', { item_id: picked.value.id, value: picked.value.cost });
    dialog.value?.close();
    await reload();
  } catch (e: any) {
    formError.value = coinError(e);
    check.value?.reset();
  } finally { sending.value = false; }
}
const blocked = (i: any) => {
  if (i.stock < 1) return 'ของหมดแล้ว';
  if (auth.user && me.value?.enabled && (me.value.balance || 0) < i.cost) return `ขาดอีก ${(i.cost - (me.value.balance || 0)).toLocaleString()} เหรียญ`;
  return '';
};

const TYPES: Record<string, string> = { READ: 'อ่านบทความ', RATE: 'ให้คะแนน', COMMENT: 'แสดงความคิดเห็น', REVIEW: 'เขียนรีวิว', REDEEM: 'แลกของรางวัล', REFUND: 'คืนเหรียญ', ADJUST: 'ปรับโดยทีมงาน' };
const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: 'รอตรวจสอบ', cls: 'bg-amber-100 text-amber-800' },
  SENT: { label: 'ส่งแล้ว', cls: 'bg-green-100 text-green-800' },
  REJECTED: { label: 'ไม่อนุมัติ คืนเหรียญแล้ว', cls: 'bg-gray-100 text-gray-700' },
};
const day = (d: string) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' });
const held = (t: any) => !t.voidedAt && t.amount > 0 && new Date(t.availableAt) > new Date();
</script>

<template>
  <div class="max-w-4xl mx-auto px-4 py-8">
    <h1 class="text-2xl md:text-3xl font-bold mb-2">เหรียญติดจอ</h1>
    <p class="text-gray-600 mb-6">อ่าน คอมเมนต์ ให้คะแนน และเขียนรีวิว สะสมเหรียญไว้แลกของรางวัล · <NuxtLink to="/rewards/how" class="text-brand-700 font-medium underline">วิธีเก็บเหรียญ</NuxtLink></p>

    <div v-if="!info.enabled" class="card p-6 text-gray-700">ระบบเหรียญติดจอยังไม่เปิดให้ใช้งาน แล้วพบกันเร็ว ๆ นี้</div>

    <template v-else>
      <p v-if="!info.public" class="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm p-3 mb-6">โหมดทดลอง: เห็นเฉพาะทีมงาน ผู้ใช้ทั่วไปยังไม่เห็นหน้านี้</p>
      <p v-if="success" class="rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm p-3 mb-6" role="status">{{ success }}</p>

      <section class="card p-5 mb-10">
        <div v-if="me?.enabled" class="flex flex-wrap gap-x-10 gap-y-4">
          <div>
            <p class="text-sm text-gray-500">ใช้แลกได้</p>
            <p class="text-3xl font-bold tabular-nums flex items-center gap-2"><Icon name="coin" class="w-7 h-7 text-brand-600" />{{ (me.balance || 0).toLocaleString() }}</p>
          </div>
          <div>
            <p class="text-sm text-gray-500">รอครบ {{ rules.holdDays }} วัน</p>
            <p class="text-3xl font-bold tabular-nums text-gray-500">{{ (me.pending || 0).toLocaleString() }}</p>
          </div>
          <div>
            <p class="text-sm text-gray-500">ได้วันนี้</p>
            <p class="text-3xl font-bold tabular-nums text-gray-500">{{ me.today?.total || 0 }}<span class="text-base font-normal">/{{ rules.dailyMax }}</span></p>
          </div>
        </div>
        <div v-else class="flex flex-wrap items-center gap-3">
          <p class="text-gray-700">เข้าสู่ระบบเพื่อเริ่มสะสมเหรียญ</p>
          <NuxtLink to="/auth/login?next=%2Frewards" class="btn-primary text-sm">เข้าสู่ระบบ</NuxtLink>
        </div>
      </section>

      <section class="mb-10">
        <div class="flex items-baseline justify-between gap-3 mb-4">
          <h2 class="text-xl font-bold">ได้เหรียญจากอะไรบ้าง</h2>
          <NuxtLink to="/rewards/how" class="text-sm text-brand-700 hover:underline shrink-0">ดูวิธีเก็บทีละขั้น →</NuxtLink>
        </div>
        <ul class="card divide-y divide-gray-100">
          <li v-for="r in earnRows" :key="r.key" class="p-4 flex items-center gap-4">
            <span class="text-xl font-bold text-brand-700 tabular-nums w-12 shrink-0">+{{ r.amount }}</span>
            <div class="flex-1 min-w-0">
              <p class="font-semibold">{{ r.label }}</p>
              <p class="text-sm text-gray-600">{{ NOTES[r.key] }}</p>
            </div>
            <span class="text-sm text-gray-500 shrink-0 tabular-nums">{{ me?.enabled ? `วันนี้ ${r.used}/${r.daily}` : `วันละ ${r.daily} ครั้ง` }}</span>
          </li>
        </ul>
      </section>

      <section class="mb-10">
        <h2 class="text-xl font-bold mb-4">ของรางวัล</h2>
        <p v-if="!info.items.length" class="card p-5 text-gray-600">ยังไม่มีของรางวัลในตอนนี้ สะสมเหรียญรอไว้ได้เลย</p>
        <div v-else class="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
          <div v-for="i in info.items" :key="i.id" class="card overflow-hidden flex flex-col">
            <img v-if="i.imageUrl" :src="i.imageUrl" :alt="i.title" loading="lazy" width="400" height="300" class="w-full aspect-[4/3] object-cover bg-gray-100" />
            <div v-else class="w-full aspect-[4/3] bg-brand-50 flex items-center justify-center"><Icon name="gift" class="w-12 h-12 text-brand-500" /></div>
            <div class="p-4 flex flex-col flex-1">
              <p class="font-semibold">{{ i.title }}</p>
              <p v-if="i.description" class="text-sm text-gray-600 mt-1 whitespace-pre-line">{{ i.description }}</p>
              <p class="text-sm text-gray-500 mt-2 mb-4">เหลือ {{ i.stock }} ชิ้น · คนละไม่เกิน {{ i.perUser }} ครั้ง</p>
              <button type="button" class="btn-primary text-sm mt-auto" :disabled="!!blocked(i)" @click="open(i)">{{ blocked(i) || `แลก ${i.cost.toLocaleString()} เหรียญ` }}</button>
            </div>
          </div>
        </div>
      </section>

      <section v-if="me?.enabled" class="mb-10">
        <h2 class="text-xl font-bold mb-4">ประวัติของฉัน</h2>
        <p v-if="histFailed" class="text-sm text-gray-600">โหลดประวัติไม่สำเร็จ <button type="button" class="text-brand-700 underline" @click="reload">ลองใหม่</button></p>
        <ul v-if="hist.redemptions.length" class="card divide-y divide-gray-100 mb-4">
          <li v-for="r in hist.redemptions" :key="r.id" class="p-4 text-sm">
            <div class="flex flex-wrap items-center gap-2">
              <b>{{ r.rewardTitle }}</b>
              <span class="rounded-full px-2 py-0.5 text-xs" :class="STATUS[r.status]?.cls">{{ STATUS[r.status]?.label }}</span>
              <span class="text-gray-500 ml-auto">{{ day(r.createdAt) }}</span>
            </div>
            <p v-if="r.message" class="mt-2 text-gray-700 whitespace-pre-line break-words">{{ r.message }}</p>
          </li>
        </ul>
        <ul v-if="hist.txs.length" class="card divide-y divide-gray-100">
          <li v-for="t in hist.txs" :key="t.id" class="px-4 py-3 text-sm flex items-center gap-3">
            <span class="flex-1 min-w-0">
              {{ TYPES[t.type] || t.type }}<span v-if="t.note" class="text-gray-500"> · {{ t.note }}</span>
              <span v-if="t.voidedAt" class="text-red-600"> · ยกเลิกแล้ว</span>
              <span v-else-if="held(t)" class="text-gray-500"> · ใช้ได้ {{ day(t.availableAt) }}</span>
            </span>
            <span class="text-gray-400 shrink-0">{{ day(t.createdAt) }}</span>
            <span class="font-semibold tabular-nums w-14 text-right shrink-0" :class="t.voidedAt ? 'line-through text-gray-400' : t.amount > 0 ? 'text-green-700' : 'text-gray-700'">{{ t.amount > 0 ? '+' : '' }}{{ t.amount.toLocaleString() }}</span>
          </li>
        </ul>
        <p v-else-if="!histFailed" class="card p-5 text-gray-600">ยังไม่มีรายการ ลองให้คะแนนหนังที่เคยดูสักเรื่อง</p>
      </section>

      <section id="rules" class="scroll-mt-28 text-gray-800 leading-relaxed">
        <h2 class="text-xl font-bold mb-1">กติกา</h2>
        <p class="text-sm text-gray-500 mb-5">ปรับปรุงล่าสุด {{ UPDATED }}</p>

        <h3 class="font-bold mb-2">ใครร่วมได้</h3>
        <ul class="list-disc pl-5 space-y-1.5 mb-6">
          <li>สมาชิกติดจอทุกคน ใช้ได้คนละ 1 บัญชี</li>
          <li>ผู้ที่อายุต่ำกว่า 20 ปี ต้องได้รับความยินยอมจากผู้ปกครองก่อนแลกของรางวัล</li>
          <li>ทีมงานติดจอแลกของรางวัลไม่ได้</li>
        </ul>

        <h3 class="font-bold mb-2">การได้เหรียญ</h3>
        <ul class="list-disc pl-5 space-y-1.5 mb-6">
          <li>จำนวนเหรียญและจำนวนครั้งต่อวันเป็นไปตามตารางด้านบน รวมทุกอย่างไม่เกินวันละ {{ rules.dailyMax }} เหรียญ เริ่มนับใหม่ทุกเที่ยงคืน</li>
          <li>การอ่านจะนับเมื่อเปิดหน้าอยู่และอ่านถึงท้ายเรื่อง นับเวลาได้ทีละเรื่อง แล้วกดรับเหรียญด้วยตัวเอง</li>
          <li>ให้คะแนนตามที่รู้สึกจริงได้เลย คะแนนมากหรือน้อยได้เหรียญเท่ากัน</li>
          <li>ข้อความที่พิมพ์ซ้ำไปมา คัดลอกมาวาง หรือคอมเมนต์ใต้รีวิวของตัวเอง ไม่ได้เหรียญ</li>
          <li>เหรียญที่ได้ใหม่ใช้แลกได้หลังครบ {{ rules.holdDays }} วัน</li>
          <li>ถ้าความคิดเห็น คะแนน หรือรีวิวถูกลบหรือถูกซ่อน เหรียญของรายการนั้นจะถูกยกเลิก</li>
        </ul>

        <h3 class="font-bold mb-2">การแลกของรางวัล</h3>
        <ul class="list-disc pl-5 space-y-1.5 mb-6">
          <li>บัญชีต้องมีอายุอย่างน้อย {{ rules.accountDays }} วัน</li>
          <li>ของรางวัลมีจำนวนจำกัด ผู้ที่ส่งคำขอก่อนได้ก่อน</li>
          <li>ทีมงานตรวจทุกคำขอ และแจ้งผลภายใน 14 วัน หากไม่อนุมัติจะบอกเหตุผลและคืนเหรียญให้</li>
          <li>กรอกชื่อ เบอร์โทร และที่อยู่ให้ถูกต้อง หากส่งไม่ถึงเพราะข้อมูลผิด ทีมงานอาจส่งซ้ำให้ไม่ได้</li>
          <li>เหรียญไม่ใช่เงิน แลกเป็นเงินสดไม่ได้ ซื้อขายหรือโอนให้คนอื่นไม่ได้</li>
        </ul>

        <h3 class="font-bold mb-2">สิ่งที่ห้ามทำ</h3>
        <ul class="list-disc pl-5 space-y-1.5 mb-6">
          <li>ใช้บอท สคริปต์ โปรแกรมช่วยกด หรือวิธีอัตโนมัติใด ๆ เพื่อเก็บเหรียญ</li>
          <li>สร้างหลายบัญชี หรือใช้บัญชีคนอื่นเพื่อเก็บเหรียญหรือแลกของ</li>
          <li>โพสต์สแปม ข้อความไร้ความหมาย หรือเนื้อหาที่ลอกคนอื่นมา</li>
        </ul>
        <p class="mb-6">หากพบการทำผิดกติกา ทีมงานอาจยกเลิกเหรียญ ไม่อนุมัติการแลก หรือระงับบัญชี ผู้ใช้ที่คิดว่าถูกตัดสินผิด<NuxtLink to="/contact" class="text-brand-700 underline">ติดต่อทีมงาน</NuxtLink>เพื่อขอให้ตรวจใหม่ได้</p>

        <h3 class="font-bold mb-2">ข้อมูลส่วนตัวและการเปลี่ยนแปลง</h3>
        <ul class="list-disc pl-5 space-y-1.5">
          <li>ชื่อ เบอร์โทร และที่อยู่ใช้เพื่อตรวจสอบและส่งของรางวัลเท่านั้น และลบหลังปิดรายการ 90 วัน ดู<NuxtLink to="/privacy" class="text-brand-700 underline">นโยบายความเป็นส่วนตัว</NuxtLink></li>
          <li>หากจะลดจำนวนเหรียญที่ได้หรือปิดระบบ ทีมงานจะแจ้งในหน้านี้ล่วงหน้าอย่างน้อย 30 วัน เพื่อให้ใช้เหรียญที่มีอยู่ได้ทัน</li>
        </ul>
      </section>
    </template>

    <dialog ref="dialog" class="rounded-2xl p-0 w-[min(28rem,calc(100vw-2rem))] backdrop:bg-black/50" aria-labelledby="redeem-title" @close="picked = null">
      <form v-if="picked" class="p-5 space-y-4" @submit.prevent="submit">
        <div>
          <h2 id="redeem-title" class="text-lg font-bold">แลก {{ picked.title }}</h2>
          <p class="text-sm text-gray-600">ใช้ {{ picked.cost.toLocaleString() }} เหรียญ จากที่มี {{ (me?.balance || 0).toLocaleString() }}</p>
        </div>
        <label class="block text-sm font-medium">ชื่อผู้รับ
          <input v-model="form.name" class="input mt-1" required maxlength="100" autocomplete="name" />
        </label>
        <label class="block text-sm font-medium">เบอร์โทร
          <input v-model="form.phone" type="tel" inputmode="tel" class="input mt-1" required maxlength="20" autocomplete="tel" />
        </label>
        <label v-if="picked.needsAddress" class="block text-sm font-medium">ที่อยู่จัดส่ง
          <textarea v-model="form.address" rows="3" class="input mt-1" required minlength="20" maxlength="500" autocomplete="street-address" />
        </label>
        <label class="flex items-start gap-2 text-sm">
          <input v-model="form.accept" type="checkbox" class="mt-1" required />
          <span>ฉันอ่านและยอมรับกติกา และหากอายุต่ำกว่า 20 ปี ผู้ปกครองยินยอมแล้ว</span>
        </label>
        <HumanCheck v-if="me?.turnstileKey" ref="check" v-model="token" :site-key="me.turnstileKey" />
        <p v-if="formError" class="text-sm text-red-600" role="alert">{{ formError }}</p>
        <div class="flex gap-2 justify-end">
          <button type="button" class="btn-outline text-sm" @click="dialog?.close()">ยกเลิก</button>
          <button type="submit" class="btn-primary text-sm" :disabled="sending || !form.accept || (!!me?.turnstileKey && !token)">{{ sending ? 'กำลังส่ง...' : 'ยืนยันการแลก' }}</button>
        </div>
      </form>
    </dialog>
  </div>
</template>
