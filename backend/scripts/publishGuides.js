import './loadEnv.js';
import prisma from '../src/config/prisma.js';
import { syncOne } from '../src/services/tmdbSync.service.js';

// ============================================================
// คู่มือ "ดูอะไรก่อนเข้าโรง" + บทความรีวิว ตามกระแส (เขียนไว้แล้วในไฟล์นี้ ไม่เรียก AI ไม่เสียเงิน)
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

คำแนะนำแต่ละเรื่องเล่าแค่จุดตั้งต้น ไม่เฉลยตอนจบ และไม่มีสปอยล์ของ Doomsday ส่วนใครอยากรู้ก่อนว่าหนังเป็นอย่างไร อ่านได้ที่ [รีวิว Avengers: Doomsday](/news/review-avengers-doomsday)`,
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
  links: { p1: ['movie', 438631], p2: ['movie', 693134], p3: ['movie', 1170608], old: ['movie', 841] },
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

ช่องทางดูสองภาคแรกในไทย เช็กได้ที่หน้าหนังของแต่ละภาคตามลิงก์ด้านบน ทวนครบแล้วอยากรู้ว่าภาคสามคุ้มค่าตั๋วไหม อ่านต่อที่ [รีวิว Dune: Part Three](/news/review-dune-part-three)`,
  sources: [
    { name: 'TheWrap: What to Remember From the First 2 Dune Movies', url: 'https://thewrap.com/creative-content/movies/dune-part-three-what-to-remember-recap' },
    { name: 'SYFY WIRE: Everything to Know About Dune: Part 3', url: 'https://www.syfy.com/syfy-wire/everything-to-know-about-dune-part-3' },
    { name: 'Winter Is Coming: 10 things to remember from Dune: Part Two', url: 'https://winteriscoming.net/10-things-remember-dune-part-two-before-dune-part-three' },
    { name: 'Rotten Tomatoes: Everything We Know About Dune: Part Three', url: 'https://editorial.rottentomatoes.com/article/everything-we-know-about-dune-part-three/' },
  ],
};

// ---------- บทความรีวิว (สรุปจากบทวิจารณ์ ไม่อ้างว่าดูเอง) → /news ----------
const REVIEW_DUNE = {
  slug: 'review-dune-part-three',
  movie: 1170608,
  links: { p1: ['movie', 438631], p2: ['movie', 693134], p3: ['movie', 1170608] },
  title: 'รีวิว Dune: Part Three ภาพอลังการสุดในไตรภาค แต่หัวใจไปไม่ถึงทุกคน',
  excerpt: 'รีวิว Dune: Part Three ไม่สปอยล์ รวมเสียงนักวิจารณ์ว่าภาคปิดไตรภาคดีตรงไหน ติดตรงไหน ต้องดู IMAX ไหม และเหมาะกับใคร',
  content: `{p3} เป็นหนังที่แทบทุกคนเห็นตรงกันเรื่องภาพ และเห็นต่างกันเรื่องหัวใจ ฝ่ายที่ชอบมองว่านี่คือบทสรุปที่กล้าและมืดหม่นสมกับเรื่องของพอล อะเทรดีส ฝ่ายที่ไม่ชอบบอกว่าหนังสวยจนลืมหายใจ แต่ดูจบแล้วไม่รู้สึกอะไร

บทความนี้ติดจอเรียบเรียงจากบทวิจารณ์ของสื่อต่างประเทศ ไม่ใช่ความเห็นจากการดูเอง และไม่สปอยล์ภาคสาม แต่มีพูดถึงตอนจบของภาคสอง ถ้ายังไม่ได้ดูสองภาคแรก เริ่มที่ {p1} และ {p2} ก่อน

## คะแนนตอนนี้เป็นอย่างไร

ข้อมูล ณ วันที่ 19 ธันวาคม 2569 นักวิจารณ์บน Rotten Tomatoes ให้ 77% จาก 297 รีวิว ส่วน Metacritic อยู่ที่ 67 เต็ม 100 จาก 60 สำนัก

ตัวเลขนี้ไม่แย่ แต่ต่ำที่สุดในไตรภาค ภาคแรกได้ 83% และภาคสองได้ 92% บน Rotten Tomatoes ฝั่งคนดูใจดีกว่า โดยให้ 91% จากผู้ซื้อตั๋วกว่า 1,000 คน คะแนนทั้งหมดยังขยับได้อีกในช่วงสัปดาห์แรก

## เรื่องราวว่าด้วยอะไร

พอล (Timothée Chalamet) ไม่ใช่เด็กหนุ่มที่หนีตายในทะเลทรายอีกแล้ว เขาเป็นจักรพรรดิมาหลายปี สงครามในนามของเขาลุกลามไปทั่วกาแล็กซี และคนรอบตัวเริ่มวางแผนโค่นเขา หนังดัดแปลงจาก Dune Messiah นิยายเล่มที่สองของ Frank Herbert ซึ่งตั้งคำถามกับวีรบุรุษที่เล่มแรกสร้างขึ้นมา

โทนของภาคนี้จึงต่างจากภาคสองชัดเจน ภาคสองคือการไต่ขึ้นสู่อำนาจ ส่วนภาคนี้คือราคาที่ต้องจ่าย The Film Stage บรรยายว่าเป็นเรื่องที่มืดและทุกข์ทรมานกว่าเดิม ใครหวังความสะใจแบบฉากขี่หนอนทรายครั้งแรก ควรปรับความคาดหวังก่อนเข้าโรง

## จุดที่ดีที่สุดคืองานภาพ

แม้แต่คนที่ให้คะแนนต่ำยังยอมรับเรื่องนี้ AwardsWatch ให้เกรด D แต่บอกว่าเป็นภาคที่ภาพสวยที่สุดในไตรภาค ภาคนี้เปลี่ยนผู้กำกับภาพจาก Greig Fraser มาเป็น Linus Sandgren และถ่ายด้วยฟิล์มเป็นหลัก สีและเนื้อภาพจึงมีชีวิตชีวาต่างจากสองภาคแรก

ฉากเปิดเรื่องเป็นฉากที่ได้รับคำชมมากที่สุด The Film Stage ยกให้เป็นช่วงที่เร้าใจที่สุดของหนัง ส่วน Next Best Picture ชื่นชมทั้งฉากเปิดและฉากใหญ่ท้ายเรื่อง งานออกแบบฉากของ Patrice Vermette ก็ยังทำให้จักรวรรดิดูใหญ่โตและเก่าแก่อย่างน่าเชื่อ

ดนตรีของ Hans Zimmer เสียงแตกเล็กน้อย Next Best Picture ชอบที่คราวนี้ใช้วงออร์เคสตราเต็มวง แต่ AwardsWatch รู้สึกว่าช่วงท้ายชวนให้นึกถึงงานเก่าของเขามากไปหน่อย

## นักแสดง ใครเด่น ใครจม

คนที่ขโมยซีนคือ Robert Pattinson ในบท Scytale ตัวละครใหม่ที่ได้รับคำชมทั้งจากคนที่ชอบและไม่ชอบหนัง แม้แต่ A.V. Club ที่ให้แค่ C+ ก็ยกให้เขาโดดเด่นที่สุด

Timothée Chalamet เล่นเป็นพอลที่แข็งกร้าวและหวาดระแวงขึ้น Next Best Picture มองว่านี่คือการแสดงที่ดีที่สุดของเขาในไตรภาค ขณะที่ A.V. Club รู้สึกว่าบทให้เขาอยู่ในโหมดจักรพรรดิขี้ระแวงเกือบตลอดเรื่อง

Anya Taylor-Joy ในบทอาเลียเป็นบทที่คนเห็นต่างกันที่สุด บางสำนักยกให้เป็นไฮไลต์ บางสำนักบอกว่าเป็นงานที่อ่อนที่สุดชิ้นหนึ่งของเธอ ส่วนชานีของ Zendaya ก็ได้ทั้งคำชมเรื่องน้ำหนักทางอารมณ์ และคำบ่นว่าความสัมพันธ์กับพอลหายไปจากเรื่องมากเกินไป

ที่น่าเสียดายคือเจ้าหญิงอิรูลานของ Florence Pugh ซึ่งหลายสำนักเห็นตรงกันว่ามีบทน้อยกว่าที่ควร

## จุดที่ทำให้คะแนนตก

ข้อแรกคือเรื่องแน่นเกินไป ภาคนี้ยาวราว 2 ชั่วโมง 30 นาที สั้นที่สุดในไตรภาค แต่ต้องเล่าแผนการเมือง ตัวละครใหม่ และปิดเรื่องของพอลให้จบ Next Best Picture ที่ให้ถึง 8 เต็ม 10 ยังบอกว่าหนังอัดแน่นและมีช่วงอธิบายเยอะ

ข้อสองคือความรู้สึก A.V. Club สรุปไว้ว่าสวยตะลึงแต่กลวง ฉากรบยาวแต่ไม่ชวนให้เอาใจช่วย เป็นคำบ่นที่เจอซ้ำในหลายรีวิวมากที่สุด

ข้อสามคือช่วงท้าย The Film Stage ชื่นชมองก์สามว่าบีบหัวใจ แต่ AwardsWatch มองว่าหนังใจอ่อนกับพอลเกินไปในช่วงที่ควรกล้าที่สุด จุดนี้น่าจะเป็นเรื่องที่คนออกจากโรงแล้วเถียงกันต่อ

## ต้องดู IMAX ไหม

ถ้าเลือกได้ แนะนำให้ดู IMAX เพราะจุดแข็งที่สุดของหนังคือภาพและเสียง และ Next Best Picture ระบุว่ามีภาพแบบเต็มจอ IMAX ราว 67 นาที เกือบครึ่งเรื่อง ถ้าไม่มีรอบ IMAX ใกล้บ้าน เลือกโรงที่จอใหญ่และระบบเสียงดีที่สุดเท่าที่หาได้

## เหมาะกับใคร

ควรไปดูในโรง ถ้าคุณชอบสองภาคแรก ชอบไซไฟที่จริงจังเรื่องการเมืองและศาสนา หรือไปดูหนังเพื่อภาพและเสียงเป็นหลัก

อาจรอดูที่บ้านได้ ถ้าคุณรู้สึกว่าสองภาคแรกช้าหรือเย็นชา เพราะภาคนี้ไม่ได้เปลี่ยนใจคนกลุ่มนั้น

ยังไม่ควรเริ่มที่ภาคนี้ ถ้าไม่เคยดูภาคก่อนเลย หลายสำนักบอกว่าเรื่องตามยากแม้กับคนที่ดูมาแล้ว ใครดูแล้วแต่ลืม อ่าน [สรุป Dune ภาค 1-2 ก่อนดูภาคสาม](/news/dune-recap-before-part-three) ใช้เวลาไม่กี่นาที

## สรุป คุ้มค่าตั๋วไหม

คุ้มสำหรับคนที่ตามมาตั้งแต่ต้น Dune: Part Three อาจไม่ใช่ภาคที่ดีที่สุด แต่เป็นหนังฟอร์มยักษ์ที่เลือกเล่าเรื่องยากแทนที่จะเอาใจคนดู และมีภาพที่ควรเห็นบนจอใหญ่สักครั้ง แค่อย่าเข้าไปพร้อมความหวังว่าจะได้ความรู้สึกแบบภาคสองอีกรอบ

ดูมาแล้วคิดอย่างไร ให้คะแนนและเขียนรีวิวของคุณได้ที่ {p3} หรือถ้ายังเลือกไม่ได้ว่าจะดูเรื่องไหนก่อน อ่าน [รีวิว Avengers: Doomsday](/news/review-avengers-doomsday) ประกอบได้เลย`,
  sources: [
    { name: 'The Film Stage: Dune: Part Three Review', url: 'https://thefilmstage.com/dune-part-three-review-denis-villeneuve-concludes-one-of-hollywoods-great-trilogies/' },
    { name: 'A.V. Club: Dune: Part Three Review', url: 'https://www.avclub.com/dune-part-three-review-denis-villeneuve-timothee-chalamet-zendaya-florence-pugh' },
    { name: 'AwardsWatch: Dune: Part Three Review', url: 'https://awardswatch.com/dune-part-three-review-denis-villeneuve-chokes-in-the-final-act-but-sometimes-its-about-the-fremenies-we-met-along-the-way/' },
    { name: 'Next Best Picture: Dune: Part Three', url: 'https://nextbestpicture.com/dune-part-three-2026/' },
    { name: 'Rotten Tomatoes: Dune: Part Three', url: 'https://www.rottentomatoes.com/m/dune_part_three' },
    { name: 'Metacritic: Dune: Part Three', url: 'https://www.metacritic.com/movie/dune-part-three/' },
  ],
};

const REVIEW_DOOMSDAY = {
  slug: 'review-avengers-doomsday',
  movie: 1003596,
  links: { d: ['movie', 1003596], eg: ['movie', 299534], loki: ['tv', 84958], tb: ['movie', 986056], ff: ['movie', 617126] },
  title: 'รีวิว Avengers: Doomsday นักวิจารณ์สับ คนดูรัก ตกลงควรไปดูไหม',
  excerpt: 'รีวิว Avengers: Doomsday ไม่สปอยล์ ทำไมนักวิจารณ์ให้ 40% แต่คนดูให้ 84% Doctor Doom ของ Robert Downey Jr. ดีไหม และใครควรไปดู',
  content: `{d} เป็นหนังที่คะแนนสองฝั่งห่างกันจนน่าสงสัย นักวิจารณ์ส่วนใหญ่ไม่ปลื้ม แต่คนที่ซื้อตั๋วเข้าไปดูกลับชอบกันมาก คำถามคือคุณน่าจะอยู่ฝั่งไหน

บทความนี้ติดจอเรียบเรียงจากบทวิจารณ์ของสื่อต่างประเทศ ไม่ใช่ความเห็นจากการดูเอง และไม่สปอยล์ ทั้งเนื้อเรื่องสำคัญและตัวละครรับเชิญที่หนังตั้งใจเก็บเป็นเซอร์ไพรส์

## คะแนนสองฝั่งที่ไปคนละทาง

ข้อมูล ณ วันที่ 19 ธันวาคม 2569 นักวิจารณ์บน Rotten Tomatoes ให้ 40% จาก 300 รีวิว และ Metacritic ให้ 38 เต็ม 100 จาก 57 สำนัก สื่ออย่าง Complex รายงานว่าเป็นคะแนน Rotten Tomatoes ต่ำที่สุดของหนังมาร์เวลในจักรวาลนี้

แต่คะแนนคนดูบน Rotten Tomatoes อยู่ที่ 84% จากผู้ซื้อตั๋วกว่า 10,000 คน ส่วนผู้ใช้ Metacritic ให้ 6.4 เต็ม 10 ซึ่งแบ่งขั้วชัดเจน คนชอบก็ชอบมาก คนไม่ชอบก็บอกว่าหนังบวม

คนดูรอบแรก ๆ มักเป็นแฟนที่จองตั๋วล่วงหน้า คะแนนฝั่งนี้จึงมีโอกาสลดลงเมื่อคนทั่วไปเริ่มไปดู

## เรื่องราวว่าด้วยอะไร

ฮีโร่จากสามจักรวาลถูกดึงมาอยู่ในวิกฤตเดียวกัน ทั้งอเวนเจอร์ส แฟนแทสติกโฟร์จาก {ff} และทีม X-Men ชุดดั้งเดิม โดยมี Doctor Doom (Robert Downey Jr.) เป็นภัยคุกคามที่ทุกฝ่ายต้องรับมือ

พี่น้อง Russo กลับมากำกับหลังจาก {eg} และได้ Alan Silvestri กลับมาทำดนตรีประกอบ หนังยาวราวสองชั่วโมงครึ่ง แต่แหล่งข้อมูลระบุไม่ตรงกัน ตั้งแต่ 2 ชั่วโมง 20 นาทีไปจนถึง 2 ชั่วโมง 45 นาที เช็กเวลากับโรงอีกทีก่อนนัดใครต่อ

## Doctor Doom ของ Robert Downey Jr. คือเหตุผลที่ควรไปดู

นี่คือจุดที่ได้รับคำชมมากที่สุด แม้แต่จากคนที่ไม่ชอบหนัง ScreenRant ให้แค่ 4 เต็ม 10 แต่ชมว่าเขาเป็น Doom ที่ยอดเยี่ยม Den of Geek บอกว่าน่ากลัวจริงและอาจเป็น Doom ฉบับคนแสดงที่ดีที่สุด ส่วน Collider เห็นว่าเขาเปลี่ยนความกวนแบบโทนี่ สตาร์กให้กลายเป็นความน่าเกรงขามได้

เสียงค้านก็มี Gizmodo มองสวนว่า Doom เป็นปัญหาใหญ่ที่สุดของหนัง เพราะหนังอธิบายพลังและแรงจูงใจของเขาไม่พอ จึงไม่รู้สึกว่าเป็นภัยจริง

## ตัวละครเยอะ คือทั้งเสน่ห์และปัญหา

คำบ่นที่พบบ่อยที่สุดคือคนเยอะเกินไป หนังมีฮีโร่หลายสิบคนที่ต้องแบ่งเวลากัน Collider ชี้ว่าทีมจาก {tb} ได้บทน้อยกว่าที่ควร ส่วน ScreenRant รู้สึกว่าชั่วโมงแรกเต็มไปด้วยการอธิบาย

แต่อีกฝั่งมองว่านี่แหละคือความสนุก Den of Geek ชมว่าพี่น้อง Russo จัดการนักแสดงกลุ่มใหญ่ได้เก่ง และการจับคู่ตัวละครที่ไม่เคยเจอกันมาก่อนก็สนุก

นักแสดงที่ถูกพูดถึงในทางบวกหลายครั้งมี Pedro Pascal, Florence Pugh และ Vanessa Kirby ฝั่ง X-Men มี Patrick Stewart กับ Ian McKellen ที่ Gizmodo ยกให้เป็นไฮไลต์ของเรื่อง

## แอ็กชัน อารมณ์ และมุก

ฉากต่อสู้ได้รับคำชมจากหลายสำนัก ทั้งคนที่ชอบและไม่ชอบหนัง ใครไปดูเพื่อฉากรวมพลังน่าจะได้สิ่งที่ต้องการ

เรื่องอารมณ์เห็นไม่ตรงกัน Collider ชอบประเด็นเรื่องพ่อกับลูกที่ทำให้เรื่องมีน้ำหนัก แต่ ScreenRant บอกว่ามุกตลกชอบเข้ามาขัดช่วงที่ควรซึ้ง

ส่วนเนื้อเรื่อง Gizmodo มองว่าเปิดเรื่องได้ดีแล้วค่อย ๆ ซับซ้อนจนตามยาก ขณะที่ Original-Cin ซึ่งให้ถึงเกรด A เปรียบว่าเหมือนนั่งรถไฟเหาะ

## ไม่เคยตามมาร์เวล ดูรู้เรื่องไหม

ดูได้ แต่น่าจะสนุกน้อยลง Gizmodo และ Collider เห็นตรงกันว่าหนังทำมาเพื่อคนที่ตามมานาน มีแค่ Original-Cin ที่มองว่าไม่จำเป็นต้องทำการบ้านมาก่อน

ถ้ามีเวลาน้อย ดู {eg} กับซีรีส์ {loki} ก่อน ถ้ามีเวลามากกว่านั้น เราเรียงไว้ให้แล้วใน [ดูอะไรก่อน Avengers: Doomsday 10 เรื่อง](/lists/what-to-watch-before-avengers-doomsday)

## มีฉากหลังเครดิตไหม

สื่อหลายแห่งรายงานว่ามี แต่ฉายเฉพาะรอบ Infinity Vision ถ้าไม่อยากพลาด ถามโรงที่จะไปก่อนซื้อตั๋ว

## เหมาะกับใคร

ไปดูได้เลย ถ้าคุณเป็นแฟนมาร์เวล อยากเห็น Doom ของ Robert Downey Jr. หรือคิดถึง X-Men ชุดเก่า ดูกับเพื่อนในโรงที่คนเต็มน่าจะสนุกที่สุด และควรรีบดูก่อนโดนสปอยล์

คิดดูก่อน ถ้าคุณเลิกตามมาร์เวลไปหลัง Endgame หรืออยากได้บทที่กระชับและสมเหตุสมผล เพราะนั่นคือจุดที่ถูกติมากที่สุด

## สรุป คุ้มค่าตั๋วไหม

คุ้มสำหรับแฟน แต่ไม่ใช่หนังที่จะพาคนที่เลิกตามกลับมา Avengers: Doomsday ดูจะเป็นงานรวมรุ่นที่สนุกและวุ่นวายมากกว่าเป็นหนังที่เล่าเรื่องเก่ง ลดความคาดหวังจากระดับ Endgame ลงสักหน่อย แล้วไปดู Doom กับฉากรวมทีมให้เต็มที่

ดูมาแล้วอยู่ฝั่งนักวิจารณ์หรือฝั่งคนดู มาให้คะแนนและเขียนรีวิวได้ที่ {d} ส่วนใครกำลังเลือกระหว่างสองเรื่อง อ่าน [รีวิว Dune: Part Three](/news/review-dune-part-three) ต่อได้เลย`,
  sources: [
    { name: 'Collider: Avengers: Doomsday Review', url: 'https://collider.com/avengers-doomsday-review/' },
    { name: 'Gizmodo: Avengers: Doomsday Review', url: 'https://gizmodo.com/avengers-doomsday-review-marvel-mcu-robert-downey-jr-2000852713' },
    { name: 'Den of Geek: Avengers: Doomsday Review', url: 'https://www.denofgeek.com/movies/avengers-doomsday-review-doom-brings-multiversal-cure-mcu/' },
    { name: 'ScreenRant: Avengers: Doomsday Review', url: 'https://screenrant.com/avengers-doomsday-movie-review/' },
    { name: 'Original-Cin: Avengers: Doomsday', url: 'https://www.original-cin.ca/posts/2026/12/15/avengers-doomsday-everybodys-back-some-for-the-first-time-in-this-universe-in-a-marvel-mash-for-the-ages' },
    { name: '9to5Marvel: Avengers: Doomsday reviews', url: 'https://www.9to5marvel.com/avengers-doomsday-reviews/' },
    { name: 'Complex: Avengers: Doomsday scores', url: 'https://www.complex.com/pop-culture/a/markelibert/avengers-doomsday-rotten-tomatoes-metacritic-scores' },
    { name: 'Rotten Tomatoes: Avengers: Doomsday', url: 'https://www.rottentomatoes.com/m/avengers_doomsday' },
    { name: 'Metacritic: Avengers: Doomsday', url: 'https://www.metacritic.com/movie/avengers-doomsday/' },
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

async function article(a) {
  const existing = await prisma.newsArticle.findUnique({ where: { slug: a.slug } });
  if (existing && !force) return console.log(`ข้าม (มีแล้ว): /news/${a.slug}`);
  let content = a.content;
  for (const [key, [type, id]] of Object.entries(a.links)) {
    const m = await getMovie(id, type);
    if (m) content = content.replaceAll(`{${key}}`, `[${m.titleTh || m.title}](/${type === 'tv' ? 'series' : 'movies'}/${m.slug})`);
  }
  const movie = await getMovie(a.movie);
  if (dry) return console.log(`จะสร้าง /news/${a.slug} — ${a.title}`);
  if (/\{\w+\}/.test(content)) throw new Error(`${a.slug}: มีลิงก์ที่ยังไม่ได้แทนค่า`);
  const row = {
    slug: a.slug, title: a.title, excerpt: a.excerpt, content, sources: a.sources,
    coverUrl: movie.backdropUrl || movie.posterUrl, movieId: movie.id, isAi: true,
  };
  await prisma.newsArticle.upsert({ where: { slug: a.slug }, create: row, update: row });
  console.log(`✅ /news/${a.slug} (${content.length} ตัวอักษร)`);
}

try {
  await doomsday();
  for (const a of [DUNE, REVIEW_DUNE, REVIEW_DOOMSDAY]) await article(a);
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
