// URL หน้ารายละเอียด: หนัง → /movies/{slug}, ซีรีส์ → /series/{slug}
export function mediaPath(m: { slug: string; mediaType?: string | null }) {
  return `${m.mediaType === 'tv' ? '/series' : '/movies'}/${m.slug}`;
}

// วันที่แบบไทย "3 ม.ค. 2570" จาก "2027-01-03"
export function thaiDate(s?: string | null) {
  if (!s) return '';
  return new Date(`${s.slice(0, 10)}T00:00:00Z`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
