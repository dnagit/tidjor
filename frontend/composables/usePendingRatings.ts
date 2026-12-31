// คะแนน (และความเห็นสั้น) ที่กดไว้ตอนยังไม่เข้าสู่ระบบ — เก็บใน localStorage แล้วส่งให้อัตโนมัติเมื่อเข้าสู่ระบบ (plugins/pending-ratings.client.ts)
// ใช้ร่วมกัน: ช่องให้คะแนนในหน้าเรื่อง (QuickRate) + หน้าโหวตหนังแห่งปี
export interface PendingRating { movieId: string; rating: number; content?: string; title: string; at: number }
const KEY = 'tj_pending_ratings';
const LEGACY = ['tj_pending_best_2026'];
const MAX_AGE = 30 * 864e5; // เก่ากว่า 30 วันทิ้ง

function read(): PendingRating[] {
  if (typeof localStorage === 'undefined') return [];
  let list: PendingRating[] = [];
  try { list = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { list = []; }
  for (const k of LEGACY) { // ย้ายจากหน้าโหวตเวอร์ชันแรก
    try {
      const old = JSON.parse(localStorage.getItem(k) || '[]');
      for (const o of old) if (!list.some((x) => x.movieId === o.movieId)) list.push({ ...o, at: o.at || Date.now() });
      localStorage.removeItem(k);
    } catch { /* ignore */ }
  }
  return list.filter((x) => x?.movieId && x.rating >= 1 && x.rating <= 10 && Date.now() - (x.at || 0) < MAX_AGE);
}

export function usePendingRatings() {
  const items = useState<PendingRating[]>('pending-ratings', () => []);
  const loaded = useState('pending-ratings-loaded', () => false);
  const flash = useState<string>('flash', () => '');

  const load = () => { if (!loaded.value && import.meta.client) { items.value = read(); loaded.value = true; } };
  const save = () => {
    try { if (items.value.length) localStorage.setItem(KEY, JSON.stringify(items.value)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  };
  function put(p: Omit<PendingRating, 'at'>) {
    load();
    const prev = items.value.find((x) => x.movieId === p.movieId);
    items.value = [...items.value.filter((x) => x.movieId !== p.movieId), { ...prev, ...p, at: Date.now() }];
    save();
  }
  function note(movieId: string, content: string) {
    load();
    items.value = items.value.map((x) => (x.movieId === movieId ? { ...x, content } : x));
    save();
  }
  const get = (movieId: string) => { load(); return items.value.find((x) => x.movieId === movieId); };

  // ส่งทั้งหมด (เรียกเมื่อเข้าสู่ระบบแล้ว) → จำนวนที่ส่งสำเร็จ
  let flushing = false;
  async function flush(): Promise<number> {
    load();
    if (flushing || !items.value.length) return 0;
    flushing = true;
    const api = useApi();
    const { earned } = useCoins();
    let ok = 0;
    try {
      for (const p of [...items.value]) {
        try {
          const r = await api.post<any>('/api/reviews', { movieId: p.movieId, rating: p.rating, ...(p.content ? { content: p.content } : {}) });
          earned(r?.coins);
          items.value = items.value.filter((x) => x.movieId !== p.movieId);
          ok++;
        } catch (e: any) {
          // เรื่องถูกลบ/ข้อมูลผิด → ทิ้ง ไม่ต้องลองซ้ำ · เน็ตหลุด → เก็บไว้ลองใหม่
          if (e?.statusCode && e.statusCode >= 400 && e.statusCode < 500 && e.statusCode !== 401) items.value = items.value.filter((x) => x.movieId !== p.movieId);
        }
      }
      save();
    } finally { flushing = false; }
    if (ok) {
      flash.value = ok === 1 ? '✓ บันทึกคะแนนที่ให้ไว้แล้ว' : `✓ บันทึกคะแนนที่ให้ไว้ ${ok} เรื่องแล้ว`;
      track('pending_ratings_flush', { count: ok });
    }
    return ok;
  }
  return { items, load, put, note, get, flush, flash };
}
