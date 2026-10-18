import express from 'express';
import authController from '../controllers/authController.js';
import { authenticate, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

// Public route: Login
router.post('/login', authController.login);

// Protected routes
router.get('/me', authenticate, authController.getMe);

// Super Admin only routes
router.post('/register', authenticate, authorize('super_admin'), authController.register);
router.get('/users', authenticate, authorize('super_admin'), authController.getUsers);
router.patch('/users/:id/role', authenticate, authorize('super_admin'), authController.updateUserRole);

export default router;
