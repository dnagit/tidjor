// หน้ารวมตามหมวด/ภาษา เช่น "หนังสยองขวัญ", "ซีรีส์เกาหลี" — ชื่อและ URL ใช้ร่วมกันทั้งเว็บ
export const LANG_NAMES: Record<string, string> = { th: 'ไทย', ko: 'เกาหลี', ja: 'ญี่ปุ่น', zh: 'จีน', en: 'ฝรั่ง', hi: 'อินเดีย' };

// หมวดที่ไม่ทำเป็นหน้ารวม
export const HIDDEN_GENRES = ['new-release', 'news', 'talk'];

export function landingName(o: { type?: string; genreName?: string; lang?: string }) {
  const kind = o.type === 'tv' ? 'ซีรีส์' : o.type === 'movie' ? 'หนัง' : 'หนังและซีรีส์';
  return `${kind}${o.genreName || ''}${(o.lang && LANG_NAMES[o.lang]) || ''}`;
}

// ลำดับ parameter ต้องตรงกับ canonical ใน app.vue (type, genre, lang, page)
export function landingPath(o: { type?: string; genre?: string; lang?: string; page?: number }) {
  const p = new URLSearchParams();
  if (o.type === 'movie') p.set('type', 'movie');
  if (o.genre) p.set('genre', o.genre);
  if (o.lang) p.set('lang', o.lang);
  if (o.page && o.page > 1) p.set('page', String(o.page));
  const qs = p.toString();
  return `${o.type === 'tv' ? '/series' : '/movies'}${qs ? `?${qs}` : ''}`;
}
