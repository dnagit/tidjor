import { Router } from 'express';
import { requireAuth, requireModerator } from '../middleware/auth.middleware.js';
import { KINDS, PLATFORMS, buildImage, buildPost } from '../services/social.service.js';
import { fbConfigured, postNews } from '../services/facebook.service.js';

// ระบบสร้างโพสต์ (หน้าแอดมิน /admin/social)
//   GET /api/social/posts?platform=facebook|line|pantip  — ข้อความทุกหัวข้อ (แอดมิน/ผู้ดูแล)
//   GET /api/social/image/:kind.png                     — รูปปก 1080×1080 (เปิดได้ทั่วไป ใช้แท็ก <img> / ดาวน์โหลด)
const r = Router();

r.get('/posts', requireAuth, requireModerator, async (req, res, next) => {
  try {
    const platform = PLATFORMS.includes(req.query.platform) ? req.query.platform : 'facebook';
    const posts = [];
    for (const k of KINDS) {
      const p = await buildPost(k.key, platform).catch((err) => ({ kind: k.key, error: err.message }));
      if (p) posts.push({ ...p, label: k.label });
    }
    res.json({ platform, posts });
  } catch (err) { next(err); }
});

r.get('/image/:kind.png', async (req, res, next) => {
  try {
    if (!KINDS.some((k) => k.key === req.params.kind)) return res.status(404).end();
    const buf = await buildImage(req.params.kind);
    if (!buf) return res.status(404).end();
    res.set('Content-Type', 'image/png');
    res.set('Cross-Origin-Resource-Policy', 'cross-origin'); // ให้หน้าเว็บ (คนละโดเมนกับ API) แสดงรูปได้
    res.set('Cache-Control', 'public, max-age=3600');
    if (req.query.download) res.set('Content-Disposition', `attachment; filename="tidjor-${req.params.kind}.png"`);
    res.send(buf);
  } catch (err) { next(err); }
});

// โพสต์ข่าวลงเพจ Facebook (แอดมินกดเอง — ใช้กับข่าวเก่าหรือข่าวที่โพสต์อัตโนมัติไม่สำเร็จ)
r.get('/facebook/status', requireAuth, requireModerator, (req, res) => res.json({ configured: fbConfigured(), autopost: fbConfigured() && process.env.FB_AUTOPOST !== '0' }));
r.post('/facebook/news/:id', requireAuth, requireModerator, async (req, res) => {
  try {
    res.json(await postNews(req.params.id));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default r;
