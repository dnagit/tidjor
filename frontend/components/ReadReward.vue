<script setup lang="ts">
// รับเหรียญจากการอ่าน (ท้ายบทความ) — เวลาจริงนับที่ server ตัวนี้แค่ส่งสัญญาณว่ายังอ่านอยู่
// ส่งสัญญาณเฉพาะเมื่อแท็บเปิดอยู่ตรงหน้า และมีการขยับจริงจากผู้ใช้ใน 45 วินาทีล่าสุด
const props = defineProps<{ kind: 'news' | 'list'; id: string; target: string }>();
const auth = useAuthStore();
const api = useApi();
const route = useRoute();
const { me, earned } = useCoins();

const BEAT = 15_000;
const IDLE = 45_000;
const state = ref<'off' | 'guest' | 'reading' | 'ready' | 'done' | 'capped' | 'moved'>('off');
const amount = ref(0);
const need = ref(1);
const active = ref(0);
const depth = ref(0);
const token = ref('');
const claiming = ref(false);
const error = ref('');
const check = ref<any>();
const percent = computed(() => Math.min(100, Math.round((active.value / need.value) * 100)));

let timer: any;
let lastInput = 0;
let busy = false;
const EVENTS = ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'keydown'] as const;
const onInput = (e: Event) => { if (e.isTrusted) lastInput = Date.now(); };

function onScroll() {
  const el = document.querySelector(props.target);
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (!r.height) return;
  const before = depth.value;
  depth.value = Math.max(before, Math.min(100, Math.round(((innerHeight - r.top) / r.height) * 100)));
  // เวลาครบแล้วแต่เพิ่งเลื่อนถึงท้ายเรื่อง → แจ้งทันที ไม่ต้องรอรอบถัดไป
  if (before < 80 && depth.value >= 80 && active.value >= need.value) beat();
}

async function beat() {
  if (state.value !== 'reading' || busy || document.hidden || Date.now() - lastInput > IDLE) return;
  busy = true;
  try {
    const r = await api.post<any>('/api/rewards/read/beat', { kind: props.kind, id: props.id, depth: depth.value });
    if (r.state === 'moved') { state.value = 'moved'; return stop(); }
    active.value = r.active;
    need.value = r.need;
    if (r.ready) { state.value = 'ready'; stop(); }
  } catch { /* เน็ตสะดุด รอบหน้าส่งใหม่ */ } finally { busy = false; }
}

function stop() {
  clearInterval(timer);
  timer = null;
  removeEventListener('scroll', onScroll);
  EVENTS.forEach((e) => removeEventListener(e, onInput));
}

async function start() {
  stop();
  error.value = '';
  const r = await api.post<any>('/api/rewards/read/start', { kind: props.kind, id: props.id }).catch(() => null);
  state.value = r?.state || 'off';
  if (state.value !== 'reading') return;
  amount.value = r.amount;
  need.value = r.need;
  active.value = r.active;
  lastInput = Date.now();
  EVENTS.forEach((e) => addEventListener(e, onInput, { passive: true }));
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  timer = setInterval(beat, BEAT);
}

async function claim() {
  if (claiming.value) return;
  claiming.value = true;
  error.value = '';
  try {
    const r = await api.post<any>('/api/rewards/read/claim', { kind: props.kind, id: props.id, turnstile: token.value });
    state.value = r.amount ? 'done' : 'capped';
    earned(r.amount);
    if (r.amount) track('earn_coins', { content_type: props.kind, value: r.amount });
  } catch (e: any) {
    error.value = coinError(e);
    check.value?.reset();
  } finally { claiming.value = false; }
}

onMounted(async () => {
  if (navigator.webdriver) return; // เบราว์เซอร์ที่ถูกสคริปต์ควบคุม
  await auth.ensure();
  if (auth.user) return start();
  const info = await api.get<any>('/api/rewards').catch(() => null);
  if (info?.public) { amount.value = info.rules.earn.READ.amount; state.value = 'guest'; }
});
onBeforeUnmount(stop);
</script>

<template>
  <aside v-if="state !== 'off'" class="card p-4 mt-8" aria-label="เหรียญติดจอ">
    <div class="flex items-start gap-3">
      <Icon name="coin" class="w-6 h-6 text-brand-600 mt-0.5" />
      <div class="flex-1 min-w-0 text-sm">
        <template v-if="state === 'guest'">
          <p class="font-semibold">อ่านจบแล้วรับ {{ amount }} เหรียญติดจอ</p>
          <p class="text-gray-600 mt-0.5">
            <NuxtLink :to="`/auth/login?next=${encodeURIComponent(route.fullPath)}`" class="text-brand-700 underline">เข้าสู่ระบบ</NuxtLink>
            เพื่อสะสมเหรียญแลกของรางวัล · <NuxtLink to="/rewards/how" class="underline">วิธีเก็บเหรียญ</NuxtLink>
          </p>
        </template>

        <template v-else-if="state === 'reading'">
          <p class="font-semibold">อ่านจบรับ {{ amount }} เหรียญ</p>
          <div class="h-2 rounded-full bg-gray-100 mt-2 overflow-hidden" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100" aria-label="อ่านไปแล้ว">
            <div class="h-full bg-brand-500 transition-all duration-500" :style="{ width: `${percent}%` }" />
          </div>
          <p class="text-gray-500 mt-1.5">{{ percent >= 100 ? 'เลื่อนอ่านให้ถึงท้ายเรื่อง แล้วรับเหรียญได้เลย' : 'ใช้เวลาอ่านอีกสักครู่ ปุ่มรับเหรียญจะขึ้นตรงนี้' }}</p>
        </template>

        <template v-else-if="state === 'ready'">
          <p class="font-semibold mb-2">อ่านจบแล้ว รับ {{ amount }} เหรียญได้เลย</p>
          <HumanCheck v-if="me?.turnstileKey" ref="check" v-model="token" :site-key="me.turnstileKey" class="mb-2" />
          <button type="button" class="btn-primary text-sm" :disabled="claiming || (!!me?.turnstileKey && !token)" @click="claim">{{ claiming ? 'กำลังรับ...' : 'รับเหรียญ' }}</button>
          <p v-if="error" class="text-red-600 mt-2">{{ error }}</p>
        </template>

        <p v-else-if="state === 'done'" class="text-gray-600">รับเหรียญจากเรื่องนี้แล้ว · <NuxtLink to="/rewards" class="text-brand-700 underline">ดูเหรียญของฉัน</NuxtLink></p>
        <p v-else-if="state === 'capped'" class="text-gray-600">วันนี้รับเหรียญจากการอ่านครบแล้ว พรุ่งนี้มาต่อได้ · <NuxtLink to="/rewards" class="text-brand-700 underline">ดูเหรียญของฉัน</NuxtLink></p>
        <p v-else class="text-gray-600">กำลังนับเวลาอ่านของบทความอื่นอยู่ (นับได้ทีละเรื่อง) <button type="button" class="text-brand-700 underline" @click="start">กลับมานับเรื่องนี้</button></p>
      </div>
    </div>
  </aside>
</template>
