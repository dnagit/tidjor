<script setup lang="ts">
// Popup ประชาสัมพันธ์กิจกรรมเก็บเหรียญแลกของรางวัล — ใช้เฉพาะหน้าแรก
//   แสดงเมื่อระบบเหรียญเปิดให้ทุกคนแล้ว (public) และผู้ใช้ตอบแถบคุกกี้แล้ว (ไม่ซ้อนกัน)
//   ปิดเฉย ๆ = ไม่แสดงอีกในการเข้าชมรอบนี้ · ติ๊ก "ไม่ต้องแสดงอีก" = ไม่แสดงอีกบนเครื่องนี้
const OFF_KEY = 'tj_rewards_popup_off';
const SEEN_KEY = 'tj_rewards_popup_seen';

const config = useRuntimeConfig();
const { consent, ready } = useConsent();
const open = ref(false);
const dontShow = ref(false);
const info = ref<any>(null);
const dialog = ref<HTMLElement | null>(null);

const earn = computed(() => {
  const e = info.value?.rules?.earn || {};
  return [
    { icon: '📖', label: 'อ่านข่าว/บทความจบ', n: e.READ?.amount },
    { icon: '⭐', label: 'ให้คะแนนหนัง/ซีรีส์', n: e.RATE?.amount },
    { icon: '💬', label: 'แสดงความคิดเห็น', n: e.COMMENT?.amount },
    { icon: '✍️', label: 'เขียนรีวิว', n: e.REVIEW?.amount },
  ].filter((x) => x.n);
});
const prizes = computed(() => (info.value?.items || []).filter((i: any) => i.stock > 0).slice(0, 3)); // API เรียงเหรียญน้อย→มาก

function store(kind: 'local' | 'session', key: string) {
  try { (kind === 'local' ? localStorage : sessionStorage).setItem(key, '1'); } catch { /* private mode */ }
}
function read(kind: 'local' | 'session', key: string) {
  try { return (kind === 'local' ? localStorage : sessionStorage).getItem(key) === '1'; } catch { return false; }
}

function close() {
  open.value = false;
  store('session', SEEN_KEY);
  if (dontShow.value) store('local', OFF_KEY);
}
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && open.value) close(); };

async function maybeShow() {
  if (read('local', OFF_KEY) || read('session', SEEN_KEY)) return;
  const data = await $fetch<any>('/api/rewards', { baseURL: config.public.apiBase }).catch(() => null);
  if (!data?.public) return;
  info.value = data;
  await new Promise((r) => setTimeout(r, 1200));
  open.value = true;
  await nextTick();
  dialog.value?.focus();
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  // รอให้ผู้ใช้ตอบแถบคุกกี้ก่อน จะได้ไม่ขึ้นซ้อนกัน
  let started = false;
  watch([ready, consent], ([r, c]) => {
    if (started || !r || c === null) return;
    started = true;
    maybeShow();
  }, { immediate: true });
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open" class="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50" @click.self="close">
        <div
          ref="dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rewards-popup-title"
          tabindex="-1"
          class="relative w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden outline-none max-h-[90vh] overflow-y-auto"
        >
          <button type="button" class="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/80 hover:bg-white text-gray-600 text-xl leading-none" aria-label="ปิด" @click="close">×</button>

          <div class="bg-gradient-to-br from-brand-300 to-brand-500 px-6 pt-7 pb-6 text-gray-900 text-center">
            <div class="text-5xl mb-2" aria-hidden="true">🎁</div>
            <h2 id="rewards-popup-title" class="text-2xl font-bold">เก็บเหรียญติดจอ แลกของรางวัล!</h2>
            <p class="text-sm mt-1 text-gray-800">อ่าน ให้คะแนน คอมเมนต์ รีวิว — ได้เหรียญทุกครั้ง แล้วนำไปแลกของรางวัลได้ฟรี</p>
          </div>

          <div class="px-6 py-5">
            <ul class="grid grid-cols-2 gap-2 mb-4">
              <li v-for="e in earn" :key="e.label" class="rounded-lg bg-gray-50 px-3 py-2 text-sm">
                <span aria-hidden="true">{{ e.icon }}</span> {{ e.label }}
                <span class="block font-bold text-brand-600">+{{ e.n }} เหรียญ</span>
              </li>
            </ul>

            <div v-if="prizes.length" class="mb-4">
              <p class="text-sm font-semibold mb-2">ของรางวัลตอนนี้</p>
              <ul class="space-y-2">
                <li v-for="p in prizes" :key="p.id" class="flex items-center gap-3">
                  <img v-if="p.imageUrl" :src="p.imageUrl" :alt="p.title" width="48" height="48" class="w-12 h-12 rounded object-cover bg-gray-100 shrink-0" />
                  <span v-else class="w-12 h-12 rounded bg-brand-50 flex items-center justify-center shrink-0" aria-hidden="true">🎁</span>
                  <span class="text-sm flex-1 min-w-0 line-clamp-2">{{ p.title }}</span>
                  <span class="text-sm font-bold text-brand-600 shrink-0">{{ p.cost.toLocaleString('th-TH') }} เหรียญ</span>
                </li>
              </ul>
            </div>

            <div class="flex gap-2">
              <NuxtLink to="/rewards" class="btn-primary flex-1 text-center" @click="close">ดูของรางวัล</NuxtLink>
              <NuxtLink to="/rewards/how" class="btn-outline flex-1 text-center" @click="close">วิธีเก็บเหรียญ</NuxtLink>
            </div>

            <label class="mt-4 flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
              <input v-model="dontShow" type="checkbox" class="w-4 h-4 accent-brand-600" />
              ไม่ต้องแสดงอีก
            </label>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 0.2s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
