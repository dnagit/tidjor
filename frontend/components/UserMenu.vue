<script setup lang="ts">
// เมนูบัญชี (จอกลาง/ใหญ่) — กดรูปโปรไฟล์แล้วเปิด · มือถือใช้เมนู ☰ แทน
const auth = useAuthStore();
const route = useRoute();
const root = ref<HTMLElement>();
const button = ref<HTMLElement>();
const panel = ref<HTMLElement>();
const open = ref(false);

const profile = computed(() => `/u/${auth.user?.username}`);
const initial = computed(() => auth.user?.displayName?.[0]?.toUpperCase());
const { me } = useCoins();
const links = computed(() => [
  { to: '/watchlist', label: 'Watchlist', icon: 'bookmark' },
  ...(me.value?.enabled ? [{ to: '/rewards', label: `เหรียญของฉัน (${((me.value.balance || 0) + (me.value.pending || 0)).toLocaleString()})`, icon: 'coin' }] : []),
  { to: '/account', label: 'ตั้งค่าบัญชี', icon: 'settings' },
  ...(auth.isModerator ? [{ to: '/admin', label: 'ระบบหลังบ้าน', icon: 'layers' }] : []),
]);

watch(() => route.fullPath, () => { open.value = false; });
function onDocDown(e: Event) {
  if (open.value && !root.value?.contains(e.target as Node)) { open.value = false; }
}
function onKey(e: KeyboardEvent) {
  if (!open.value) { return; }
  if (e.key === 'Escape') { open.value = false; button.value?.focus(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const items = [...(panel.value?.querySelectorAll<HTMLElement>('a,button') || [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? i + 1 : i < 0 ? items.length - 1 : i - 1;
    e.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  }
}
// แท็บออกนอกเมนู → ปิด
function onFocusOut(e: FocusEvent) {
  if (e.relatedTarget && !root.value?.contains(e.relatedTarget as Node)) { open.value = false; }
}
onMounted(() => {
  document.addEventListener('pointerdown', onDocDown);
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocDown);
  document.removeEventListener('keydown', onKey);
});

const doLogout = useLogout();
async function logout() {
  open.value = false;
  await doLogout();
}
</script>

<template>
  <div ref="root" class="relative" @focusout="onFocusOut">
    <button
      ref="button" type="button" class="flex items-center gap-1 rounded-full p-1 pr-1.5 transition"
      :class="open ? 'bg-brand-100' : 'hover:bg-gray-100'" aria-label="เมนูบัญชี" :aria-expanded="open" aria-controls="user-menu"
      @click="open = !open"
    >
      <img v-if="auth.user?.avatarUrl" :src="auth.user.avatarUrl" alt="" class="w-8 h-8 rounded-full object-cover shrink-0" />
      <span v-else class="w-8 h-8 rounded-full bg-brand-500 text-white flex items-center justify-center font-bold text-sm shrink-0">{{ initial }}</span>
      <Icon name="chevron" class="w-4 h-4 text-gray-500 transition-transform" :class="open ? '-rotate-90' : 'rotate-90'" />
    </button>

    <Transition
      enter-active-class="transition duration-150 ease-out" enter-from-class="opacity-0 -translate-y-1" enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-100 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0"
    >
      <div v-if="open" id="user-menu" ref="panel" class="absolute right-0 top-full mt-2 w-64 bg-white border border-gray-200 rounded-2xl shadow-xl z-50 overflow-hidden whitespace-normal">
        <NuxtLink :to="profile" class="flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 focus-visible:bg-gray-50 outline-none transition" @click="open = false">
          <img v-if="auth.user?.avatarUrl" :src="auth.user.avatarUrl" alt="" class="w-11 h-11 rounded-full object-cover shrink-0" />
          <span v-else class="w-11 h-11 rounded-full bg-brand-500 text-white flex items-center justify-center font-bold text-lg shrink-0">{{ initial }}</span>
          <span class="min-w-0">
            <span class="block font-bold text-ink truncate">{{ auth.user?.displayName }}</span>
            <span class="block text-sm text-gray-500">ดูโปรไฟล์</span>
          </span>
        </NuxtLink>
        <div class="border-t border-gray-100 py-1.5">
          <NuxtLink v-for="l in links" :key="l.to" :to="l.to" class="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50 focus-visible:bg-gray-50 outline-none transition" @click="open = false">
            <Icon :name="l.icon" class="w-5 h-5 text-gray-500" />{{ l.label }}
          </NuxtLink>
        </div>
        <div class="border-t border-gray-100 py-1.5">
          <button type="button" class="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 focus-visible:bg-red-50 outline-none transition" @click="logout">
            <Icon name="logout" class="w-5 h-5" />ออกจากระบบ
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>
