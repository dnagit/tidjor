// ออกจากระบบ — ถ้าอยู่ในหน้าที่ต้องล็อกอิน (middleware auth: Watchlist, ตั้งค่าบัญชี, หลังบ้าน) ให้ไปหน้าแรกก่อน
// หน้าทั่วไป (เช่น หน้าหนัง) อยู่ที่เดิม
export function useLogout() {
  const auth = useAuthStore();
  const route = useRoute();
  return async () => {
    const needsLogin = [route.meta.middleware].flat().includes('auth');
    if (needsLogin) { await navigateTo('/', { replace: true }); }
    await auth.logout();
    clearNuxtData('watchlist'); // ไม่ให้ข้อมูลค้างถึงคนที่ล็อกอินต่อในเครื่องเดียวกัน
  };
}
