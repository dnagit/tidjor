<script setup lang="ts">
// อีเมลติดต่อ — ไม่อยู่ใน HTML ที่ server ส่ง (เก็บแบบเข้ารหัส base64) ประกอบขึ้นในเบราว์เซอร์หลังเปิดหน้า
// เหตุผล: Cloudflare Email Obfuscation แก้ mailto: ใน HTML เป็น /cdn-cgi/l/email-protection → หน้าไม่ตรงกับที่ Vue สร้าง
// label = ข้อความลิงก์ (ไม่ใส่ = แสดงอีเมล)
defineProps<{ label?: string }>();
const key = useRuntimeConfig().public.contactKey as string;
const email = ref('');
onMounted(() => { try { email.value = atob(key); } catch { /* ตั้งค่าไม่ถูกต้อง */ } });
</script>

<template>
  <a v-if="key" :href="email ? `mailto:${email}` : undefined">{{ label || email || 'กำลังโหลดอีเมล…' }}</a>
</template>
