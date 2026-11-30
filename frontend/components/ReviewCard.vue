<script setup lang="ts">
const props = defineProps<{
  liked?: boolean;
  review: {
    id: string;
    rating: number;
    title?: string;
    content: string;
    hasSpoiler: boolean;
    likeCount: number;
    commentCount?: number;
    createdAt: string;
    sources?: { name: string; url: string }[] | null;
    user: { id?: string; username: string; displayName: string; avatarUrl?: string; isBot?: boolean };
  };
}>();
const auth = useAuthStore();
const api = useApi();
const route = useRoute();
const showSpoiler = ref(false);
const isMine = computed(() => !!auth.user && props.review.user.username === auth.user.username);
const toLogin = () => navigateTo(`/auth/login?next=${encodeURIComponent(`${route.path}#review-${props.review.id}`)}`);

// ===== ถูกใจ =====
const liked = ref(!!props.liked);
const likes = ref(props.review.likeCount);
const liking = ref(false);
watch(() => props.liked, (v) => { liked.value = !!v; });
async function toggleLike() {
  if (liking.value) { return; }
  if (!(await auth.ensure())) { return toLogin(); }
  if (isMine.value) { return; }
  const before = { liked: liked.value, likes: likes.value };
  liking.value = true;
  liked.value = !before.liked; // เปลี่ยนทันที ถ้าบันทึกไม่ได้ค่อยคืนค่า
  likes.value += liked.value ? 1 : -1;
  try {
    const r = await api.post<{ liked: boolean; likeCount: number }>(`/api/reviews/${props.review.id}/like`);
    liked.value = r.liked;
    likes.value = r.likeCount;
    if (r.liked) { track('like_review', { item_id: props.review.id, ai: !!props.review.user.isBot }); }
  } catch {
    liked.value = before.liked;
    likes.value = before.likes;
  } finally { liking.value = false; }
}

// ===== คอมเมนต์ (โหลดเมื่อกดเปิด / เปิดมาจากแจ้งเตือน) =====
const showComments = ref(false);
const comments = ref(props.review.commentCount || 0);
onMounted(() => {
  watch(() => route.hash, (h) => { if (h === `#review-${props.review.id}`) { showComments.value = true; } }, { immediate: true });
});
</script>

<template>
  <article :id="`review-${review.id}`" class="card p-4 scroll-mt-24">
    <header class="flex items-start gap-3 mb-3">
      <img v-if="review.user.avatarUrl" :src="review.user.avatarUrl" alt="" class="w-10 h-10 rounded-full shrink-0 object-cover" />
      <div v-else class="w-10 h-10 rounded-full bg-brand-500 text-white flex items-center justify-center font-bold shrink-0">
        {{ review.user.displayName?.[0]?.toUpperCase() }}
      </div>
      <div class="flex-1 min-w-0">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <NuxtLink :to="`/u/${review.user.username}`" class="font-semibold hover:text-brand-600 truncate">
            {{ review.user.displayName }}
          </NuxtLink>
          <AiBadge v-if="review.user.isBot" />
        </div>
        <p class="text-xs text-gray-500">
          {{ new Date(review.createdAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' }) }}
        </p>
      </div>
      <div class="flex flex-col items-end gap-0.5 shrink-0">
        <span class="font-bold text-brand-700 whitespace-nowrap">★ {{ review.rating }}<span class="text-xs text-gray-500 font-normal">/10</span></span>
        <!-- ดาว 10 ดวงแสดงเฉพาะจอกว้าง (มือถือแคบเกิน) -->
        <StarRating :model-value="review.rating" readonly size="sm" class="hidden sm:inline-flex" />
      </div>
    </header>

    <h4 v-if="review.title" class="font-bold mb-1 break-words">{{ review.title }}</h4>

    <div v-if="review.hasSpoiler && !showSpoiler" class="bg-yellow-50 border border-yellow-200 rounded p-3 text-sm">
      ⚠️ รีวิวนี้มีเนื้อหาสปอยล์
      <button @click="showSpoiler = true" class="ml-2 underline text-brand-600">แสดงเนื้อหา</button>
    </div>
    <p v-else class="text-gray-700 whitespace-pre-line leading-relaxed break-words">{{ review.content }}</p>

    <p v-if="review.sources?.length" class="mt-3 text-xs text-gray-500">
      อ้างอิงจาก:
      <template v-for="(s, i) in review.sources" :key="s.url">
        <a :href="s.url" target="_blank" rel="noopener nofollow" class="underline hover:text-brand-600">{{ s.name }}</a><span v-if="i < review.sources.length - 1">, </span>
      </template>
    </p>

    <footer class="flex items-center gap-1 mt-3 pt-2 border-t text-sm">
      <button type="button" class="inline-flex items-center gap-1.5 rounded-full px-3 py-2 font-medium transition disabled:cursor-default"
        :class="liked ? 'text-brand-700 bg-brand-50' : 'text-gray-600 enabled:hover:bg-gray-100'"
        :aria-pressed="liked" :disabled="isMine" :title="isMine ? 'รีวิวของคุณเอง' : undefined" @click="toggleLike">
        <Icon name="like" class="w-[18px] h-[18px]" :filled="liked" />ถูกใจ<span v-if="likes">{{ likes.toLocaleString('th-TH') }}</span>
      </button>
      <button type="button" class="inline-flex items-center gap-1.5 rounded-full px-3 py-2 font-medium text-gray-600 hover:bg-gray-100 transition"
        :aria-expanded="showComments" @click="showComments = !showComments">
        <Icon name="comment" class="w-[18px] h-[18px]" />คอมเมนต์<span v-if="comments">{{ comments.toLocaleString('th-TH') }}</span>
      </button>
    </footer>
    <ReviewComments v-if="showComments" :review-id="review.id" @count="comments = $event" />
  </article>
</template>
