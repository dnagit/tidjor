// ปฏิทินรายเดือน /upcoming/series/2026-12 และ /upcoming/movies/2026-12 — ใช้ร่วมกันระหว่างหน้าเว็บกับ sitemap
export type CalendarKind = 'series' | 'movies';

const pad = (n: number) => String(n).padStart(2, '0');

// เดือนในรูป YYYY-MM ห่างจากเดือนนี้ offset เดือน (ใช้เวลาไทย)
export function monthKey(offset = 0, now = Date.now()) {
  const d = new Date(now + 7 * 3600 * 1000); // Asia/Bangkok
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
}

export function shiftMonth(key: string, offset: number) {
  const [y, m] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
}

// เดือนที่มีหน้า: ตั้งแต่ ม.ค. 2025 ถึง 12 เดือนข้างหน้า
export function isValidMonth(key: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return false;
  return key >= '2025-01' && key <= monthKey(12);
}

const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

// "ธันวาคม 2569"
export function thaiMonth(key: string) {
  const [y, m] = key.split('-').map(Number);
  return `${TH_MONTHS[m - 1]} ${y + 543}`;
}

// หน้าแยกภาษา: /upcoming/series/2026-12/korean
export const CALENDAR_LANGS = [
  { slug: 'korean', code: 'ko' },
  { slug: 'chinese', code: 'zh' },
  { slug: 'japanese', code: 'ja' },
  { slug: 'thai', code: 'th' },
  { slug: 'western', code: 'en' },
] as const;

export function calendarPath(kind: CalendarKind, key: string, lang?: string) {
  const l = lang && CALENDAR_LANGS.find((x) => x.code === lang || x.slug === lang);
  return `/upcoming/${kind}/${key}${l ? `/${l.slug}` : ''}`;
}

// เดือนที่ลิงก์จากหน้า /upcoming และอยู่ใน sitemap: ย้อนหลัง 2 เดือน ถึงล่วงหน้า 3 เดือน
export const CALENDAR_OFFSETS = [-2, -1, 0, 1, 2, 3];
