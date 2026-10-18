import express from 'express';
import auditController from '../controllers/auditController.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', authenticate, auditController.getAuditLogs);

export default router;
