<script setup lang="ts">
// อีเมลติดต่อ — ไม่อยู่ใน HTML ที่ server ส่ง (เก็บแบบเข้ารหัส base64) ประกอบขึ้นในเบราว์เซอร์หลังเปิดหน้า
// เหตุผล: Cloudflare Email Obfuscation แก้ mailto: ใน HTML เป็น /cdn-cgi/l/email-protection → หน้าไม่ตรงกับที่ Vue สร้าง
// label = ข้อความลิงก์ (ไม่ใส่ = แสดงอีเมล) · ads = ใช้อีเมลฝ่ายโฆษณา · subject/body = เติมในอีเมลให้ล่วงหน้า
const props = defineProps<{ label?: string; ads?: boolean; subject?: string; body?: string }>();
const config = useRuntimeConfig().public;
const key = (props.ads ? config.adsKey : config.contactKey) as string;
const email = ref('');
onMounted(() => { try { email.value = atob(key); } catch { /* ตั้งค่าไม่ถูกต้อง */ } });
const href = computed(() => {
  if (!email.value) { return undefined; }
  const q = [props.subject && `subject=${encodeURIComponent(props.subject)}`, props.body && `body=${encodeURIComponent(props.body)}`].filter(Boolean).join('&');
  return `mailto:${email.value}${q ? `?${q}` : ''}`;
});
</script>

<template>
  <a v-if="key" :href="href">{{ label || email || 'กำลังโหลดอีเมล…' }}</a>
</template>
