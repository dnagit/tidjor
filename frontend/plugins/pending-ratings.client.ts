// เข้าสู่ระบบแล้ว (จากหน้าไหนก็ได้) → ส่งคะแนนที่กดไว้ตอนยังไม่เข้าสู่ระบบ
export default defineNuxtPlugin(() => {
  const auth = useAuthStore();
  const pending = usePendingRatings();
  onNuxtReady(() => {
    pending.load();
    watch(() => auth.isAuthenticated, (ok) => { if (ok) pending.flush(); }, { immediate: true });
  });
});
