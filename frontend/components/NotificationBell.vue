<script setup lang="ts">
// แจ้งเตือนในเว็บ — เรื่องใน Watchlist เข้าฉาย / มาลงสตรีมมิง / ซีซั่นใหม่ (โหลดใหม่ทุกครั้งที่เปลี่ยนหน้า)
const api = useApi();
const route = useRoute();
const root = ref<HTMLElement>();
const button = ref<HTMLElement>();
const open = ref(false);
const items = ref<any[]>([]);
const unread = ref(0);

async function load() {
  const r = await api.get<{ items: any[]; unread: number }>('/api/notifications').catch(() => null);
  if (r) { items.value = r.items; unread.value = r.unread; }
}
onMounted(load);
watch(() => route.path, () => { open.value = false; load(); });

async function toggle() {
  open.value = !open.value;
  if (open.value && unread.value) {
    unread.value = 0;
    await api.post('/api/notifications/read').catch(() => {});
  } else if (!open.value) {
    items.value = items.value.map((n) => ({ ...n, isRead: true })); // เปิดดูแล้ว → ครั้งหน้าไม่ต้องเน้น
  }
}
function onDocDown(e: Event) {
  if (open.value && !root.value?.contains(e.target as Node)) { toggle(); }
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) { toggle(); button.value?.focus(); }
}
onMounted(() => {
  document.addEventListener('pointerdown', onDocDown);
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocDown);
  document.removeEventListener('keydown', onKey);
});

// ไอคอนตามชนิด (ขึ้นต้นของ key) — ตัดอีโมจิหน้าข้อความออก เพราะใช้ไอคอนแทน
const KIND: Record<string, { icon: string; cls: string }> = {
  release: { icon: 'calendar', cls: 'bg-brand-500' },
  stream: { icon: 'play', cls: 'bg-emerald-600' },
  comment: { icon: 'comment', cls: 'bg-sky-600' },
  season: { icon: 'tv', cls: 'bg-indigo-600' },
  report: { icon: 'layers', cls: 'bg-gray-700' },
};
const kind = (n: any) => KIND[String(n.key || '').split(':')[0]] || { icon: 'bell', cls: 'bg-ink' };
const clean = (s: string) => s.replace(/^[\p{Extended_Pictographic}️‍\s]+/u, '');

function ago(d: string) {
  const min = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  if (min < 1) { return 'เมื่อสักครู่'; }
  if (min < 60) { return `${min} นาทีที่แล้ว`; }
  if (min < 1440) { return `${Math.floor(min / 60)} ชั่วโมงที่แล้ว`; }
  if (min < 10080) { return `${Math.floor(min / 1440)} วันที่แล้ว`; }
  return new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}
</script>

<template>
  <div ref="root" class="relative">
    <button
      ref="button" type="button"
      class="relative w-10 h-10 rounded-full flex items-center justify-center transition"
      :class="open ? 'bg-brand-100 text-brand-700' : 'text-gray-700 hover:bg-gray-100'"
      :aria-label="unread ? `แจ้งเตือน ยังไม่อ่าน ${unread} รายการ` : 'แจ้งเตือน'" :aria-expanded="open"
      @click="toggle"
    >
      <Icon name="bell" class="w-[22px] h-[22px]" :class="unread && 'bell-ring'" />
      <span v-if="unread" class="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 ring-2 ring-white text-white text-[10px] font-bold leading-none flex items-center justify-center">
        {{ unread > 9 ? '9+' : unread }}
      </span>
    </button>

    <Transition
      enter-active-class="transition duration-150 ease-out" enter-from-class="opacity-0 -translate-y-1" enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-100 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0"
    >
      <!-- มือถือ: เต็มความกว้างใต้แถบบน · จอใหญ่: กล่องใต้กระดิ่ง -->
      <div v-if="open" class="fixed inset-x-3 top-[84px] md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-96 bg-white text-left whitespace-normal border border-gray-200 rounded-2xl shadow-xl z-50 overflow-hidden">
        <div class="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <p class="font-bold text-ink">แจ้งเตือน</p>
          <NuxtLink to="/watchlist" class="text-sm font-medium text-brand-700 hover:underline" @click="open = false">ดู Watchlist</NuxtLink>
        </div>
        <div v-if="items.length" class="max-h-[min(26rem,60vh)] overflow-y-auto overscroll-contain">
          <NuxtLink
            v-for="n in items" :key="n.id" :to="n.url || '/watchlist'"
            class="flex gap-3.5 px-4 py-3 border-b border-gray-100 last:border-0 transition"
            :class="n.isRead ? 'hover:bg-gray-50' : 'bg-brand-50 hover:bg-brand-100'"
            @click="open = false"
          >
            <span class="relative shrink-0 w-11 h-16">
              <img v-if="n.imageUrl" :src="tmdbImg(n.imageUrl, 'w92')" width="44" height="64" alt="" class="w-11 h-16 object-cover rounded-lg bg-gray-100" />
              <NoImage v-else class="w-11 h-16 rounded-lg" />
              <span class="absolute -bottom-1 -right-1.5 w-6 h-6 rounded-full ring-2 ring-white text-white flex items-center justify-center" :class="kind(n).cls">
                <Icon :name="kind(n).icon" class="w-3 h-3" />
              </span>
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm leading-snug text-ink line-clamp-2" :class="n.isRead ? 'font-medium' : 'font-bold'">{{ clean(n.title) }}</span>
              <span v-if="n.body" class="block text-xs text-gray-600 mt-0.5 line-clamp-2">{{ n.body }}</span>
              <span class="block text-xs text-gray-500 mt-1">{{ ago(n.createdAt) }}</span>
            </span>
            <span v-if="!n.isRead" class="mt-1.5 w-2 h-2 rounded-full bg-red-600 shrink-0"><span class="sr-only">ยังไม่อ่าน</span></span>
          </NuxtLink>
        </div>
        <div v-else class="px-6 py-9 text-center">
          <span class="mx-auto w-14 h-14 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center"><Icon name="bell" class="w-7 h-7" /></span>
          <p class="mt-3 font-semibold text-ink">ยังไม่มีแจ้งเตือน</p>
          <p class="mt-1 text-sm text-gray-600">เพิ่มเรื่องที่รอดูใน Watchlist แล้วเราจะบอกเมื่อเข้าฉายหรือมาลงสตรีมมิง</p>
          <NuxtLink to="/upcoming" class="btn-primary text-sm mt-4" @click="open = false">ดูเรื่องที่กำลังจะเข้าฉาย</NuxtLink>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* แกว่งครั้งเดียวเมื่อมีแจ้งเตือนใหม่ */
@media (prefers-reduced-motion: no-preference) {
  .bell-ring { transform-origin: 50% 10%; animation: ring 0.9s ease-in-out 1; }
}
@keyframes ring {
  0%, 100% { transform: rotate(0); }
  20% { transform: rotate(14deg); }
  40% { transform: rotate(-12deg); }
  60% { transform: rotate(8deg); }
  80% { transform: rotate(-5deg); }
}
</style>
