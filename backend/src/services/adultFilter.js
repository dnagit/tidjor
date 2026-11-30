// ============================================================
// คัดหนังผู้ใหญ่จากข้อมูล TMDB (details + append_to_response=keywords)
//   'adult'  = หนังผู้ใหญ่ชัดเจน → ไม่ดึงเข้าเว็บ / ซ่อน
//   'review' = น่าสงสัย → ให้คนตรวจ ไม่ซ่อนเอง
//   null     = ปกติ
// include_adult=false ของ TMDB ไม่พอ: softcore จำนวนมากไม่ได้ติดธง adult และ /movie/popular ไม่รับตัวกรองนี้
// หนังทั่วไปที่มีคนโหวตเยอะ (เช่น 9 Songs) เข้ากลุ่ม review ไม่ใช่ adult
// ============================================================
const MAINSTREAM_VOTES = 150;
const STRONG = new Set(['softcore', 'hardcore', 'hentai', 'pink film', 'adult video', 'av idol', 'jav', 'porn', 'porno', 'gay porn', 'sexploitation']);
const WEAK = new Set(['erotic movie', 'erotic', 'pornography', 'gay pornography', 'porn star', 'unsimulated sex']);
const AV_CODE = /^[A-Z]{2,6}-\d{3,4}\b/; // รหัสหนัง AV เช่น SONE-852
const TITLE_HINT = /섹스|형수|처제|장모|엄마친구|교환|불륜|인妻|人妻|痴漢|\bsex\b|\bseks\b|\bporn|x-rated|milf|erotic/i;

export function adultLevel(d) {
  if (!d) return null;
  if (d.adult) return 'adult';
  const names = [d.title, d.name, d.original_title, d.original_name].filter(Boolean);
  if (names.some((n) => AV_CODE.test(n)) && d.original_language === 'ja' && (d.vote_count || 0) < MAINSTREAM_VOTES) return 'adult';
  const list = d.keywords?.keywords || d.keywords?.results || [];
  const kw = list.map((k) => k.name.toLowerCase());
  if (kw.some((k) => STRONG.has(k))) return (d.vote_count || 0) < MAINSTREAM_VOTES ? 'adult' : 'review';
  if (kw.some((k) => WEAK.has(k))) return 'review';
  if (names.some((n) => TITLE_HINT.test(n)) && (d.vote_count || 0) < MAINSTREAM_VOTES) return 'review';
  return null;
}

export const adultKeywords = (d) => (d.keywords?.keywords || d.keywords?.results || [])
  .map((k) => k.name.toLowerCase()).filter((k) => STRONG.has(k) || WEAK.has(k));
