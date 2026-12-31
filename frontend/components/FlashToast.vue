<script setup lang="ts">
// ข้อความสั้นแจ้งผล (เช่น "บันทึกคะแนนที่ให้ไว้แล้ว") — ตั้งค่าได้จาก useState('flash')
const flash = useState<string>('flash', () => '');
let t: ReturnType<typeof setTimeout> | undefined;
watch(flash, (v) => { clearTimeout(t); if (v) t = setTimeout(() => (flash.value = ''), 6000); });
</script>

<template>
  <Transition enter-from-class="opacity-0 translate-y-2" leave-to-class="opacity-0" enter-active-class="transition" leave-active-class="transition">
    <div v-if="flash" class="fixed left-1/2 -translate-x-1/2 bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-8 z-[60] bg-ink text-white text-sm rounded-full px-4 py-2 shadow-lg" role="status" @click="flash = ''">{{ flash }}</div>
  </Transition>
</template>
