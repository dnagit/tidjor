<script setup lang="ts">
// กล่องอีเมลบนพื้นมืด: อีเมล + ปุ่มส่ง + ปุ่มคัดลอก (ใช้ในหน้า /contact และ /advertise)
const props = defineProps<{ label: string; ads?: boolean; subject?: string; body?: string }>();
const config = useRuntimeConfig().public;
const key = (props.ads ? config.adsKey : config.contactKey) as string;
const event = props.ads ? 'ads_contact' : 'contact';
const copied = ref(false);
async function copy() {
  try {
    await navigator.clipboard.writeText(atob(key));
    copied.value = true;
    track(event, { method: 'copy' });
    setTimeout(() => { copied.value = false; }, 2000);
  } catch { /* เบราว์เซอร์ไม่อนุญาต — อีเมลยังเลือกคัดลอกเองได้ */ }
}
</script>

<template>
  <div v-if="key" class="rounded-xl2 bg-white/10 p-5 md:p-6 max-w-xl text-white">
    <p class="text-sm text-white/60">{{ label }}</p>
    <p class="mt-1 text-lg md:text-xl font-bold break-all"><ContactEmail :ads="ads" :subject="subject" :body="body" class="text-brand-400 hover:underline" @click="track(event, { method: 'email' })" /></p>
    <div class="mt-4 flex flex-wrap gap-2">
      <ContactEmail :ads="ads" label="ส่งอีเมล" :subject="subject" :body="body"
        class="rounded-full bg-brand-500 px-5 py-2.5 text-sm font-bold text-ink hover:bg-brand-400 transition cursor-pointer" @click="track(event, { method: 'email' })" />
      <button type="button" class="rounded-full border border-white/30 px-5 py-2.5 text-sm font-semibold hover:bg-white/10 transition" aria-live="polite" @click="copy">
        {{ copied ? 'คัดลอกแล้ว' : 'คัดลอกอีเมล' }}
      </button>
    </div>
  </div>
</template>
