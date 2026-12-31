<script setup lang="ts">
// ให้คะแนนในคลิกเดียว — กดดาวแล้วบันทึกทันที แล้วชวนเขียนสั้น ๆ "ชอบอะไรในเรื่องนี้?" (ไม่บังคับ)
// ยังไม่เข้าสู่ระบบ: เก็บคะแนน/ข้อความไว้ก่อน (usePendingRatings) แล้วส่งให้อัตโนมัติหลังเข้าสู่ระบบ
// dark = วางในส่วนหัวหน้าเรื่อง (พื้นมืด)
// anchorId: id ของกล่อง (ลิงก์ #rate) — หน้าเรื่องวาง 2 จุดตามขนาดจอ ทำงานเฉพาะกล่องที่มองเห็น
const props = defineProps<{ movie: any; myRating?: number | null; hasText?: boolean; dark?: boolean; anchorId?: string }>();
const emit = defineEmits<{ (e: 'rated', rating: number, stats?: any): void; (e: 'write'): void; (e: 'noted', content: string): void }>();
const NOTE_MAX = 280;
const auth = useAuthStore();
const api = useApi();
const route = useRoute();
const pending = usePendingRatings();
const { earned } = useCoins();

const rating = ref(props.myRating || 0);
const saving = ref(false);
const saved = ref(false);
const waiting = ref(false); // กดไว้แล้วแต่ยังไม่เข้าสู่ระบบ
const showNote = ref(false);
const noteSent = ref(false);
const note = ref('');
const showInvite = ref(false);
const noun = computed(() => (props.movie.mediaType === 'tv' ? 'ซีรีส์' : 'หนัง'));
const name = computed(() => props.movie.titleTh || props.movie.title);
const inviteText = computed(() => `${name.value} เรื่องนี้ให้กี่ดาว? มาให้คะแนนกันหน่อย ⭐`);
const loginNext = computed(() => encodeURIComponent(`${route.path}#rate`));

// เปิดมาจากลิงก์ชวนให้คะแนน (#rate) → ไฮไลต์กล่องนี้สักครู่ให้รู้ว่าต้องกดตรงไหน
const highlight = ref(false);
const root = ref<HTMLElement | null>(null);
onMounted(() => {
  // กดไว้ก่อนเข้าสู่ระบบ (ยังไม่ได้ส่ง) → แสดงคะแนนที่กดไว้
  const p = pending.get(props.movie.id);
  if (p && !auth.isAuthenticated) { rating.value = p.rating; waiting.value = true; noteSent.value = !!p.content; }
  if (location.hash !== '#rate' || !root.value?.offsetParent) return; // กล่องที่ซ่อนอยู่ (อีกขนาดจอ) ไม่ต้องทำ
  highlight.value = true;
  track('open_rate_invite', mediaParams(props.movie));
  setTimeout(() => root.value?.scrollIntoView({ block: 'center' }), 150);
  setTimeout(() => (highlight.value = false), 4000);
});
watch(() => props.myRating, (v) => { if (v) { rating.value = v; waiting.value = false; } });
watch(() => auth.isAuthenticated, (ok) => { if (ok) waiting.value = false; });

async function rate(n: number) {
  rating.value = n;
  showNote.value = !props.hasText && !noteSent.value;
  track('rate', { ...mediaParams(props.movie), rating: n, logged_in: auth.isAuthenticated });
  if (!(await auth.ensure())) {
    pending.put({ movieId: props.movie.id, rating: n, title: name.value });
    waiting.value = true;
    return;
  }
  saving.value = true;
  try {
    const r = await api.post<any>('/api/reviews', { movieId: props.movie.id, rating: n });
    saved.value = true;
    emit('rated', n, r?.movieStats);
    earned(r?.coins);
  } finally { saving.value = false; }
}

async function sendNote() {
  const content = note.value.trim().slice(0, NOTE_MAX);
  if (!content || !rating.value) return;
  if (!auth.isAuthenticated) {
    pending.note(props.movie.id, content);
    noteSent.value = true;
    showNote.value = false;
    return;
  }
  saving.value = true;
  try {
    const r = await api.post<any>('/api/reviews', { movieId: props.movie.id, rating: rating.value, content });
    earned(r?.coins);
    noteSent.value = true;
    showNote.value = false;
    emit('noted', content);
    track('rate_note', mediaParams(props.movie));
  } finally { saving.value = false; }
}
</script>

<template>
  <div :id="anchorId" ref="root" class="rounded-2xl p-4 transition duration-500 scroll-mt-28"
    :class="[dark ? 'bg-white/10 text-white' : 'card', highlight && (dark ? 'ring-4 ring-brand-400' : 'ring-4 ring-brand-300 bg-brand-50')]">
    <div class="flex items-baseline justify-between gap-2 mb-1">
      <p class="font-semibold">{{ rating ? 'คะแนนของคุณ' : `ดู${noun}เรื่องนี้แล้ว? ให้คะแนนเลย` }}</p>
      <span v-if="rating" class="font-bold tabular-nums shrink-0" :class="dark ? 'text-brand-300' : 'text-brand-700'">{{ rating }}/10</span>
    </div>
    <StarRating :model-value="rating" fluid :dark="dark" :show-value="false" @update:model-value="rate" />

    <!-- ยังไม่เข้าสู่ระบบ: คะแนนเก็บไว้แล้ว -->
    <div v-if="waiting" class="mt-2 text-sm">
      <p :class="dark ? 'text-white/80' : 'text-gray-700'">เก็บคะแนนไว้แล้ว · เข้าสู่ระบบเพื่อบันทึก <span :class="dark ? 'text-white/50' : 'text-gray-500'">(ไม่หาย)</span></p>
      <div class="flex gap-2 mt-2">
        <NuxtLink :to="`/auth/register?next=${loginNext}`" class="btn bg-brand-500 hover:bg-brand-600 text-ink font-semibold !py-1.5 !px-3 text-sm">สมัครฟรี</NuxtLink>
        <NuxtLink :to="`/auth/login?next=${loginNext}`" class="btn !py-1.5 !px-3 text-sm" :class="dark ? 'border border-white/30 hover:bg-white/10' : 'btn-outline'">เข้าสู่ระบบ</NuxtLink>
      </div>
    </div>
    <p v-else-if="saved" class="text-sm mt-2" :class="dark ? 'text-green-300' : 'text-green-700'">
      ✓ บันทึก {{ rating }}/10 แล้ว ·
      <button type="button" class="underline" :class="dark ? 'text-brand-300' : 'text-brand-600'" @click="emit('write')">เขียนรีวิวเต็ม</button>
    </p>
    <p v-else class="text-xs mt-1" :class="dark ? 'text-white/60' : 'text-gray-500'">{{ highlight ? '👆 แตะดาวเพื่อให้คะแนนได้เลย' : 'กดดาวครั้งเดียว ไม่ต้องเขียนข้อความ' }}{{ saving ? ' · กำลังบันทึก...' : '' }}</p>

    <!-- ความเห็นสั้น ๆ หลังกดดาว -->
    <form v-if="showNote && rating" class="mt-3" @submit.prevent="sendNote">
      <label :for="`qr-note-${anchorId || movie.id}`" class="text-sm font-medium">ชอบอะไรในเรื่องนี้? <span class="font-normal" :class="dark ? 'text-white/50' : 'text-gray-400'">(ไม่บังคับ ห้ามสปอยล์)</span></label>
      <div class="flex gap-2 mt-1.5">
        <input :id="`qr-note-${anchorId || movie.id}`" v-model="note" type="text" :maxlength="NOTE_MAX" placeholder="ประโยคเดียวก็พอ"
          class="flex-1 min-w-0 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2"
          :class="dark ? 'bg-white/10 border border-white/20 text-white placeholder-white/40 focus:ring-brand-400' : 'border border-gray-200 focus:ring-brand-300'" />
        <button type="submit" class="btn bg-brand-500 hover:bg-brand-600 text-ink font-semibold !py-2 !px-3 text-sm shrink-0" :disabled="saving || !note.trim()">ส่ง</button>
      </div>
      <button type="button" class="text-xs mt-1.5" :class="dark ? 'text-white/50' : 'text-gray-500'" @click="showNote = false">ข้าม</button>
    </form>
    <p v-else-if="noteSent" class="text-xs mt-2" :class="dark ? 'text-white/60' : 'text-gray-500'">✓ {{ waiting ? 'เก็บความเห็นไว้แล้ว จะส่งให้หลังเข้าสู่ระบบ' : 'ส่งความเห็นแล้ว ขอบคุณค่ะ' }}</p>

    <div class="mt-3 pt-3 border-t" :class="dark ? 'border-white/10' : 'border-gray-100'">
      <button v-if="!showInvite" type="button" class="text-sm font-medium flex items-center gap-1.5" :class="dark ? 'text-brand-300' : 'text-brand-700'" @click="showInvite = true">
        <Icon name="share" class="w-4 h-4" /> ชวนเพื่อนมาให้คะแนน
      </button>
      <div v-else>
        <p class="text-xs mb-2" :class="dark ? 'text-white/60' : 'text-gray-500'">เพื่อนเปิดลิงก์แล้วจะเจอช่องให้ดาวทันที</p>
        <ShareButtons :title="`${name} - ติดจอ`" :path="mediaPath(movie)" hash="#rate" :text="inviteText" content-type="rate_invite" :item-id="movie.slug" />
      </div>
    </div>
  </div>
</template>
