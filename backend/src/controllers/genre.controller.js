import prisma from '../config/prisma.js';

export async function list(req, res, next) {
  try {
    const [genres, byGenre, byLang] = await Promise.all([
      prisma.genre.findMany({
        orderBy: { nameTh: 'asc' },
        include: { _count: { select: { movies: true } } },
      }),
      // จำนวนเรื่องแยกหนัง/ซีรีส์ — TMDB ใช้ชุดหมวดของซีรีส์คนละชุดกับหนัง (เช่น ซีรีส์ไม่มีหมวดสยองขวัญ)
      prisma.$queryRaw`
        SELECT mg."genreId" AS id, m."mediaType"::text AS type, count(*)::int AS n
        FROM "MovieGenre" mg JOIN "Movie" m ON m.id = mg."movieId"
        WHERE m."isPublished" = true GROUP BY 1, 2`,
      prisma.$queryRaw`
        SELECT "originalLanguage" AS lang, "mediaType"::text AS type, count(*)::int AS n
        FROM "Movie" WHERE "isPublished" = true AND "originalLanguage" IS NOT NULL GROUP BY 1, 2`,
    ]);
    const countOf = (id, type) => byGenre.find((r) => r.id === id && r.type === type)?.n || 0;
    const langCounts = { movie: {}, tv: {} };
    for (const r of byLang) langCounts[r.type][r.lang] = r.n;
    res.json({
      items: genres.map((g) => ({
        ...g,
        movieCount: g._count.movies,
        filmCount: countOf(g.id, 'movie'),
        tvCount: countOf(g.id, 'tv'),
        _count: undefined,
      })),
      langCounts,
    });
  } catch (err) { next(err); }
}

export async function create(req, res, next) {
  try {
    const { name, nameTh, slug, tmdbId } = req.body;
    const genre = await prisma.genre.create({
      data: { name, nameTh, slug, tmdbId: tmdbId ?? null },
    });
    res.status(201).json(genre);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'duplicate', field: err.meta?.target });
    }
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'invalid_id' });

    const { name, nameTh, slug, tmdbId } = req.body;
    const genre = await prisma.genre.update({
      where: { id },
      data: {
        name,
        nameTh,
        slug,
        ...(tmdbId !== undefined ? { tmdbId: tmdbId ?? null } : {}),
      },
    });
    res.json(genre);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'duplicate', field: err.meta?.target });
    }
    if (err.code === 'P2025') return res.status(404).json({ error: 'not_found' });
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'invalid_id' });

    // ความสัมพันธ์ MovieGenre เป็น onDelete: Cascade → ลบ genre แล้วหนังจะถูกถอดหมวดนี้ออกเอง
    await prisma.genre.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'not_found' });
    next(err);
  }
}
