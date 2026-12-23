import prisma from '../config/prisma.js';

// คำนวณ averageRating + จำนวนรีวิวของหนัง/ซีรีส์ใหม่
// นับรีวิวจากบอท (AI) รวมด้วย — ตัวรีวิวเองยังขึ้นป้าย "รีวิวโดย AI"
export const LIKE_FROM = 7;
export const LIKE_MIN = 3; // น้อยกว่านี้ไม่แสดง % (1 คนให้คะแนน = 100% ดูไม่น่าเชื่อ)

export async function recomputeMovieStats(movieId) {
  const agg = await prisma.review.aggregate({
    where: { movieId, isPublished: true, isHidden: false },
    _avg: { rating: true },
    _count: { _all: true },
  });
  // reviewCount = รีวิวที่มีข้อความ (คะแนนอย่างเดียวนับใน ratingCount)
  const reviewCount = await prisma.review.count({
    where: { movieId, isPublished: true, isHidden: false, content: { not: '' } },
  });
  // ผู้ชมชอบ: นับเฉพาะผู้ใช้จริง (ไม่รวมรีวิว AI) · ให้ 7/10 ขึ้นไป = ชอบ
  const human = { movieId, isPublished: true, isHidden: false, user: { isBot: false } };
  const [likeCount, liked] = await Promise.all([
    prisma.review.count({ where: human }),
    prisma.review.count({ where: { ...human, rating: { gte: LIKE_FROM } } }),
  ]);
  await prisma.movie.update({
    where: { id: movieId },
    data: {
      averageRating: agg._avg.rating || 0,
      ratingCount: agg._count._all,
      reviewCount,
      likeCount,
      likePercent: likeCount >= LIKE_MIN ? Math.round((liked / likeCount) * 100) : null,
    },
  });
}
