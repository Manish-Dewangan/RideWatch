import path from 'path';
import fs from 'fs';
import config from '../config/config.js';
import { uploadEvidence } from '../config/cloudinary.js';
import { EvidenceModel } from '../models/index.js';
import { recordAuditLog } from '../middleware/auditMiddleware.js';

/**
 * Search candidate directories to resolve an evidence filename
 */
function resolveFilePath(filename) {
  const cleanName = path.basename(filename);
  const candidateDirs = [
    path.join(config.paths.evidenceDir, 'snapshots'),
    path.join(config.paths.evidenceDir, 'plate_crops'),
    config.paths.evidenceDir,
    config.paths.inspectionsDir,
    config.paths.videoAnalysisDir,
    config.paths.uploadsDir
  ];

  for (const dir of candidateDirs) {
    const fullPath = path.join(dir, cleanName);
    if (fs.existsSync(fullPath)) {
      return fullPath;
    }
  }

  // Also check if relative subpath inside evidenceDir or videoAnalysisDir was passed
  const directPath = path.join(config.paths.evidenceDir, filename);
  if (fs.existsSync(directPath)) return directPath;

  const vaPath = path.join(config.paths.videoAnalysisDir, filename);
  if (fs.existsSync(vaPath)) return vaPath;

  return null;
}

/**
 * Stream evidence image or video file with graceful SVG placeholder fallback
 */
function serveFile(req, res) {
  const filename = req.params.filename || req.params[0];
  const targetPath = resolveFilePath(filename);

  if (targetPath && fs.existsSync(targetPath)) {
    const ext = path.extname(targetPath).toLowerCase();
    const mimeTypes = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.mp4': 'video/mp4'
    };
    const contentType = mimeTypes[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return fs.createReadStream(targetPath).pipe(res);
  }

  // Fallback SVG placeholder when asset is not present on disk
  const svgFallback = `
    <svg xmlns="http://www.w3.org/2000/svg" width="400" height="240" viewBox="0 0 400 240" fill="#1e293b">
      <rect width="100%" height="100%" rx="8"/>
      <path d="M160 100 L200 60 L240 100 M240 140 L200 180 L160 140" stroke="#475569" stroke-width="3" fill="none"/>
      <text x="50%" y="45%" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="14" font-weight="600">
        EVIDENCE ASSET
      </text>
      <text x="50%" y="60%" text-anchor="middle" fill="#64748b" font-family="sans-serif" font-size="12">
        ${path.basename(filename)}
      </text>
      <text x="50%" y="75%" text-anchor="middle" fill="#38bdf8" font-family="sans-serif" font-size="11">
        Stored in Local Archive / Cloudinary
      </text>
    </svg>
  `;
  res.setHeader('Content-Type', 'image/svg+xml');
  res.send(svgFallback.trim());
}

/**
 * Authenticated upload for evidence assets (Cloudinary with local fallback)
 */
async function uploadAsset(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No evidence file uploaded.' });
    }

    const { caseId = 'unassigned', evidenceType = 'snapshot' } = req.body;
    const localPath = req.file.path;

    // Upload via Cloudinary service (or local fallback)
    const uploadResult = await uploadEvidence(localPath, {
      public_id: `evidence_${caseId}_${Date.now()}`
    });

    const assetId = `ASSET-${Date.now().toString(36).toUpperCase()}`;

    const assetRecord = await EvidenceModel.create({
      assetId,
      caseId,
      evidenceType,
      originalFilename: req.file.originalname,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      storageProvider: uploadResult.provider,
      cloudinaryPublicId: uploadResult.public_id,
      secureUrl: uploadResult.secure_url,
      localFilePath: localPath,
      uploadedBy: req.user ? req.user.username : 'system'
    });

    if (req.user) {
      await recordAuditLog({
        action: 'EVIDENCE_UPLOADED',
        actor: req.user,
        targetType: 'evidence',
        targetId: assetId,
        details: { caseId, evidenceType, provider: uploadResult.provider },
        ipAddress: req.ip
      });
    }

    res.status(201).json({
      success: true,
      asset: assetRecord
    });
  } catch (err) {
    next(err);
  }
}

export {
  serveFile,
  uploadAsset
 };

export default {
  serveFile,
  uploadAsset
};
