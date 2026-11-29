// ตัวเล่นคลิปกลางของทั้งเว็บ (popup) — โหลด iframe ของ TikTok/YouTube เฉพาะเมื่อกดดู
export function useClipPlayer() {
  const current = useState<any | null>('clip-player', () => null);
  function play(clip: any) {
    current.value = clip;
    track('play_clip', { platform: clip.platform, item_id: clip.videoId, movie: clip.movie?.slug });
  }
  return { current, play, close: () => { current.value = null; } };
}

export function clipEmbedUrl(c: { platform: string; videoId: string }) {
  return c.platform === 'tiktok'
    ? `https://www.tiktok.com/player/v1/${c.videoId}?autoplay=1&music_info=1&description=1&rel=0`
    : `https://www.youtube-nocookie.com/embed/${c.videoId}?autoplay=1&rel=0&playsinline=1`;
}

// ภาพปก: ของคลิป → ไม่มีก็ใช้โปสเตอร์เรื่องที่เกี่ยวข้อง
export function clipThumb(c: any, apiBase: string) {
  const t = c.thumbnailUrl;
  if (t) return t.startsWith('/uploads') ? `${apiBase.replace(/\/+$/, '')}${t}` : t;
  return c.movie?.posterUrl ? tmdbImg(c.movie.posterUrl, 'w342') : null;
}
