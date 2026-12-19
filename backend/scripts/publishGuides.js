import './loadEnv.js';
import prisma from '../src/config/prisma.js';
import { syncOne } from '../src/services/tmdbSync.service.js';

// ============================================================
// คู่มือ "ดูอะไรก่อนเข้าโรง" ตามกระแส (เขียนไว้แล้วในไฟล์นี้ ไม่เรียก AI ไม่เสียเงิน)
//   node scripts/publishGuides.js --dry     # ดูว่าจะสร้างอะไร (ไม่บันทึก)
//   node scripts/publishGuides.js           # เผยแพร่ (เรื่องที่มีอยู่แล้วข้าม ไม่ทับที่แอดมินแก้)
//   node scripts/publishGuides.js --force   # เขียนทับด้วยเนื้อหาในไฟล์นี้
// ============================================================

const dry = process.argv.includes('--dry');
const force = process.argv.includes('--force');

// ---------- Avengers: Doomsday → /lists (ลำดับตามปีที่ฉาย) ----------
const DOOMSDAY = {
  topic: 'guide-avengers-doomsday',
  slug: 'what-to-watch-before-avengers-doomsday',
  title: 'ดูอะไรก่อน Avengers: Doomsday เรียงลำดับ 10 เรื่องที่ควรดู',
  excerpt: 'มีเวลาน้อยดูแค่ Endgame กับ Loki มีเวลามากไล่ตามลำดับ 10 เรื่องนี้ พร้อมเหตุผลว่าแต่ละเรื่องช่วยให้ดู Avengers: Doomsday เข้าใจขึ้นตรงไหน',
  intro: `ถ้ามีเวลาแค่สุดสัปดาห์เดียว ให้ดู Avengers: Endgame กับซีรีส์ Loki สองเรื่องนี้คือทางลัดที่ Joe Russo ผู้กำกับ Avengers: Doomsday แนะนำไว้เองกับ The Times

ถ้ามีเวลามากกว่านั้น ไล่ดูตามลำดับ 10 เรื่องด้านล่างได้เลย เราเลือกจากเรื่องที่คู่มือของ The Ringer, Inverse, JustWatch, Gulf News และ ABC7 พูดถึงตรงกันเป็นส่วนใหญ่ และเรียงตามปีที่ฉาย เฉพาะหนัง 9 เรื่องยาวรวมกันราว 20 ชั่วโมง ส่วน Loki มี 2 ซีซั่น 12 ตอน

ถ้าต้องเลือกเพิ่มจากทางลัด ให้ต่อด้วย Thunderbolts* และ The Fantastic 4: First Steps เพราะตัวละครจากสองเรื่องนี้อยู่ใน Doomsday ด้วย

คำแนะนำแต่ละเรื่องเล่าแค่จุดตั้งต้น ไม่เฉลยตอนจบ และไม่มีสปอยล์ของ Doomsday`,
  items: [
    ['movie', 36657, 'จุดเริ่มต้นของทีม X-Men ฉบับคนแสดง เล่าความขัดแย้งระหว่างศาสตราจารย์เอ็กซ์กับแม็กนีโต สองเพื่อนเก่าที่มองอนาคตของมนุษย์กลายพันธุ์ต่างกัน ควรรู้จักไว้เพราะนักแสดง X-Men ชุดดั้งเดิมอย่าง James Marsden (ไซคลอปส์) และ Rebecca Romijn (มิสทีค) กลับมาใน Doomsday'],
    ['movie', 299536, 'ธานอสออกตามล่าอัญมณีทั้งหก ขณะที่เหล่าอเวนเจอร์สยังแตกทีมกันอยู่ เรื่องนี้กับ Endgame เป็นเรื่องเดียวกันที่แบ่งเป็นสองภาค จึงไม่ควรข้ามไปดู Endgame เลยถ้ายังไม่เคยดู'],
    ['movie', 299534, 'ถ้าเลือกได้เรื่องเดียว เลือกเรื่องนี้ เป็นบทสรุปของอเวนเจอร์สรุ่นแรก และเป็นจุดที่เส้นเวลาเริ่มแตกแขนง เป็นหนึ่งในสองเรื่องที่ Joe Russo แนะนำ'],
    ['tv', 84958, 'อธิบายว่าเส้นเวลาและมัลติเวิร์สของมาร์เวลทำงานอย่างไร ผ่านโลกิที่ถูกองค์กรดูแลเส้นเวลาจับตัวไป เป็นอีกเรื่องที่ Joe Russo แนะนำ ถ้าดูไม่ทันทั้งสองซีซั่น The Ringer แนะให้ดูอย่างน้อยตอนแรก'],
    ['movie', 566525, 'แนะนำชาง-ชี ยอดฝีมือที่หนีอดีตมาใช้ชีวิตธรรมดา จนต้องกลับไปเผชิญหน้ากับพ่อและพลังของเท็นริงส์ ดูแยกเดี่ยวได้ ไม่ต้องตามเรื่องอื่นมาก่อน'],
    ['movie', 453395, 'พาไปดูจักรวาลคู่ขนานหลายแห่ง และแนะนำแนวคิดเรื่องจักรวาลชนกัน ซึ่งช่วยให้ตามเรื่องที่ฮีโร่จากหลายจักรวาลมาเจอกันได้ง่ายขึ้น ถ้ามีเวลา ดูซีรีส์ WandaVision ก่อนจะเข้าใจวันด้ามากขึ้น'],
    ['movie', 505642, 'วากานด้าหลังการจากไปของกษัตริย์ทีชาล่า และการเผชิญหน้ากับเนมอร์ ผู้นำอาณาจักรใต้น้ำทาโลคัน เป็นเรื่องที่คู่มือทั้งห้าแหล่งใส่ไว้ตรงกัน'],
    ['movie', 822119, 'แซม วิลสัน (Anthony Mackie) ในฐานะกัปตันอเมริกาคนใหม่ ดูเพื่อรู้ว่าตอนนี้ใครถือโล่ ก่อนที่ Chris Evans จะกลับมารับบทสตีฟ โรเจอร์สใน Doomsday ถ้าเวลาไม่พอ The Ringer มองว่าข้ามเรื่องนี้ได้'],
    ['movie', 986056, 'ทีมรวมคนมีอดีตที่ต้องจำใจร่วมงานกัน นำโดยเยเลน่า (Florence Pugh) ซึ่งกลับมาใน Doomsday อยากรู้ว่าทีมใหม่ของมาร์เวลมาจากไหนให้ดูเรื่องนี้'],
    ['movie', 617126, 'ครอบครัวแฟนแทสติก 4 ในโลกยุค 60 แบบย้อนอนาคต ซึ่งอยู่คนละจักรวาลกับอเวนเจอร์ส รี้ด ริชาร์ดส์ (Pedro Pascal) และซู สตอร์ม (Vanessa Kirby) ไปต่อใน Doomsday โดยตรง Inverse ยกให้เป็นเรื่องที่จำเป็นที่สุดในลิสต์ของเขา'],
  ],
};

// ---------- Dune: Part Three → /news ----------
const DUNE = {
  slug: 'dune-recap-before-part-three',
  movie: 1170608,
  links: { p1: 438631, p2: 693134, p3: 1170608, old: 841 },
  title: 'สรุป Dune ภาค 1-2 ก่อนดูภาคสาม 7 เรื่องที่ต้องจำ',
  excerpt: 'ทวน Dune สองภาคแรกก่อนเข้าโรงดู Dune: Part Three พอลขึ้นเป็นจักรพรรดิได้อย่างไร ทำไมชานีถึงจากไป และต้องดูอะไรก่อนบ้าง ไม่สปอยล์ภาคสาม',
  content: `ก่อนดู Dune: Part Three ควรดูแค่สองเรื่อง คือ {p1} (2021) และ {p2} (2024) ตามลำดับ เพราะทั้งสามภาคเล่าเรื่องของพอล อะเทรดีสต่อเนื่องกัน ใครดูแล้วแต่ลืม อ่าน 7 ข้อนี้ก่อนเข้าโรงได้เลย

บทความนี้เปิดเผยเนื้อเรื่องภาคหนึ่งและภาคสองทั้งหมด แต่ไม่สปอยล์ภาคสาม

## 1. ทำไมทุกฝ่ายถึงแย่งดาวอาร์ราคิส

อาร์ราคิสเป็นแหล่งเดียวของ "สไปซ์" สารที่จำเป็นต่อการเดินทางข้ามอวกาศ ใครคุมดาวนี้ได้จึงคุมทั้งจักรวรรดิ ในภาคแรก จักรพรรดิยกดาวให้ตระกูลอะเทรดีสดูแล แต่เป็นกับดัก ตระกูลฮาร์คอนเนนบุกกลับมาโดยมีกองทัพของจักรพรรดิช่วย พ่อของพอลเสียชีวิต พอลกับเลดี้เจสสิก้าผู้เป็นแม่หนีไปอยู่กับชาวเฟรเมนในทะเลทราย

## 2. คำทำนายเรื่องผู้มาโปรดถูกวางไว้ล่วงหน้า

ชาวเฟรเมนจำนวนมากเชื่อว่าพอลคือ "ลิซาน อัล-กาอิบ" ผู้ที่จะมาปลดปล่อยพวกเขา แต่ความเชื่อนี้เป็นสิ่งที่กลุ่มเบเน เกสเซอริตปลูกฝังไว้ ชานีเป็นคนหนึ่งที่ไม่เชื่อ และนี่คือรอยร้าวสำคัญระหว่างเธอกับพอล

## 3. ดันแคน ไอดาโฮตายในภาคแรก

ดันแคน (Jason Momoa) ครูฝึกและเพื่อนสนิทของพอล สละชีวิตเพื่อให้พอลกับแม่หนีรอด จำความผูกพันของสองคนนี้ไว้ให้ดี

## 4. พอลดื่มน้ำแห่งชีวิตแล้วเปลี่ยนไป

ในภาคสอง พอลลังเลมาตลอดเพราะเห็นนิมิตว่า ถ้าเขาขึ้นเป็นผู้นำ จะเกิดสงครามที่คร่าชีวิตผู้คนมหาศาล แต่หลังดื่มน้ำแห่งชีวิต เขามองเห็นเส้นทางในอนาคตชัดขึ้น และเลือกรับบทผู้นำตามคำทำนาย

## 5. พอลมีเลือดฮาร์คอนเนน และมีน้องสาวที่ยังไม่เกิด

นิมิตเดียวกันเผยว่าเจสสิก้าเป็นลูกสาวของบารอนฮาร์คอนเนน พอลจึงเป็นหลานของศัตรูตัวเอง ส่วนเจสสิก้าดื่มน้ำแห่งชีวิตขณะตั้งครรภ์ ทำให้อาเลีย ลูกสาวในท้อง มีสติรับรู้ตั้งแต่ยังไม่เกิด อาเลียตอนโตรับบทโดย Anya Taylor-Joy ซึ่งโผล่มาสั้น ๆ ในภาคสอง

## 6. พอลได้บัลลังก์ แต่เสียชานี

ท้ายภาคสอง พอลสังหารบารอน ชนะเฟย์ด-เราธาในการดวล และขู่ทำลายแหล่งสไปซ์ด้วยอาวุธนิวเคลียร์ของตระกูล เพื่อให้ได้บัลลังก์อย่างชอบธรรม เขาประกาศจะแต่งงานกับเจ้าหญิงอิรูลาน (Florence Pugh) ลูกสาวจักรพรรดิ ชานีจึงเดินจากไป

## 7. สงครามเพิ่งเริ่ม

ตระกูลใหญ่อื่น ๆ ไม่ยอมรับพอลเป็นจักรพรรดิ เขาจึงส่งกองทัพเฟรเมนออกไปทำสงคราม ภาพที่พอลเคยเห็นในนิมิตและพยายามเลี่ยงมาตลอดกำลังจะเกิดขึ้นจริง ภาคสองจบลงตรงนี้

## ภาคสามเริ่มตรงไหน

{p3} ดัดแปลงจาก Dune Messiah นิยายเล่มที่สองของ Frank Herbert เรื่องข้ามเวลาไปหลายปีหลังพอลครองบัลลังก์ ตัวเลขในสื่อยังไม่ตรงกัน SYFY ระบุ 17 ปี ส่วน Rotten Tomatoes ระบุ 12 ปี ตัวละครใหม่ที่ประกาศแล้วมี Scytale รับบทโดย Robert Pattinson

## ต้องดู Dune ฉบับปี 1984 หรือ Dune: Prophecy ไหม

ไม่จำเป็น {old} ของ David Lynch ดัดแปลงจากนิยายเล่มแรกเหมือนกัน แต่เป็นคนละฉบับและเนื้อเรื่องไม่ต่อกัน ส่วนซีรีส์ Dune: Prophecy เล่าเหตุการณ์ก่อนยุคของพอลราวหนึ่งหมื่นปี ดูเสริมทีหลังได้

ช่องทางดูสองภาคแรกในไทย เช็กได้ที่หน้าหนังของแต่ละภาคตามลิงก์ด้านบน`,
  sources: [
    { name: 'TheWrap: What to Remember From the First 2 Dune Movies', url: 'https://thewrap.com/creative-content/movies/dune-part-three-what-to-remember-recap' },
    { name: 'SYFY WIRE: Everything to Know About Dune: Part 3', url: 'https://www.syfy.com/syfy-wire/everything-to-know-about-dune-part-3' },
    { name: 'Winter Is Coming: 10 things to remember from Dune: Part Two', url: 'https://winteriscoming.net/10-things-remember-dune-part-two-before-dune-part-three' },
    { name: 'Rotten Tomatoes: Everything We Know About Dune: Part Three', url: 'https://editorial.rottentomatoes.com/article/everything-we-know-about-dune-part-three/' },
  ],
};

const getMovie = async (id, type = 'movie') => {
  const m = dry
    ? await prisma.movie.findUnique({ where: { tmdbId_mediaType: { tmdbId: id, mediaType: type } } })
    : await syncOne(id, type);
  if (!m) {
    if (dry) { console.log(`  (จะดึง tmdb ${type}/${id} เข้าเว็บ)`); return null; }
    throw new Error(`ดึง tmdb ${type}/${id} ไม่ได้`);
  }
  if (!m.isPublished) console.warn(`  ⚠️ ${m.slug} ถูกซ่อนอยู่ จะไม่แสดง`);
  return m;
};

async function doomsday() {
  const { items: src, ...data } = DOOMSDAY;
  const existing = await prisma.topList.findUnique({ where: { topic: data.topic } });
  if (existing && !force) return console.log(`ข้าม (มีแล้ว): /lists/${existing.slug}`);
  const items = [];
  for (const [type, id, blurb] of src) {
    const m = await getMovie(id, type);
    if (m) items.push({ movieId: m.id, blurb });
  }
  const cover = await getMovie(1003596);
  if (dry) return console.log(`จะสร้าง /lists/${data.slug} — ${data.title} (${src.length} เรื่อง)`);
  const row = { ...data, items, coverUrl: cover.backdropUrl || cover.posterUrl, isAi: true };
  await prisma.topList.upsert({ where: { topic: data.topic }, create: row, update: row });
  console.log(`✅ /lists/${data.slug}`);
}

async function dune() {
  const existing = await prisma.newsArticle.findUnique({ where: { slug: DUNE.slug } });
  if (existing && !force) return console.log(`ข้าม (มีแล้ว): /news/${DUNE.slug}`);
  let content = DUNE.content;
  for (const [key, id] of Object.entries(DUNE.links)) {
    const m = await getMovie(id);
    if (m) content = content.replaceAll(`{${key}}`, `[${m.titleTh || m.title}](/movies/${m.slug})`);
  }
  const movie = await getMovie(DUNE.movie);
  if (dry) return console.log(`จะสร้าง /news/${DUNE.slug} — ${DUNE.title}`);
  const row = {
    slug: DUNE.slug, title: DUNE.title, excerpt: DUNE.excerpt, content, sources: DUNE.sources,
    coverUrl: movie.backdropUrl || movie.posterUrl, movieId: movie.id, isAi: true,
  };
  await prisma.newsArticle.upsert({ where: { slug: DUNE.slug }, create: row, update: row });
  console.log(`✅ /news/${DUNE.slug}`);
}

try {
  await doomsday();
  await dune();
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
