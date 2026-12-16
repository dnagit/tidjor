import './loadEnv.js';
import prisma from '../src/config/prisma.js';
import { checkPage, postNews } from '../src/services/facebook.service.js';

// ============================================================
//   node scripts/fbPost.js check              # ตรวจว่า token ใช้ได้ และเป็นเพจไหน
//   node scripts/fbPost.js preview [slug]     # ดูข้อความที่จะโพสต์ (ไม่โพสต์จริง) — ไม่ใส่ slug = ข่าวล่าสุด
//   node scripts/fbPost.js post <slug>        # โพสต์ข่าวนี้ลงเพจตอนนี้
// ============================================================

const [, , cmd = 'check', slug] = process.argv;

async function findNews() {
  const n = await prisma.newsArticle.findFirst({
    where: slug ? { slug } : { isPublished: true },
    orderBy: { publishedAt: 'desc' },
    select: { id: true, slug: true },
  });
  if (!n) throw new Error('ไม่พบข่าว');
  return n;
}

try {
  if (cmd === 'check') {
    const p = await checkPage();
    console.log(`✅ token ใช้ได้ — เพจ: ${p.name} (${p.id})`);
  } else if (cmd === 'preview') {
    const n = await findNews();
    const r = await postNews(n.id, { dryRun: true });
    console.log(r.already ? `ข่าวนี้โพสต์แล้ว: ${r.postId}` : r.message);
  } else if (cmd === 'post') {
    if (!slug) throw new Error('ใส่ slug ของข่าว');
    const n = await findNews();
    const r = await postNews(n.id);
    console.log(r.already ? `ข่าวนี้โพสต์แล้ว: ${r.postId}` : `✅ โพสต์แล้ว: https://www.facebook.com/${r.postId}`);
  } else {
    console.log('ใช้: check | preview [slug] | post <slug>');
  }
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
