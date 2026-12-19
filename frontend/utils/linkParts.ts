// [ข้อความ](/path) = ลิงก์ไปหน้าในเว็บเท่านั้น (ลิงก์ภายนอกแสดงเป็นข้อความตามเดิม) — ใช้ในเนื้อข่าวและบทนำของลิสต์
export function linkParts(text: string): { t: string; to?: string }[] {
  const out: { t: string; to?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(/\[([^\]\n]+)\]\((\/(?!\/)[^\s)]*)\)/g)) {
    if (m.index! > last) out.push({ t: text.slice(last, m.index) });
    out.push({ t: m[1], to: m[2] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  return out;
}
