// กู้สถานะล็อกอินตอนเปิดเว็บ (token อยู่ใน localStorage — server ไม่รู้ว่าล็อกอินอยู่)
// - หน้าที่ server สร้างมา: รอให้หน้าพร้อมก่อน (onNuxtReady) ไม่งั้นปุ่มมุมขวาบนไม่ตรงกับที่ server ส่ง (hydration mismatch)
//   และไม่ต้องรอ API ก่อนหน้าจะกดได้
// - หน้าที่ปิด SSR (/admin, /watchlist, /account): กู้ให้เสร็จก่อนแสดงหน้า
export default defineNuxtPlugin(async (nuxtApp) => {
  const auth = useAuthStore();
  // ต้องมีวงเล็บปีกกา — "if (..) a; else await b;" ถูก Nuxt แปลงผิด (ทำ await ทั้งสองทาง)
  if (nuxtApp.payload.serverRendered) {
    onNuxtReady(() => { auth.hydrate(); });
    return;
  }
  await auth.hydrate();
});
