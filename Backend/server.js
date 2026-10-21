import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import { fileURLToPath } from 'url';
import config from './config/config.js';
import { connectDB, getDBStatus } from './config/db.js';
import errorHandler from './middleware/errorHandler.js';
import { UserModel } from './models/index.js';
import { seedDatabase } from './scripts/seed.js';

// Import routes
import authRoutes from './routes/authRoutes.js';
import challanRoutes from './routes/challanRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import evidenceRoutes from './routes/evidenceRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import mlBridgeRoutes from './routes/mlBridgeRoutes.js';

const app = express();

// Security and utility middleware
app.use(helmet({
  crossOriginResourcePolicy: false, // Allows cross-origin image & video loading for frontend evidence viewers
  contentSecurityPolicy: false
}));

app.use(cors({
  origin: '*', // Allow frontend development ports (Vite on 3000, 5173, etc.)
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(morgan('dev'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static asset folders for existing ML evidence and uploads
app.use('/evidence', express.static(config.paths.evidenceDir));
app.use('/inspections', express.static(config.paths.inspectionsDir));
app.use('/video_analysis', express.static(config.paths.videoAnalysisDir));
app.use('/uploads', express.static(config.paths.uploadsDir));

// System Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    service: 'RideWatch Node.js Core Backend',
    database: getDBStatus(),
    environment: config.env
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/challans', challanRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/evidence', evidenceRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/ml', mlBridgeRoutes);

// 404 handler
app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: `API route '${req.originalUrl}' not found.` });
});

// Centralized error handler
app.use(errorHandler);

// Auto-seed and start server
export async function startServer() {
  try {
    await connectDB();
  } catch (dbErr) {
    console.error(`[DATABASE] Connection error: ${dbErr.message}`);
  }

  // Run initial seed if database has no users
  try {
    const userCount = await UserModel.countDocuments();
    if (userCount === 0) {
      console.log('[SEED] No users detected. Running initial system seeder...');
      await seedDatabase();
    }
  } catch (seedErr) {
    console.warn('[SEED NOTICE]', seedErr.message);
  }

  const PORT = config.port;
  return app.listen(PORT, () => {
    console.log('='.repeat(70));
    console.log(`🛡️  RIDEWATCH ENFORCEMENT BACKEND RUNNING ON http://localhost:${PORT}`);
    console.log(`📡 Database Mode: ${getDBStatus().mode}`);
    console.log(`🔒 Authentication: JWT Active (Roles: super_admin, reviewing_admin, auditor)`);
    console.log(`📸 Evidence Serving: /evidence, /inspections, /api/evidence/file/*`);
    console.log('='.repeat(70));
  });
}

// Start server if executed directly
const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  startServer();
}

export default app;
