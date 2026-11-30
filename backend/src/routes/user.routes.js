import { Router } from 'express';
import { publicProfile, updateMe, deleteMe, uploadAvatar, removeAvatar } from '../controllers/user.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { upload } from '../middleware/upload.middleware.js';

const r = Router();
r.get('/profile/:username', publicProfile);
r.patch('/me', requireAuth, updateMe);
r.post('/me/avatar', requireAuth, upload.single('image'), uploadAvatar);
r.delete('/me/avatar', requireAuth, removeAvatar);
r.delete('/me', requireAuth, deleteMe);
export default r;
