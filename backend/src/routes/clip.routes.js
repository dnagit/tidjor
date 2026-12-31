import { Router } from 'express';
import { list, sitemap, getOne, adminList, create, update, remove, syncYoutube } from '../controllers/clip.controller.js';
import { requireAuth, requireModerator } from '../middleware/auth.middleware.js';

const r = Router();
r.get('/', list);
r.get('/sitemap', sitemap);
r.get('/:id', getOne);
r.get('/admin/all', requireAuth, requireModerator, adminList);
r.post('/admin/sync-youtube', requireAuth, requireModerator, syncYoutube);
r.post('/', requireAuth, requireModerator, create);
r.patch('/:id', requireAuth, requireModerator, update);
r.delete('/:id', requireAuth, requireModerator, remove);
export default r;
