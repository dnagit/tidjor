// เหรียญติดจอ: สถานะร่วมทั้งเว็บ (ยอดคงเหลือ + ข้อความ "ได้เหรียญ") — ดู backend/src/services/rewards.service.js
export interface CoinInfo {
  enabled: boolean;
  balance?: number;
  pending?: number;
  today?: { count: Record<string, number>; total: number };
  turnstileKey?: string | null;
}
const KEY = 'tj_coin_toast';

export const COIN_ERRORS: Record<string, string> = {
  not_allowed: 'ระบบเหรียญยังไม่เปิดใช้งาน',
  staff_not_allowed: 'ทีมงานติดจอแลกของรางวัลไม่ได้ ตามกติกา',
  not_ready: 'ยังอ่านไม่ครบ อ่านต่ออีกนิดนะคะ',
  human_check: 'ยืนยันตัวตนไม่สำเร็จ ลองใหม่อีกครั้ง',
  accept_required: 'กรุณายอมรับกติกาก่อน',
  account_too_new: 'บัญชีใหม่ยังแลกไม่ได้ รอให้ครบอายุบัญชีขั้นต่ำก่อน',
  name_required: 'กรุณากรอกชื่อผู้รับ',
  phone_invalid: 'เบอร์โทรไม่ถูกต้อง',
  address_required: 'กรุณากรอกที่อยู่จัดส่งให้ครบ',
  limit_reached: 'แลกของชิ้นนี้ครบจำนวนต่อคนแล้ว',
  not_enough: 'เหรียญที่ใช้ได้ยังไม่พอ',
  out_of_stock: 'ของรางวัลหมดแล้ว หรือมีการปรับราคา ลองรีเฟรชหน้า',
  not_found: 'ไม่พบรายการนี้แล้ว',
  invalid_number: 'ตัวเลขไม่ถูกต้อง',
  title_required: 'กรุณากรอกชื่อและจำนวนเหรียญ',
  invalid_image: 'ลิงก์รูปไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://)',
  reason_required: 'กรุณากรอกเหตุผล',
  already_handled: 'รายการนี้จัดการไปแล้ว',
  user_not_found: 'ไม่พบชื่อผู้ใช้นี้',
};
export const coinError = (e: any) => COIN_ERRORS[e?.data?.error]
  || (e?.statusCode === 429 ? 'ทำรายการถี่เกินไป รอสักครู่' : 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง');

export const useCoins = () => {
  const me = useState<CoinInfo | null>('coins-me', () => null);
  const toast = useState<number>('coins-toast', () => 0);
  const api = useApi();
  const auth = useAuthStore();

  async function load() {
    if (!auth.user) { me.value = null; return; }
    me.value = await api.get<CoinInfo>('/api/rewards/me').catch(() => null);
  }
  // เรียกหลัง API ที่คืน coins · afterReload = หน้ากำลังจะรีโหลด ให้แสดงหลังโหลดใหม่
  function earned(n?: number, afterReload = false) {
    if (!n) return;
    if (afterReload) {
      try { sessionStorage.setItem(KEY, String(n)); } catch { /* ปิด storage ไว้ → ไม่แสดงข้อความ แต่ได้เหรียญตามปกติ */ }
      return;
    }
    toast.value = n;
    load();
  }
  function restore() {
    try {
      const n = Number(sessionStorage.getItem(KEY));
      sessionStorage.removeItem(KEY);
      if (n > 0) toast.value = n;
    } catch { /* ไม่มี storage */ }
  }
  return { me, toast, load, earned, restore };
};
