import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import evidenceController from '../controllers/evidenceController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import config from '../config/config.js';

const router = express.Router();

// Configure multer for file uploads
const tempUploadDir = path.join(config.paths.uploadsDir, 'temp');
if (!fs.existsSync(tempUploadDir)) {
  fs.mkdirSync(tempUploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, tempUploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'evidence-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max file size
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp|mp4/;
    const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
    if (allowed.test(ext)) {
      return cb(null, true);
    }
    cb(new Error('Invalid file type. Allowed: jpg, jpeg, png, webp, mp4'));
  }
});

// File streaming endpoint (Public / session-aware)
router.get('/file/:filename', evidenceController.serveFile);
router.get('/file/*', evidenceController.serveFile);

// Authenticated upload endpoint
router.post('/upload', authenticate, upload.single('evidence'), evidenceController.uploadAsset);

export default router;
