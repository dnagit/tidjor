import axios from 'axios';

const tmdb = axios.create({
  baseURL: process.env.TMDB_BASE_URL,
  params: { api_key: process.env.TMDB_API_KEY, language: 'th-TH' },
});

const IMG = process.env.TMDB_IMAGE_BASE || 'https://image.tmdb.org/t/p/original';
const imgUrl = (path) => (path ? `${IMG}${path}` : null);

export async function searchMovies(query, page = 1) {
  const { data } = await tmdb.get('/search/movie', { params: { query, page } });
  return data;
}

export async function getMovieDetails(tmdbId) {
  const { data } = await tmdb.get(`/movie/${tmdbId}`, {
    params: { append_to_response: 'credits,videos,images' },
  });
  return data;
}

// รายชื่อนักแสดงของเรื่อง (ใช้เติม person id ให้ข้อมูล cast เก่าที่ยังไม่มี id)
export async function getCredits(tmdbId, mediaType = 'movie') {
  const { data } = await tmdb.get(`/${mediaType}/${tmdbId}/credits`);
  return data.cast || [];
}

// ข้อมูลนักแสดง + ผลงานทั้งหนังและซีรีส์
export async function getPerson(personId) {
  // translations → ได้ประวัติภาษาอังกฤษสำรองในคำขอเดียว (เดิมต้องยิง 2 ครั้ง)
  const { data } = await tmdb.get(`/person/${personId}`, {
    params: { append_to_response: 'combined_credits,translations' },
    timeout: 8000,
  });
  return data;
}

// รีวิวบน TMDB ส่วนใหญ่เป็นภาษาอังกฤษ — ถ้าใช้ th-TH ตาม default จะได้ผลว่างเกือบทุกเรื่อง
// mediaType: 'movie' | 'tv'
export async function getMovieReviews(tmdbId, mediaType = 'movie') {
  const { data } = await tmdb.get(`/${mediaType}/${tmdbId}/reviews`, { params: { language: 'en-US' } });
  return data.results || [];
}

// ดูได้ที่ไหนในไทย (ข้อมูลจาก JustWatch ผ่าน TMDB) — คืน null ถ้าไม่มีข้อมูลของไทย
export async function getWatchProviders(tmdbId, mediaType = 'movie') {
  const { data } = await tmdb.get(`/${mediaType}/${tmdbId}/watch/providers`, { timeout: 4000 });
  const th = data.results?.TH;
  if (!th) return null;
  const list = (items) => (items || [])
    .sort((a, b) => (a.display_priority ?? 99) - (b.display_priority ?? 99))
    .map((p) => ({ name: p.provider_name, logo: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : null }));
  return {
    link: th.link || null,
    stream: list(th.flatrate),
    free: list([...(th.free || []), ...(th.ads || [])]),
    rent: list(th.rent),
    buy: list(th.buy),
  };
}

export async function getPopular(page = 1) {
  const { data } = await tmdb.get('/movie/popular', { params: { page } });
  return data;
}

export async function getGenres() {
  const { data } = await tmdb.get('/genre/movie/list');
  return data.genres;
}

// แปลงข้อมูล TMDB → schema ของเรา
// คะแนนจาก TMDB (ไม่มีโหวต = null ไม่ใช่ 0)
export const tmdbScore = (t) => ({
  tmdbRating: t.vote_count ? Math.round(t.vote_average * 10) / 10 : null,
  tmdbVotes: t.vote_count ?? 0,
  tmdbRatingAt: new Date(),
});

export function mapTmdbMovie(tmdb, slug) {
  const trailer = tmdb.videos?.results?.find(v => v.site === 'YouTube' && v.type === 'Trailer');
  return {
    tmdbId: tmdb.id,
    popularity: tmdb.popularity ?? 0, // ความนิยมจาก TMDB (ใช้เรียง "ยอดนิยม")
    imdbId: tmdb.imdb_id,
    source: 'TMDB',
    slug,
    title: tmdb.title,
    titleEn: /[a-z]/i.test(tmdb.original_title || '') ? tmdb.original_title : undefined,
    originalTitle: tmdb.original_title,
    tagline: tmdb.tagline,
    overview: tmdb.overview,
    posterUrl: imgUrl(tmdb.poster_path),
    backdropUrl: imgUrl(tmdb.backdrop_path),
    trailerUrl: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
    releaseDate: tmdb.release_date ? new Date(tmdb.release_date) : null,
    runtime: tmdb.runtime,
    status: (tmdb.status || 'RELEASED').toUpperCase().replace(/ /g, '_'),
    originalLanguage: tmdb.original_language,
    countries: tmdb.production_countries?.map(c => c.iso_3166_1) || [],
    director: tmdb.credits?.crew?.find(c => c.job === 'Director')?.name,
    cast: tmdb.credits?.cast?.slice(0, 15).map(c => ({
      id: c.id, // TMDB person id → หน้า /people/{id}
      name: c.name,
      role: c.character,
      photoUrl: imgUrl(c.profile_path),
    })),
    studio: tmdb.production_companies?.[0]?.name,
    budget: tmdb.budget ? BigInt(tmdb.budget) : null,
    revenue: tmdb.revenue ? BigInt(tmdb.revenue) : null,
    ...tmdbScore(tmdb),
    tmdbGenreIds: tmdb.genres?.map(g => g.id) || [],
  };
}

// สถานะซีรีส์ของ TMDB → enum MovieStatus (Returning Series / Ended / Canceled = ออกอากาศแล้ว)
const TV_STATUS = { 'In Production': 'IN_PRODUCTION', Planned: 'UPCOMING', Pilot: 'UPCOMING' };

// แปลงข้อมูลซีรีส์ TMDB → schema Movie (mediaType = tv)
// ต้องดึง details ด้วย append_to_response: 'credits,videos,external_ids'
// ซีซั่นล่าสุดที่มีวันออน (ตั้งแต่ซีซั่น 2) — รวมซีซั่นที่ประกาศวันแล้วแต่ยังไม่ออน
function latestSeason(tmdb) {
  const s = (tmdb.seasons || [])
    .filter((x) => x.season_number >= 2 && x.air_date)
    .sort((a, b) => b.season_number - a.season_number)[0];
  return s ? { latestSeason: s.season_number, latestSeasonAt: new Date(s.air_date) } : {};
}

export function mapTmdbTv(tmdb, slug) {
  const trailer = tmdb.videos?.results?.find(v => v.site === 'YouTube' && v.type === 'Trailer');
  return {
    tmdbId: tmdb.id,
    mediaType: 'tv',
    popularity: tmdb.popularity ?? 0,
    imdbId: tmdb.external_ids?.imdb_id || null,
    source: 'TMDB',
    slug,
    title: tmdb.name,
    titleEn: /[a-z]/i.test(tmdb.original_name || '') ? tmdb.original_name : undefined,
    originalTitle: tmdb.original_name,
    tagline: tmdb.tagline || null,
    overview: tmdb.overview,
    posterUrl: imgUrl(tmdb.poster_path),
    backdropUrl: imgUrl(tmdb.backdrop_path),
    trailerUrl: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
    releaseDate: tmdb.first_air_date ? new Date(tmdb.first_air_date) : null,
    runtime: tmdb.episode_run_time?.[0] || null,
    status: TV_STATUS[tmdb.status] || 'RELEASED',
    originalLanguage: tmdb.original_language,
    countries: tmdb.origin_country || [],
    director: tmdb.created_by?.map(c => c.name).join(', ') || null, // ซีรีส์ = ผู้สร้าง
    cast: tmdb.credits?.cast?.slice(0, 15).map(c => ({
      id: c.id, // TMDB person id → หน้า /people/{id}
      name: c.name,
      role: c.character,
      photoUrl: imgUrl(c.profile_path),
    })),
    studio: tmdb.networks?.[0]?.name || tmdb.production_companies?.[0]?.name,
    numberOfSeasons: tmdb.number_of_seasons ?? null,
    numberOfEpisodes: tmdb.number_of_episodes ?? null,
    ...latestSeason(tmdb),
    ...tmdbScore(tmdb),
    tmdbGenreIds: tmdb.genres?.map(g => g.id) || [],
  };
}
