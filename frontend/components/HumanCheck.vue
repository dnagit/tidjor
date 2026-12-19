<script setup lang="ts">
// Cloudflare Turnstile — ยืนยันว่าเป็นคน (โหลดเฉพาะตอนจะรับเหรียญ/แลกของ)
const props = defineProps<{ siteKey: string }>();
const token = defineModel<string>({ default: '' });
const box = ref<HTMLElement>();
const failed = ref(false);
let id: string | undefined;

function loadScript(): Promise<any> {
  const w = window as any;
  if (w.turnstile) return Promise.resolve(w.turnstile);
  w.__turnstile ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve(w.turnstile);
    s.onerror = () => { w.__turnstile = null; s.remove(); reject(new Error('turnstile')); };
    document.head.appendChild(s);
  });
  return w.__turnstile;
}
async function render() {
  failed.value = false;
  try {
    const t = await loadScript();
    if (!box.value || id) return;
    id = t.render(box.value, {
      sitekey: props.siteKey,
      language: 'th',
      callback: (v: string) => { token.value = v; },
      'expired-callback': () => { token.value = ''; },
      'error-callback': () => { token.value = ''; failed.value = true; return true; },
    });
  } catch { failed.value = true; }
}
function reset() {
  token.value = '';
  failed.value = false;
  if (id) (window as any).turnstile?.reset(id); else render();
}
defineExpose({ reset });
onMounted(render);
onBeforeUnmount(() => { if (id) (window as any).turnstile?.remove(id); });
</script>

<template>
  <div>
    <div ref="box" class="min-h-[65px]" />
    <p v-if="failed" class="text-sm text-red-600">โหลดการยืนยันตัวตนไม่สำเร็จ <button type="button" class="underline" @click="reset">ลองใหม่</button></p>
  </div>
</template>
