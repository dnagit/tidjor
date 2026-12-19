<script setup lang="ts">
// ข้อความ "+N เหรียญ" มุมจอ + โหลดยอดเหรียญเมื่อล็อกอิน
const auth = useAuthStore();
const { toast, load, restore } = useCoins();
let timer: any;
onMounted(() => {
  watch(() => auth.user?.id, load, { immediate: true });
  watch(toast, (n) => {
    clearTimeout(timer);
    if (n) timer = setTimeout(() => { toast.value = 0; }, 5000);
  });
  restore();
});
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="fixed bottom-24 md:bottom-6 inset-x-0 z-50 flex justify-center px-4 pointer-events-none" role="status" aria-live="polite">
    <Transition
      enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 translate-y-3" enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-150" leave-from-class="opacity-100" leave-to-class="opacity-0"
    >
      <NuxtLink v-if="toast" to="/rewards" class="pointer-events-auto flex items-center gap-2.5 rounded-full bg-ink text-white shadow-xl pl-4 pr-5 py-3 text-sm" @click="toast = 0">
        <Icon name="coin" class="w-5 h-5 text-brand-400" />
        <span><b class="text-brand-400">+{{ toast }}</b> เหรียญติดจอ</span>
        <span class="text-white/60">ดูเหรียญของฉัน</span>
      </NuxtLink>
    </Transition>
  </div>
</template>
