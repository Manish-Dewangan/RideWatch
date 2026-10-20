import express from 'express';
import challanController from '../controllers/challanController.js';
import { authenticate, authorize } from '../middleware/authMiddleware.js';
import { validatePlateCorrection, validateRejection } from '../middleware/validationMiddleware.js';

const router = express.Router();

// Ingestion endpoint (called by Python ML Inference Service)
router.post('/ingest', challanController.ingestDetection);

// General Challan listing and case inspection (Authenticated)
router.get('/', authenticate, challanController.getChallans);
router.get('/manual-queue', authenticate, challanController.getManualQueue);
router.get('/approved', authenticate, challanController.getApprovedRegister);
router.get('/rejected', authenticate, challanController.getRejectedRecords);
router.get('/export/csv', authenticate, challanController.exportApprovedCSV);
router.get('/:id', authenticate, challanController.getChallanById);

// Reviewer & Admin operations (Forbidden for Read-only Auditors)
router.post(
  '/:id/approve',
  authenticate,
  authorize('super_admin', 'reviewing_admin'),
  challanController.approveChallan
);

router.post(
  '/:id/reject',
  authenticate,
  authorize('super_admin', 'reviewing_admin'),
  validateRejection,
  challanController.rejectChallan
);

router.post(
  '/:id/correct-plate',
  authenticate,
  authorize('super_admin', 'reviewing_admin'),
  validatePlateCorrection,
  challanController.correctPlate
);

router.post(
  '/:id/flag-manual',
  authenticate,
  authorize('super_admin', 'reviewing_admin'),
  challanController.flagManual
);

// Super Admin only: Void an approved challan
router.post(
  '/:id/void',
  authenticate,
  authorize('super_admin'),
  validateRejection,
  challanController.voidChallan
);

export default router;
