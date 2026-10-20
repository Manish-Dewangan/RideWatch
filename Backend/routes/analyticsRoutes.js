import express from 'express';
import analyticsController from '../controllers/analyticsController.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/dashboard-summary', authenticate, analyticsController.getDashboardSummary);
router.get('/reports', authenticate, analyticsController.getReportsData);

export default router;
