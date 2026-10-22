import http from 'http';
import mongoose from 'mongoose';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import config from '../config/config.js';
import { connectDB, getDBStatus } from '../config/db.js';
import { cloudinary, isConfigured, uploadEvidence } from '../config/cloudinary.js';
import app from '../server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function makeRequest(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const reqOptions = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      timeout: options.timeout || 10000
    };

    const req = http.request(reqOptions, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body || '{}') });
        } catch (e) {
          resolve({ status: res.statusCode, raw: body });
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timeout requesting ${urlStr}`));
    });

    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function runCheck() {
  console.log('================================================================');
  console.log('🔍 RIDEWATCH FULL-STACK INTEGRATION & CONNECTIVITY AUDIT');
  console.log('================================================================\n');

  let backendServer;
  let mlProcess;
  const results = {
    database: false,
    cloudinary: false,
    backendServer: false,
    mlService: false,
    mlToBackendSync: false,
    backendToMlProxy: false
  };

  try {
    // 1. Check Database
    console.log('[1/6] Testing Database Connection...');
    await connectDB();
    const dbStatus = getDBStatus();
    console.log(`  -> Database Status: Connected=${dbStatus.connected}, Mode=${dbStatus.mode}`);
    results.database = dbStatus.connected;

    // 2. Check Cloudinary
    console.log('\n[2/6] Testing Cloudinary API...');
    console.log(`  -> Cloud Name configured: ${config.cloudinary.cloudName}`);
    if (isConfigured) {
      const ping = await cloudinary.api.ping();
      console.log(`  -> Cloudinary Ping: Status=${ping.status}, Allowed=${ping.rate_limit_allowed}, Remaining=${ping.rate_limit_remaining}`);
      results.cloudinary = (ping.status === 'ok');
    } else {
      console.log('  -> Cloudinary: Not configured or placeholders detected.');
    }

    // 3. Start Backend Server on Port 5000
    console.log('\n[3/6] Starting Node.js Backend Server on Port 5000...');
    await new Promise((resolve) => {
      backendServer = app.listen(5000, () => {
        console.log('  -> Backend Server listening on http://localhost:5000');
        resolve();
      });
    });
    const health = await makeRequest('http://localhost:5000/api/health');
    console.log(`  -> Backend Health Check: Status=${health.status}, Service='${health.data.service}'`);
    results.backendServer = (health.status === 200 && health.data.status === 'online');

    // 4. Start Python ML Inference Microservice on Port 5001
    console.log('\n[4/6] Starting Python ML Inference Service on Port 5001...');
    const mlDir = path.resolve(__dirname, '../../ML');
    mlProcess = spawn('python', ['-u', 'app.py'], {
      cwd: mlDir,
      env: { ...process.env, ML_PORT: '5001', BACKEND_INGEST_URL: 'http://localhost:5000/api/challans/ingest' },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    mlProcess.stdout.on('data', (d) => {
      const msg = d.toString().trim();
      if (msg.includes('RIDEWATCH PYTHON') || msg.includes('WARM-UP COMPLETE')) {
        console.log(`  [ML LOG] ${msg.split('\n')[0]}`);
      }
    });

    mlProcess.stderr.on('data', (d) => {
      // ignore debug warnings
    });

    // Wait up to 15 seconds for ML service to bind to 5001
    let mlOnline = false;
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 500));
      try {
        const mlHealth = await makeRequest('http://localhost:5001/api/health', { timeout: 1000 });
        if (mlHealth.status === 200) {
          console.log(`  -> ML Service Online! Models:`, mlHealth.data.modelsLoaded);
          console.log(`  -> Current Source: ${mlHealth.data.currentSource}, Device: ${mlHealth.data.device}`);
          mlOnline = true;
          break;
        }
      } catch (e) {
        // keep waiting
      }
    }
    results.mlService = mlOnline;

    // 5. Test ML -> Backend Webhook Sync
    console.log('\n[5/6] Testing ML -> Backend Violation Ingestion Webhook...');
    const testPlate = 'KA04EQ' + Math.floor(1000 + Math.random() * 9000);
    const ingestRes = await makeRequest('http://localhost:5000/api/challans/ingest', {
      method: 'POST'
    }, {
      violationType: 'TRIPLE_RIDING',
      violationName: 'Triple Riding Offense',
      plate: testPlate,
      ocrConfidence: 0.88,
      detectionConfidence: 0.82,
      headProofUrl: '/evidence/snapshots/head_test.jpg',
      plateCropUrl: '/evidence/plate_crops/plate_test.jpg',
      source: 'CCTV Camera 04 North Corridor',
      location: 'MG Road Junction',
      timestamp: new Date().toISOString()
    });

    console.log(`  -> Ingestion HTTP Status: ${ingestRes.status}`);
    if (ingestRes.status === 201 && ingestRes.data.success) {
      console.log(`  -> Ingested Challan Case ID: ${ingestRes.data.challan.challanId}`);
      console.log(`  -> Status: ${ingestRes.data.challan.status}`);
      console.log(`  -> Verified Plate: ${ingestRes.data.challan.verifiedPlate}`);
      results.mlToBackendSync = true;
    } else {
      console.error('  -> Ingest Failed:', ingestRes.data || ingestRes.raw);
    }

    // 6. Test Backend -> ML Service Proxy
    console.log('\n[6/6] Testing Backend -> ML Service Bidirectional Proxy...');
    // Login to get token for proxy endpoint
    const loginRes = await makeRequest('http://localhost:5000/api/auth/login', {
      method: 'POST'
    }, { identifier: 'admin', password: 'Admin@123' });

    if (loginRes.data && loginRes.data.token) {
      const proxyRes = await makeRequest('http://localhost:5000/api/ml/status', {
        headers: { Authorization: `Bearer ${loginRes.data.token}` }
      });
      console.log(`  -> Proxy /api/ml/status HTTP: ${proxyRes.status}`);
      if (proxyRes.status === 200 && proxyRes.data.serviceOnline === true) {
        console.log(`  -> Proxied successfully to ML service! Details:`, proxyRes.data.details);
        results.backendToMlProxy = true;
      }
    }

  } catch (err) {
    console.error('Audit exception:', err);
  } finally {
    if (backendServer) {
      backendServer.close();
      console.log('\n[SHUTDOWN] Backend test server closed.');
    }
    if (mlProcess) {
      mlProcess.kill('SIGTERM');
      console.log('[SHUTDOWN] ML test service process terminated.');
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }

  console.log('\n================================================================');
  console.log('📊 FINAL CONNECTIVITY SUMMARY');
  console.log('================================================================');
  console.log(`  Database Connected:           ${results.database ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Cloudinary Storage API:       ${results.cloudinary ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Node.js Backend (Port 5000):  ${results.backendServer ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Python ML Engine (Port 5001): ${results.mlService ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  ML -> Backend Ingestion:      ${results.mlToBackendSync ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Backend -> ML Proxy Bridge:   ${results.backendToMlProxy ? '✅ PASS' : '❌ FAIL'}`);
  console.log('================================================================\n');

  process.exit(Object.values(results).every(v => v === true) ? 0 : 1);
}

runCheck();
