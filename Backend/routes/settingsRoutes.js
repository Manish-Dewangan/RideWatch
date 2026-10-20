import express from 'express';
import settingsController from '../controllers/settingsController.js';
import { authenticate, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', authenticate, settingsController.getSettings);
router.put('/', authenticate, authorize('super_admin'), settingsController.updateSettings);

export default router;
