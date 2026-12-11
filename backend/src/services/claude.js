import Anthropic from '@anthropic-ai/sdk';

// ============================================================
// ตัวช่วยเรียก Claude ที่ใช้ร่วมกัน (รีวิว AI + ข่าว AI)
// ============================================================

export const client = new Anthropic();

// ===== ติดตามค่าใช้จ่าย (ประมาณจากราคา list ต่อ 1M token, ค้นเว็บ $10 / 1,000 ครั้ง) =====
const PRICES = {
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cacheRead: 0.01 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.10 },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.20 },
};
const SEARCH_PRICE = 0.01;
const usage = new Map(); // model → { in, out, cacheRead, cacheWrite, searches, calls }

function track(model, u) {
  if (!u) return;
  const t = usage.get(model) || { in: 0, out: 0, cacheRead: 0, cacheWrite: 0, searches: 0, calls: 0 };
  t.in += u.input_tokens || 0;
  t.out += u.output_tokens || 0;
  t.cacheRead += u.cache_read_input_tokens || 0;
  t.cacheWrite += u.cache_creation_input_tokens || 0;
  t.searches += u.server_tool_use?.web_search_requests || 0;
  t.calls += 1;
  usage.set(model, t);
}

// สรุปค่าใช้จ่ายตั้งแต่ครั้งก่อน แล้วเริ่มนับใหม่ — เรียกตอนจบแต่ละงาน
export function costReport(label) {
  let total = 0;
  const parts = [];
  for (const [model, t] of usage) {
    const p = PRICES[model] || PRICES['claude-sonnet-5-5'];
    const usd = (t.in + t.cacheWrite * 1.25) * p.in / 1e6 + t.cacheRead * p.cacheRead / 1e6 + t.out * p.out / 1e6 + t.searches * SEARCH_PRICE;
    total += usd;
    parts.push(`${model.replace('claude-', '')}: ${t.calls} ครั้ง, in ${Math.round((t.in + t.cacheRead + t.cacheWrite) / 1000)}k out ${Math.round(t.out / 1000)}k tok, ค้นเว็บ ${t.searches} = $${usd.toFixed(3)}`);
  }
  usage.clear();
  if (parts.length) console.log(`[cost] ${label} ≈ $${total.toFixed(3)} (${parts.join(' · ')})`);
  return total;
}

export const isHaiku = (m) => m.startsWith('claude-haiku');
// ถ้าโมเดลปฏิเสธคำขอ ให้ API ส่งต่อไปโมเดลสำรองให้อัตโนมัติ
// (Haiku ไม่มี server-side fallback — ห้ามส่ง fallbacks ไป)
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
export const fallbackFor = (m) => (isHaiku(m) ? {} : FALLBACK);
// web search รุ่น dynamic filtering (20260209) ใช้ได้กับ Sonnet/Opus — Haiku ใช้รุ่นพื้นฐาน
const searchToolFor = (m) => (isHaiku(m) ? 'web_search_20250305' : 'web_search_20260209');

// ค้นเว็บแล้วสรุปเป็นโน้ต — วนต่อเมื่อเจอ pause_turn (server-side loop ครบรอบ)
// คืน { notes, sources: Map<url, {name, url}> } หรือ null ถ้าโมเดลปฏิเสธ
export async function webResearch(prompt, { model, maxSearches = 5 }) {
  const messages = [{ role: 'user', content: prompt }];
  let response;

  for (let i = 0; i < 4; i++) {
    response = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      ...fallbackFor(model),
      output_config: { effort: 'medium' },
      tools: [{ type: searchToolFor(model), name: 'web_search', max_uses: maxSearches }],
      messages,
    });
    track(model, response.usage);
    if (response.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: response.content });
  }
  if (response.stop_reason === 'refusal') return null;

  // web search รุ่นใหม่อ่านผลผ่าน code execution → ข้อความไม่มี citations แนบมา
  // จึงเก็บ URL จากผลค้นหาทุกรอบไว้ แล้วให้ขั้นเขียนเลือกเฉพาะที่ใช้จริง
  const sources = new Map();
  for (const turn of [...messages.slice(1).map((m) => m.content), response.content]) {
    for (const block of turn) {
      if (block.type !== 'web_search_tool_result' || !Array.isArray(block.content)) continue;
      for (const r of block.content) {
        if (r.url && !sources.has(r.url)) sources.set(r.url, { name: r.title || new URL(r.url).hostname, url: r.url });
      }
    }
  }
  const notes = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { notes, sources };
}

// ขอคำตอบเป็น JSON ตาม schema — คืน null ถ้าโมเดลไม่ได้ตอบจบ (refusal / max_tokens)
export async function writeJson({ model, system, prompt, schema, effort = 'medium' }) {
  const response = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    ...fallbackFor(model),
    output_config: { effort, format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content: prompt }],
  });
  track(model, response.usage);
  if (response.stop_reason !== 'end_turn') return null;
  const text = response.content.find((b) => b.type === 'text')?.text;
  return text ? JSON.parse(text) : null;
}
