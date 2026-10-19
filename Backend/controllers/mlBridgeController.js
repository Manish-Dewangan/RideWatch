import http from 'http';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { URL } from 'url';
import config from '../config/config.js';

/**
 * Generic helper to proxy JSON requests to Python ML Service
 */
function requestPythonService(endpointPath, method = 'GET', data = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(endpointPath, config.mlServiceUrl);
    const client = parsedUrl.protocol === 'https:' ? https : http;

    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers
      },
      timeout: 15000
    };

    const req = client.request(options, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(body || '{}');
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, raw: body });
        }
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Connection to Python ML service timed out.'));
    });

    if (data) {
      req.write(typeof data === 'string' ? data : JSON.stringify(data));
    }
    req.end();
  });
}

/**
 * Get ML Service Health & Model Readiness
 */
export async function getStatus(req, res) {
  try {
    const result = await requestPythonService('/api/health');
    res.json({
      success: true,
      serviceOnline: true,
      serviceUrl: config.mlServiceUrl,
      details: result.data
    });
  } catch (err) {
    res.json({
      success: true,
      serviceOnline: false,
      serviceUrl: config.mlServiceUrl,
      message: 'Python ML Inference Service is offline or starting up.',
      instructions: 'Start the Python ML service via: cd ML && python app.py'
    });
  }
}

/**
 * List available surveillance & sample videos in uploads directory
 */
export async function getVideos(req, res, next) {
  try {
    const result = await requestPythonService('/api/videos', 'GET');
    if (result.data?.success) {
      return res.json(result.data);
    }
    // Fallback: list directly from config.paths.uploadsDir
    const uploadsDir = config.paths.uploadsDir;
    const files = fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir) : [];
    const videos = files
      .filter(f => /\.(mp4|avi|mov|mkv|webm|ts)$/i.test(f))
      .map(f => {
        const fullPath = path.join(uploadsDir, f);
        const stat = fs.statSync(fullPath);
        return {
          filename: f,
          path: fullPath,
          size_mb: Math.round((stat.size / (1024 * 1024)) * 100) / 100,
          modified_at: stat.mtime.toISOString().replace('T', ' ').slice(0, 19)
        };
      });

    res.json({ success: true, videos });
  } catch (err) {
    // If Python service is offline, return local files
    try {
      const uploadsDir = config.paths.uploadsDir;
      const files = fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir) : [];
      const videos = files
        .filter(f => /\.(mp4|avi|mov|mkv|webm|ts)$/i.test(f))
        .map(f => {
          const fullPath = path.join(uploadsDir, f);
          const stat = fs.statSync(fullPath);
          return {
            filename: f,
            path: fullPath,
            size_mb: Math.round((stat.size / (1024 * 1024)) * 100) / 100,
            modified_at: stat.mtime.toISOString().replace('T', ' ').slice(0, 19)
          };
        });
      res.json({ success: true, videos });
    } catch (localErr) {
      next(err);
    }
  }
}

/**
 * Upload video file handler (saved directly to uploadsDir)
 */
export async function uploadVideo(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No video file uploaded.' });
    }

    const file = req.file;
    const sizeMb = Math.round((file.size / (1024 * 1024)) * 100) / 100;

    res.status(201).json({
      success: true,
      message: `Video '${file.originalname}' uploaded successfully (${sizeMb} MB).`,
      filename: file.filename,
      original_name: file.originalname,
      size_mb: sizeMb,
      path: file.path
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Trigger video analysis job via Python service
 */
export async function proxyAnalyzeVideo(req, res, next) {
  try {
    const result = await requestPythonService('/api/analyze_video', 'POST', req.body);
    res.status(result.status || 200).json(result.data || result.raw);
  } catch (err) {
    res.status(503).json({
      success: false,
      error: `Could not reach Python ML service at ${config.mlServiceUrl}. Ensure Python service is running on port 5001.`
    });
  }
}

/**
 * Get video job status from Python service
 */
export async function proxyJobStatus(req, res, next) {
  try {
    const { jobId } = req.params;
    const result = await requestPythonService(`/api/video_job_status/${jobId}`, 'GET');
    res.status(result.status || 200).json(result.data || result.raw);
  } catch (err) {
    res.status(503).json({
      success: false,
      error: `Could not reach Python ML service to fetch job ${req.params.jobId}.`
    });
  }
}

/**
 * Control camera connection on Python service
 */
export async function proxyCameraControl(req, res, next) {
  try {
    const { action, source } = req.body;
    const endpoint = action === 'stop' ? '/api/stop_camera' : '/api/connect_camera';
    const result = await requestPythonService(endpoint, 'POST', { source: source || '0' });
    res.status(result.status || 200).json(result.data || result.raw);
  } catch (err) {
    res.status(503).json({
      success: false,
      error: `Could not reach Python ML service to control camera stream.`
    });
  }
}

/**
 * Switch active stream source to a specified video or camera
 */
export async function proxySwitchSource(req, res, next) {
  try {
    const result = await requestPythonService('/api/switch_source', 'POST', req.body);
    res.status(result.status || 200).json(result.data || result.raw);
  } catch (err) {
    res.status(503).json({
      success: false,
      error: `Could not reach Python ML service to switch stream source.`
    });
  }
}

export default {
  getStatus,
  getVideos,
  uploadVideo,
  proxyAnalyzeVideo,
  proxyJobStatus,
  proxyCameraControl,
  proxySwitchSource
};
