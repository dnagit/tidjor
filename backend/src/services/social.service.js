import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import prisma from '../config/prisma.js';
import { calendarItems, scheduleItems } from '../controllers/movie.controller.js';

// ============================================================
// ระบบสร้างโพสต์สำหรับ Facebook / LINE / Pantip (หน้าแอดมิน /admin/social)
//   ข้อความจาก template (ไม่ใช้ AI — ไม่มีค่าใช้จ่าย) + รูปปกรวมโปสเตอร์ 1080×1080 + ลิงก์กลับเว็บพร้อม UTM
//   แอดมินคัดลอกไปโพสต์เอง (ระบบไม่โพสต์แทน)
// ============================================================

const SITE = (process.env.SITE_URL || process.env.FRONTEND_URL || 'https://tid-jor.com').replace(/\/+$/, '');
const BKK = 7 * 3600 * 1000;
const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const DAY_SLUGS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const LANG = { ko: { th: 'เกาหลี', slug: 'korean' }, zh: { th: 'จีน', slug: 'chinese' }, th: { th: 'ไทย', slug: 'thai' }, ja: { th: 'ญี่ปุ่น', slug: 'japanese' } };

export const PLATFORMS = ['facebook', 'line', 'pantip'];
export const KINDS = [
  { key: 'today', label: '📺 ซีรีส์ออนวันนี้' },
  { key: 'tomorrow', label: '📺 ซีรีส์ออนพรุ่งนี้' },
  { key: 'month-ko', label: '🇰🇷 ซีรีส์เกาหลีใหม่เดือนนี้' },
  { key: 'month-zh', label: '🇨🇳 ซีรีส์จีนใหม่เดือนนี้' },
  { key: 'month-th', label: '🇹🇭 ซีรีส์ไทยใหม่เดือนนี้' },
  { key: 'movies-week', label: '🎬 หนังเข้าโรงสัปดาห์นี้' },
  { key: 'news', label: '📰 ข่าวล่าสุด' },
];

const bkkNow = () => new Date(Date.now() + BKK);
const monthKey = () => bkkNow().toISOString().slice(0, 7);
const monthTh = (key) => `${MONTHS[+key.slice(5, 7) - 1]} ${+key.slice(0, 4) + 543}`;
// ชื่อที่คนไทยอ่านออก: ชื่อไทยก่อน แล้วชื่ออังกฤษ (ชื่อเกาหลี/จีน/ญี่ปุ่นล้วนไม่ใช้)
const name = (m) => {
  const all = [m.titleTh, m.title, m.titleEn].filter(Boolean);
  return all.find((t) => /[ก-๙]/.test(t)) || all.find((t) => /^[\x20-\x7E\u00C0-\u024F’'–—]+$/.test(t)) || m.titleTh || m.title;
};
const readable = (m) => /[ก-๙]|^[\x20-\x7E\u00C0-\u024F’'–—]+$/.test(name(m));
const mediaPath = (m) => `/${m.mediaType === 'tv' ? 'series' : 'movies'}/${m.slug}`;
const thShort = (d) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const withUtm = (p, platform, campaign) => `${SITE}${p}${p.includes('?') ? '&' : '?'}utm_source=${platform}&utm_medium=social&utm_campaign=${campaign}`;

function daysText(ds) {
  if (ds.length >= 7) return 'ทุกวัน';
  if (ds.length >= 5 && [1, 2, 3, 4, 5].every((d) => ds.includes(d))) return 'จ.-ศ.';
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => ds.includes(d)).map((d) => DAYS[d]).join('-');
}

// ข้อมูลของแต่ละหัวข้อ → { title, intro, lines[{name, detail, path}], path, hashtags, posters[] }
async function collect(kind) {
  if (kind === 'today' || kind === 'tomorrow') {
    const day = (bkkNow().getUTCDay() + (kind === 'tomorrow' ? 1 : 0)) % 7;
    const items = (await scheduleItems()).filter((m) => m.airDays.includes(day) && readable(m));
    const label = kind === 'today' ? `วันนี้ (วัน${DAYS[day]})` : `พรุ่งนี้ (วัน${DAYS[day]})`;
    return {
      title: `ซีรีส์ออน${label} มีเรื่องอะไรบ้าง`,
      intro: `${kind === 'today' ? 'คืนนี้' : 'พรุ่งนี้'}มีซีรีส์ออนตอนใหม่ ${items.length} เรื่อง เลือกเรื่องเด่นมาให้แล้ว`,
      items,
      detail: (m) => [m.nextEpisodeNo && `EP${m.nextEpisodeNo}`, m.providers?.[0] && `ดูที่ ${m.providers.join(', ')}`].filter(Boolean).join(' · '),
      path: kind === 'today' ? '/schedule' : `/schedule/${DAY_SLUGS[day]}`,
      campaign: `schedule-${DAY_SLUGS[day]}`,
      hashtags: ['ซีรีส์ออนวันนี้', `ซีรีส์วัน${DAYS[day]}`, 'ซีรีส์เกาหลี', 'ซีรีส์จีน', 'ติดจอ'],
    };
  }
  if (kind.startsWith('month-')) {
    const lang = kind.slice(6);
    const month = monthKey();
    const items = (await calendarItems('tv', month)).filter((m) => m.originalLanguage === lang && readable(m))
      .sort((a, b) => (/[ก-๙]/.test(name(b)) - /[ก-๙]/.test(name(a))) || (b.popularity || 0) - (a.popularity || 0));
    return {
      title: `ซีรีส์${LANG[lang].th}ใหม่ ${monthTh(month)}`,
      intro: `รวมซีรีส์${LANG[lang].th}ที่ออนเดือนนี้ ${items.length} เรื่อง (รวมซีซั่นใหม่) พร้อมวันออนและที่ดู`,
      items,
      detail: (m) => [`ออน ${thShort(m.airDate)}`, m.airSeason > 1 && `ซีซั่น ${m.airSeason}`, m.providers?.[0] && `ดูที่ ${m.providers.join(', ')}`].filter(Boolean).join(' · '),
      path: `/upcoming/series/${month}/${LANG[lang].slug}`,
      campaign: `month-${lang}-${month}`,
      hashtags: [`ซีรีส์${LANG[lang].th}`, `ซีรีส์${LANG[lang].th}ใหม่`, `ซีรีส์${MONTHS[+month.slice(5, 7) - 1]}`, 'ติดจอ'],
    };
  }
  if (kind === 'movies-week') {
    const now = Date.now();
    const items = (await calendarItems('movie', monthKey()))
      .concat(await calendarItems('movie', new Date(now + BKK + 7 * 864e5).toISOString().slice(0, 7)))
      .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i)
      .filter((m) => m.airDate >= new Date(now - 3 * 864e5) && m.airDate <= new Date(now + 7 * 864e5))
      .sort((a, b) => (/[ก-๙]/.test(name(b)) - /[ก-๙]/.test(name(a))) || (b.popularity || 0) - (a.popularity || 0));
    return {
      title: 'หนังเข้าโรงสัปดาห์นี้ มีเรื่องอะไรน่าดู',
      intro: `หนังใหม่เข้าฉายช่วงนี้ ${items.length} เรื่อง เช็กวันฉายก่อนไปโรงได้เลย`,
      items,
      detail: (m) => `เข้าฉาย ${thShort(m.airDate)}`,
      path: `/upcoming/movies/${monthKey()}`,
      campaign: `movies-week-${bkkNow().toISOString().slice(0, 10)}`,
      hashtags: ['หนังเข้าโรง', 'หนังใหม่', 'หนังน่าดู', 'ติดจอ'],
    };
  }
  if (kind === 'news') {
    const n = await prisma.newsArticle.findFirst({
      where: { isPublished: true },
      orderBy: { createdAt: 'desc' },
      include: { movie: { select: { posterUrl: true, title: true, titleTh: true, slug: true, mediaType: true } } },
    });
    if (!n) return null;
    return {
      title: n.title,
      intro: n.excerpt,
      items: n.movie ? [n.movie] : [],
      detail: () => '',
      path: `/news/${n.slug}`,
      campaign: `news-${n.slug}`.slice(0, 80),
      hashtags: ['ข่าวหนัง', 'ข่าวซีรีส์', 'ติดจอ'],
      single: true,
      cover: n.coverUrl,
    };
  }
  return null;
}

export async function buildPost(kind, platform = 'facebook') {
  const d = await collect(kind);
  if (!d) return null;
  const link = withUtm(d.path, platform, d.campaign);
  const top = d.items.slice(0, platform === 'line' ? 5 : platform === 'pantip' ? 15 : 8);
  const list = (bullet) => top.map((m) => {
    const det = d.detail(m);
    return `${bullet} ${name(m)}${det ? ` — ${det}` : ''}`;
  });
  const tags = d.hashtags.map((h) => `#${h.replace(/\s+/g, '')}`).join(' ');
  let text;
  if (d.single) {
    text = platform === 'pantip'
      ? `${d.title}\n\n${d.intro}\n\nอ่านต่อ: ${link}`
      : `📰 ${d.title}\n\n${d.intro}\n\n👉 อ่านต่อ ${link}${platform === 'facebook' ? `\n\n${tags}` : ''}`;
  } else if (platform === 'pantip') {
    // Pantip: เนื้อหาเป็นหลัก ลิงก์ท้ายกระทู้ ไม่ใช้แฮชแท็ก/อีโมจิเยอะ
    const rest = d.items.length - top.length;
    text = [`${d.title}`, '', d.intro, '', ...list('-'), rest > 0 ? `และอีก ${rest} เรื่อง` : '', '',
      `รายชื่อครบพร้อมวันออนและแพลตฟอร์มที่ดูได้: ${link}`, '', 'ใครดูเรื่องไหนอยู่ หรือมีเรื่องไหนแนะนำ มาคุยกันได้ครับ/ค่ะ']
      .filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
  } else {
    const more = d.items.length > top.length ? `\n…และอีก ${d.items.length - top.length} เรื่อง` : '';
    text = `✨ ${d.title}\n${d.intro}\n\n${list('▪️').join('\n')}${more}\n\n👉 ดูครบทุกเรื่อง ${link}${platform === 'facebook' ? `\n\n${tags}` : ''}`;
  }
  return {
    kind, platform, title: d.title, text, link,
    count: d.items.length,
    image: `/api/social/image/${kind}.png?d=${bkkNow().toISOString().slice(0, 10)}`,
  };
}

// ===== รูปปก: โปสเตอร์ 3×2 ขนาด 1080×1080 + โลโก้มุมล่างขวา =====
const here = path.dirname(fileURLToPath(import.meta.url));
const LOGO = path.resolve(here, '../../../frontend/public/logo-168.webp');
const cache = new Map(); // `${kind}:${date}` → Buffer

async function fetchImage(url, w, h) {
  const big = url.replace(/\/w\d+\//, '/w500/');
  const res = await axios.get(big, { responseType: 'arraybuffer', timeout: 15000 });
  return sharp(res.data).resize(w, h, { fit: 'cover' }).toBuffer();
}

export async function buildImage(kind) {
  const key = `${kind}:${bkkNow().toISOString().slice(0, 10)}`;
  if (cache.has(key)) return cache.get(key);
  const d = await collect(kind);
  if (!d) return null;
  const SIZE = 1080;
  const layers = [];
  if (d.single && d.cover) {
    const res = await axios.get(d.cover.replace(/\/w\d+\//, '/w1280/'), { responseType: 'arraybuffer', timeout: 15000 }).catch(() => null);
    if (res) layers.push({ input: await sharp(res.data).resize(SIZE, SIZE, { fit: 'cover' }).toBuffer(), left: 0, top: 0 });
  } else {
    const posters = d.items.filter((m) => m.posterUrl).slice(0, 6);
    const W = SIZE / 3;
    const H = SIZE / 2;
    const imgs = await Promise.all(posters.map((m) => fetchImage(m.posterUrl, W, H).catch(() => null)));
    imgs.forEach((buf, i) => buf && layers.push({ input: buf, left: (i % 3) * W, top: Math.floor(i / 3) * H }));
  }
  try {
    const logo = await sharp(LOGO).resize(150).png().toBuffer();
    const meta = await sharp(logo).metadata();
    layers.push({ input: logo, left: SIZE - 150 - 24, top: SIZE - meta.height - 24 });
  } catch { /* ไม่มีไฟล์โลโก้ — ข้าม */ }
  const out = await sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: '#111827' } })
    .composite(layers).png().toBuffer();
  if (cache.size > 50) cache.clear();
  cache.set(key, out);
  return out;
}
