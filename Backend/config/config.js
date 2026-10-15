import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5000', 10),
  jwtSecret: process.env.JWT_SECRET || 'ridewatch_super_secure_jwt_dev_secret_2026_xyz',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  
  // Database configuration (Online MongoDB / Atlas)
  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/ridewatch_db',
  
  // Cloudinary configuration
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_FOLDER || 'ridewatch_evidence'
  },

  // Python ML Inference Service endpoint
  mlServiceUrl: process.env.ML_SERVICE_URL || 'http://localhost:5001',

  // Configurable confidence defaults
  thresholds: {
    ocrConfidence: parseFloat(process.env.DEFAULT_OCR_THRESHOLD || '0.40'),
    modelConfidence: parseFloat(process.env.DEFAULT_MODEL_THRESHOLD || '0.40')
  },

  // Storage paths
  paths: (() => {
    const mlRoot = fs.existsSync(path.resolve(__dirname, '../ML/models'))
      ? path.resolve(__dirname, '../ML')
      : (fs.existsSync(path.resolve(__dirname, '../../ML/models'))
        ? path.resolve(__dirname, '../../ML')
        : (fs.existsSync(path.resolve(__dirname, '../../models'))
          ? path.resolve(__dirname, '../..')
          : path.resolve(__dirname, '../../Traffic-Voilaton-Detection_ML/ML')));
    return {
      mlRoot,
      uploadsDir: path.resolve(mlRoot, 'uploads'),
      evidenceDir: path.resolve(mlRoot, 'runs/realtime_violations'),
      inspectionsDir: path.resolve(mlRoot, 'runs/image_inspections'),
      videoAnalysisDir: path.resolve(mlRoot, 'runs/video_analysis')
    };
  })()
};

export default config;
