<script setup lang="ts">
// คอมเมนต์ใต้รีวิว + ตอบกลับ 1 ชั้น
const props = defineProps<{ reviewId: string }>();
const emit = defineEmits<{ (e: 'count', n: number): void }>();
const auth = useAuthStore();
const api = useApi();
const route = useRoute();
const MAX = 1000;

const items = ref<any[]>([]);
const loading = ref(true);
const failed = ref(false);
const content = ref('');
const replyTo = ref<any>(null); // คอมเมนต์หลักที่กำลังตอบ
const replyTarget = ref<any>(null); // คอมเมนต์ที่กด "ตอบกลับ" (อาจเป็นคำตอบ)
const reply = ref('');
const { earned } = useCoins();
const sending = ref(false);
const error = ref('');

async function load() {
  loading.value = true;
  failed.value = false;
  try { items.value = (await api.get<{ items: any[] }>(`/api/comments/review/${props.reviewId}`)).items; }
  catch { failed.value = true; }
  finally { loading.value = false; }
}
onMounted(load);

const ERRORS: Record<string, string> = { too_fast: 'ส่งถี่เกินไป รอสักครู่แล้วลองใหม่', too_long: `ยาวได้ไม่เกิน ${MAX} ตัวอักษร`, not_found: 'รีวิวนี้ถูกลบไปแล้ว', parent_not_found: 'คอมเมนต์ที่จะตอบถูกลบไปแล้ว' };
async function send(text: string, parentId?: string) {
  if (!text.trim() || sending.value) { return null; }
  sending.value = true;
  error.value = '';
  try {
    const c = await api.post<any>('/api/comments', { reviewId: props.reviewId, content: text, parentId });
    emit('count', c.commentCount);
    earned(c.coins);
    track('comment', { content_type: 'review', item_id: props.reviewId, reply: !!parentId });
    return c;
  } catch (e: any) {
    error.value = ERRORS[e?.data?.error] || 'ส่งไม่สำเร็จ ลองใหม่อีกครั้ง';
    return null;
  } finally { sending.value = false; }
}
async function sendMain() {
  const c = await send(content.value);
  if (c) { items.value.push(c); content.value = ''; }
}
async function sendReply() {
  const c = await send(reply.value, replyTarget.value.id);
  if (c) { replyTo.value.replies.push(c); reply.value = ''; replyTo.value = null; }
}
function startReply(top: any, target: any) {
  const same = replyTo.value === top && replyTarget.value === target;
  replyTo.value = same ? null : top;
  replyTarget.value = target;
  reply.value = same || top === target ? '' : `@${target.user.displayName} `;
  error.value = '';
  if (!same) { nextTick(() => document.getElementById(`reply-${top.id}`)?.focus()); }
}
async function remove(c: any) {
  if (!confirm('ลบความคิดเห็นนี้?')) { return; }
  error.value = '';
  try {
    const r = await api.delete<any>(`/api/comments/${c.id}`);
    emit('count', r.commentCount);
    await load();
  } catch { error.value = 'ลบไม่สำเร็จ ลองใหม่อีกครั้ง'; }
}
const canDelete = (c: any) => auth.user && c.user && (c.user.id === auth.user.id || auth.isModerator);
const when = (d: string) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const rows = computed(() => items.value.map((top) => ({ top, all: [top, ...top.replies] })));
</script>

<template>
  <div class="mt-3 pt-4 border-t border-gray-100">
    <p v-if="loading && !items.length" class="text-sm text-gray-500">กำลังโหลดความคิดเห็น...</p>
    <p v-else-if="failed" class="text-sm text-gray-600">โหลดความคิดเห็นไม่สำเร็จ <button type="button" class="text-brand-700 underline" @click="load">ลองใหม่</button></p>
    <template v-else>
      <p v-if="!items.length" class="text-sm text-gray-500 mb-3">ยังไม่มีความคิดเห็น</p>
      <div v-for="{ top, all } in rows" :key="top.id" class="mb-4">
        <div v-for="c in all" :key="c.id" class="flex gap-2.5" :class="c !== top && 'ml-8 md:ml-11 mt-3'">
          <template v-if="c.user">
            <img v-if="c.user.avatarUrl" :src="c.user.avatarUrl" width="32" height="32" alt="" class="w-8 h-8 rounded-full object-cover shrink-0" />
            <span v-else class="w-8 h-8 rounded-full bg-brand-500 text-white flex items-center justify-center font-bold text-xs shrink-0">{{ c.user.displayName?.[0]?.toUpperCase() }}</span>
            <div class="min-w-0 flex-1">
              <p class="text-sm break-words">
                <NuxtLink :to="`/u/${c.user.username}`" class="font-semibold hover:text-brand-600">{{ c.user.displayName }}</NuxtLink>
                <span class="text-gray-500 text-xs ml-2 whitespace-nowrap">{{ when(c.createdAt) }}</span>
              </p>
              <p class="text-sm text-gray-800 whitespace-pre-line break-words mt-0.5">{{ c.content }}</p>
              <div class="flex gap-3 text-xs font-medium text-gray-500 mt-0.5">
                <button v-if="auth.isAuthenticated" type="button" class="py-1 hover:text-brand-700" @click="startReply(top, c)">ตอบกลับ</button>
                <button v-if="canDelete(c)" type="button" class="py-1 hover:text-red-600" @click="remove(c)">ลบ</button>
              </div>
            </div>
          </template>
          <p v-else class="text-sm text-gray-500 italic py-1">ความคิดเห็นนี้ถูกลบแล้ว</p>
        </div>
        <form v-if="replyTo === top" class="ml-8 md:ml-11 mt-2" @submit.prevent="sendReply">
          <textarea :id="`reply-${top.id}`" v-model="reply" rows="2" :maxlength="MAX" class="input text-sm" :aria-label="`ตอบกลับ ${replyTarget?.user?.displayName || ''}`" placeholder="เขียนคำตอบ..." />
          <div class="flex gap-2 mt-1.5">
            <button type="submit" class="btn-primary text-sm" :disabled="sending || !reply.trim()">{{ sending ? 'กำลังส่ง...' : 'ตอบกลับ' }}</button>
            <button type="button" class="btn-ghost text-sm" @click="replyTo = null">ยกเลิก</button>
          </div>
        </form>
      </div>

      <form v-if="auth.isAuthenticated && !replyTo" @submit.prevent="sendMain">
        <textarea v-model="content" rows="2" :maxlength="MAX" class="input text-sm" aria-label="เขียนความคิดเห็น" placeholder="คิดยังไงกับรีวิวนี้?" />
        <button type="submit" class="btn-primary text-sm mt-1.5" :disabled="sending || !content.trim()">{{ sending ? 'กำลังส่ง...' : 'ส่งความคิดเห็น' }}</button>
      </form>
      <p v-else-if="!auth.isAuthenticated" class="text-sm text-gray-600">
        <NuxtLink :to="`/auth/login?next=${encodeURIComponent(`${route.path}#review-${reviewId}`)}`" class="text-brand-700 underline">เข้าสู่ระบบ</NuxtLink> เพื่อแสดงความคิดเห็น
      </p>
      <p v-if="error" role="alert" class="text-sm text-red-600 mt-2">{{ error }}</p>
    </template>
  </div>
</template>
