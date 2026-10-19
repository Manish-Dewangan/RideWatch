import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import mlBridgeController from '../controllers/mlBridgeController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import config from '../config/config.js';

const router = express.Router();

// Configure multer storage for video uploads directly into ML uploads directory
const uploadsDir = config.paths.uploadsDir;
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const videoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniqueName = `upload_${Date.now()}_${cleanName}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage: videoStorage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500MB max video upload
  fileFilter: (req, file, cb) => {
    const allowed = /\.(mp4|avi|mov|mkv|webm|ts)$/i;
    if (allowed.test(file.originalname)) {
      return cb(null, true);
    }
    cb(new Error('Invalid video format. Allowed: .mp4, .avi, .mov, .mkv, .webm, .ts'));
  }
});

// ML microservice status & capabilities
router.get('/status', authenticate, mlBridgeController.getStatus);

// Video file management & uploads
router.get('/videos', authenticate, mlBridgeController.getVideos);
router.post('/upload-video', authenticate, upload.single('video'), mlBridgeController.uploadVideo);

// Video Analysis and Job Progress
router.post('/analyze-video', authenticate, mlBridgeController.proxyAnalyzeVideo);
router.get('/video-job/:jobId', authenticate, mlBridgeController.proxyJobStatus);

// Live Camera & Stream Source Switching
router.post('/camera-control', authenticate, mlBridgeController.proxyCameraControl);
router.post('/switch-source', authenticate, mlBridgeController.proxySwitchSource);

export default router;
