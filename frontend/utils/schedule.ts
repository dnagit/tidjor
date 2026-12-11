// ตารางซีรีส์ออนรายวัน /schedule (วันนี้) และ /schedule/monday … /schedule/sunday
export const DAYS = [
  { slug: 'sunday', th: 'วันอาทิตย์', short: 'อา.' },
  { slug: 'monday', th: 'วันจันทร์', short: 'จ.' },
  { slug: 'tuesday', th: 'วันอังคาร', short: 'อ.' },
  { slug: 'wednesday', th: 'วันพุธ', short: 'พ.' },
  { slug: 'thursday', th: 'วันพฤหัสบดี', short: 'พฤ.' },
  { slug: 'friday', th: 'วันศุกร์', short: 'ศ.' },
  { slug: 'saturday', th: 'วันเสาร์', short: 'ส.' },
] as const;

// ลำดับที่แสดง: จันทร์ → อาทิตย์
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

// วันนี้ (เวลาไทย) 0=อาทิตย์
export function todayIndex(now = Date.now()) {
  return new Date(now + 7 * 3600 * 1000).getUTCDay();
}

export function dayIndex(slug: string) {
  return DAYS.findIndex((d) => d.slug === slug);
}

export function schedulePath(day?: number) {
  return day === undefined ? '/schedule' : `/schedule/${DAYS[day].slug}`;
}
