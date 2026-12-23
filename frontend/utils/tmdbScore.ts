// คะแนน TMDB แสดงเมื่อมีโหวตพอ (น้อยกว่านี้ตัวเลขแกว่งมาก ไม่น่าเชื่อ)
export const TMDB_MIN_VOTES = 20;
export const showTmdb = (m: { tmdbRating?: number | null; tmdbVotes?: number | null }) =>
  m.tmdbRating != null && (m.tmdbVotes || 0) >= TMDB_MIN_VOTES;
