import fs from 'fs';
import path from 'path';
import { ChallanModel } from '../models/index.js';
import { validateTransition, cleanRegistrationNumber, isValidIndianPlate } from '../services/challanStateMachine.js';
import { recordAuditLog } from '../middleware/auditMiddleware.js';
import { uploadEvidence, isConfigured as isCloudinaryConfigured } from '../config/cloudinary.js';
import config from '../config/config.js';
import mongoose from 'mongoose';

/**
 * Safely find a challan by MongoDB ObjectId or human-readable challanId (e.g. CH-2026-XXXX)
 */
async function findChallanByIdOrCode(id) {
  if (!id) return null;
  if (typeof id === 'string' && mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
    const doc = await ChallanModel.findById(id);
    if (doc) return doc;
  }
  return ChallanModel.findOne({ challanId: id });
}

/**
 * Generate sequential or timestamped Challan ID
 */
function generateChallanId() {
  const year = new Date().getFullYear();
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const timeHex = Date.now().toString(36).toUpperCase().slice(-4);
  return `CH-${year}-${timeHex}${randomSuffix}`;
}

/**
 * Get paginated list of challans with search and filters
 */
async function getChallans(req, res, next) {
  try {
    const {
      status,
      violationType,
      search,
      requiresManual,
      page = 1,
      limit = 15,
      sortBy = 'createdAt',
      order = 'desc'
    } = req.query;

    const filter = {};
    if (status) {
      filter.status = status;
    }
    if (violationType) {
      filter.violationType = violationType;
    }
    if (requiresManual === 'true') {
      filter.requiresManualVerification = true;
    }

    let items = await ChallanModel.find(filter);

    // Apply textual search across challanId and plate numbers
    if (search && search.trim()) {
      const q = search.trim().toUpperCase();
      items = items.filter(c => 
        (c.challanId && c.challanId.toUpperCase().includes(q)) ||
        (c.verifiedPlate && c.verifiedPlate.toUpperCase().includes(q)) ||
        (c.detectedPlate && c.detectedPlate.toUpperCase().includes(q)) ||
        (c.violationName && c.violationName.toUpperCase().includes(q))
      );
    }

    // Sort items
    const sortDir = order === 'asc' ? 1 : -1;
    items.sort((a, b) => {
      const valA = a[sortBy] || '';
      const valB = b[sortBy] || '';
      if (valA < valB) return -1 * sortDir;
      if (valA > valB) return 1 * sortDir;
      return 0;
    });

    const total = items.length;
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const startIndex = (pageNum - 1) * limitNum;
    const paginatedItems = items.slice(startIndex, startIndex + limitNum);

    res.json({
      success: true,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1,
      challans: paginatedItems
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Get Manual Verification Queue
 */
async function getManualQueue(req, res, next) {
  try {
    const { page = 1, limit = 15, search } = req.query;

    let items = await ChallanModel.find({
      $or: [
        { status: 'MANUAL_VERIFICATION_REQUIRED' },
        { requiresManualVerification: true }
      ]
    });

    // Exclude finalized or voided records
    items = items.filter(c => c.status !== 'APPROVED' && c.status !== 'VOIDED' && c.status !== 'REJECTED');

    if (search && search.trim()) {
      const q = search.trim().toUpperCase();
      items = items.filter(c =>
        (c.challanId && c.challanId.includes(q)) ||
        (c.verifiedPlate && c.verifiedPlate.includes(q)) ||
        (c.detectedPlate && c.detectedPlate.includes(q))
      );
    }

    const total = items.length;
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const startIndex = (pageNum - 1) * limitNum;
    const paginated = items.slice(startIndex, startIndex + limitNum);

    res.json({
      success: true,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1,
      queue: paginated
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Get Approved Challan Register
 */
async function getApprovedRegister(req, res, next) {
  try {
    const { page = 1, limit = 15, search, violationType } = req.query;

    const filter = { status: 'APPROVED' };
    if (violationType) filter.violationType = violationType;

    let items = await ChallanModel.find(filter);

    if (search && search.trim()) {
      const q = search.trim().toUpperCase();
      items = items.filter(c =>
        (c.challanId && c.challanId.includes(q)) ||
        (c.verifiedPlate && c.verifiedPlate.includes(q))
      );
    }

    const total = items.length;
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const startIndex = (pageNum - 1) * limitNum;
    const paginated = items.slice(startIndex, startIndex + limitNum);

    res.json({
      success: true,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1,
      approvedChallans: paginated
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Get Rejected / Voided Records
 */
async function getRejectedRecords(req, res, next) {
  try {
    const { page = 1, limit = 15, search } = req.query;

    let items = await ChallanModel.find({
      $or: [
        { status: 'REJECTED' },
        { status: 'VOIDED' }
      ]
    });

    if (search && search.trim()) {
      const q = search.trim().toUpperCase();
      items = items.filter(c =>
        (c.challanId && c.challanId.includes(q)) ||
        (c.verifiedPlate && c.verifiedPlate.includes(q)) ||
        (c.reviewInfo && c.reviewInfo.reason && c.reviewInfo.reason.toUpperCase().includes(q))
      );
    }

    const total = items.length;
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const startIndex = (pageNum - 1) * limitNum;
    const paginated = items.slice(startIndex, startIndex + limitNum);

    res.json({
      success: true,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1,
      rejectedRecords: paginated
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Get single Challan by ID with complete audit and evidence details
 */
async function getChallanById(req, res, next) {
  try {
    const { id } = req.params;
    const challan = await findChallanByIdOrCode(id);

    if (!challan) {
      return res.status(404).json({ success: false, error: 'Challan case not found.' });
    }

    res.json({
      success: true,
      challan
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Helper to upload local evidence to Cloudinary and return secure CDN URL
 */
async function resolveAndUploadToCloudinary(urlOrPath, subfolder = 'snapshots') {
  if (!urlOrPath || typeof urlOrPath !== 'string') return urlOrPath || '';
  if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) {
    return urlOrPath;
  }

  if (!isCloudinaryConfigured) {
    return urlOrPath;
  }

  try {
    let diskPath = null;
    if (fs.existsSync(urlOrPath)) {
      diskPath = urlOrPath;
    } else if (urlOrPath.startsWith('/evidence/')) {
      const rel = urlOrPath.replace(/^\/evidence\//, '');
      const candidate = path.join(config.paths.evidenceDir, rel);
      if (fs.existsSync(candidate)) diskPath = candidate;
    } else if (urlOrPath.startsWith('/video_analysis/')) {
      const rel = urlOrPath.replace(/^\/video_analysis\//, '');
      const candidate = path.join(config.paths.videoAnalysisDir, rel);
      if (fs.existsSync(candidate)) diskPath = candidate;
    } else if (urlOrPath.startsWith('/inspections/')) {
      const rel = urlOrPath.replace(/^\/inspections\//, '');
      const candidate = path.join(config.paths.inspectionsDir, rel);
      if (fs.existsSync(candidate)) diskPath = candidate;
    } else {
      const candidate1 = path.join(config.paths.evidenceDir, 'snapshots', path.basename(urlOrPath));
      const candidate2 = path.join(config.paths.evidenceDir, 'plate_crops', path.basename(urlOrPath));
      if (fs.existsSync(candidate1)) diskPath = candidate1;
      else if (fs.existsSync(candidate2)) diskPath = candidate2;
    }

    if (diskPath && fs.existsSync(diskPath)) {
      console.log(`[CLOUDINARY] Uploading evidence to Cloudinary: ${path.basename(diskPath)}...`);
      const uploaded = await uploadEvidence(diskPath, {
        folder: `${config.cloudinary.folder}/${subfolder}`
      });
      if (uploaded && uploaded.secure_url) {
        console.log(`[CLOUDINARY SUCCESS] Stored on Cloudinary CDN: ${uploaded.secure_url}`);
        return uploaded.secure_url;
      }
    }
  } catch (err) {
    console.warn(`[CLOUDINARY NOTICE] Cloudinary upload for ${urlOrPath} fell back to local:`, err.message);
  }

  return urlOrPath;
}

/**
 * Ingest detection event from Python ML service
 */
async function ingestDetection(req, res, next) {
  try {
    const {
      violationType,
      violationName,
      plate,
      ocrConfidence = 0.0,
      detectionConfidence = 0.0,
      headProofUrl,
      plateCropUrl,
      fullSnapshotUrl,
      source = 'Live CCTV Stream',
      location = 'Sector 4 Main Corridor',
      timestamp
    } = req.body;

    if (!violationType) {
      return res.status(400).json({ success: false, error: 'violationType is required.' });
    }

    const ocrConf = parseFloat(ocrConfidence) || 0;
    const detConf = parseFloat(detectionConfidence) || 0;
    const rawPlate = String(plate || '').trim();

    const isFormatValid = isValidIndianPlate(rawPlate);
    const isHighConf = (ocrConf >= config.thresholds.ocrConfidence) && (detConf >= config.thresholds.modelConfidence);
    const requiresManual = !isFormatValid || !isHighConf || rawPlate.includes('UNREADABLE');

    const status = requiresManual ? 'MANUAL_VERIFICATION_REQUIRED' : 'PENDING_REVIEW';
    const verifiedPlate = requiresManual ? (rawPlate || 'UNREADABLE / MANUAL REVIEW') : cleanRegistrationNumber(rawPlate);

    const fineAmount = violationType === 'TRIPLE_RIDING' ? 2000 : 1000;

    // Duplicate detection: suppress identical violation events on the same plate within 60 seconds
    if (rawPlate && !rawPlate.toUpperCase().includes('UNREADABLE')) {
      const windowStart = new Date(Date.now() - 60 * 1000);
      const existing = await ChallanModel.findOne({
        violationType,
        detectedPlate: rawPlate,
        createdAt: { $gte: windowStart }
      });
      if (existing) {
        return res.status(200).json({
          success: true,
          duplicateSuppressed: true,
          message: `Duplicate detection event for plate ${rawPlate} suppressed within cooldown window.`,
          challan: existing
        });
      }
    }

    // Resolve & upload evidence assets to Cloudinary if available
    let finalHeadUrl = headProofUrl || '';
    let finalPlateCropUrl = plateCropUrl || '';
    let finalFullUrl = fullSnapshotUrl || headProofUrl || '';
    let storageProvider = 'local';

    if (isCloudinaryConfigured) {
      if (headProofUrl) {
        finalHeadUrl = await resolveAndUploadToCloudinary(headProofUrl, 'snapshots');
      }
      if (plateCropUrl) {
        finalPlateCropUrl = await resolveAndUploadToCloudinary(plateCropUrl, 'plate_crops');
      }
      if (fullSnapshotUrl) {
        finalFullUrl = (fullSnapshotUrl === headProofUrl)
          ? finalHeadUrl
          : await resolveAndUploadToCloudinary(fullSnapshotUrl, 'snapshots');
      } else {
        finalFullUrl = finalHeadUrl;
      }

      if (finalHeadUrl && finalHeadUrl.includes('cloudinary.com')) {
        storageProvider = 'cloudinary';
      }
    }

    const challanId = generateChallanId();

    const newChallan = await ChallanModel.create({
      challanId,
      source,
      location,
      violationType,
      violationName: violationName || (violationType === 'TRIPLE_RIDING' ? 'Triple Riding Offense' : 'No Helmet Offense'),
      sectionCode: violationType === 'TRIPLE_RIDING' ? 'Sec 128 / 194C MV Act' : 'Sec 129 / 194D MV Act',
      fineAmount,
      status,
      detectedPlate: rawPlate || 'UNREADABLE / MANUAL REVIEW',
      verifiedPlate,
      detectionConfidence: detConf,
      ocrConfidence: ocrConf,
      requiresManualVerification: requiresManual,
      evidence: {
        headProofUrl: finalHeadUrl,
        plateCropUrl: finalPlateCropUrl,
        fullSnapshotUrl: finalFullUrl,
        storageProvider
      },
      correctionHistory: [],
      reviewInfo: {
        reviewedBy: null,
        reviewedAt: null,
        action: null,
        reason: ''
      },
      eventTimestamp: timestamp ? new Date(timestamp).toISOString() : new Date().toISOString()
    });

    await recordAuditLog({
      action: 'CHALLAN_CREATED',
      actor: { id: 'ml_worker', username: 'ai_inference_engine', role: 'system' },
      targetType: 'challan',
      targetId: challanId,
      details: {
        after: {
          challanId,
          violationType,
          verifiedPlate,
          status,
          ocrConfidence: ocrConf,
          detectionConfidence: detConf
        }
      }
    });

    res.status(201).json({
      success: true,
      challan: newChallan
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Approve a verified challan
 */
async function approveChallan(req, res, next) {
  try {
    const { id } = req.params;
    const { reason = 'Evidence and vehicle registration verified.' } = req.body;

    const challan = await findChallanByIdOrCode(id);
    if (!challan) return res.status(404).json({ success: false, error: 'Challan not found.' });

    // Validate transition
    const validation = validateTransition(challan.status, 'APPROVED', req.user, reason);
    if (!validation.valid) {
      return res.status(400).json({ success: false, error: validation.error });
    }

    // Ensure plate is not unreadable before final approval
    if (!challan.verifiedPlate || challan.verifiedPlate.includes('UNREADABLE') || challan.verifiedPlate.length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Cannot approve challan with unreadable vehicle number plate. Please correct the plate number first.'
      });
    }

    const before = { status: challan.status, reviewInfo: challan.reviewInfo };
    const reviewInfo = {
      reviewedBy: req.user.username,
      reviewedAt: new Date().toISOString(),
      action: 'approved',
      reason
    };

    const updated = await ChallanModel.findByIdAndUpdate(
      challan._id,
      {
        status: 'APPROVED',
        requiresManualVerification: false,
        reviewInfo
      },
      { new: true }
    );

    await recordAuditLog({
      action: 'CHALLAN_APPROVED',
      actor: req.user,
      targetType: 'challan',
      targetId: challan.challanId,
      reason,
      details: { before, after: { status: 'APPROVED', reviewInfo } },
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: `Challan ${challan.challanId} officially approved and recorded in final register.`,
      challan: updated
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Reject a challan with mandatory reason
 */
async function rejectChallan(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const challan = await findChallanByIdOrCode(id);
    if (!challan) return res.status(404).json({ success: false, error: 'Challan not found.' });

    const validation = validateTransition(challan.status, 'REJECTED', req.user, reason);
    if (!validation.valid) {
      return res.status(400).json({ success: false, error: validation.error });
    }

    const before = { status: challan.status, reviewInfo: challan.reviewInfo };
    const trimmedReason = (reason && typeof reason === 'string') ? reason.trim() : '';
    const reviewInfo = {
      reviewedBy: req.user.username,
      reviewedAt: new Date().toISOString(),
      action: 'rejected',
      reason: trimmedReason
    };

    const updated = await ChallanModel.findByIdAndUpdate(
      challan._id,
      {
        status: 'REJECTED',
        reviewInfo
      },
      { new: true }
    );

    await recordAuditLog({
      action: 'CHALLAN_REJECTED',
      actor: req.user,
      targetType: 'challan',
      targetId: challan.challanId,
      reason: trimmedReason,
      details: { before, after: { status: 'REJECTED', reviewInfo } },
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: `Challan ${challan.challanId} rejected with reason: ${trimmedReason}`,
      challan: updated
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Void an approved challan (Super Admin only)
 */
async function voidChallan(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const challan = await findChallanByIdOrCode(id);
    if (!challan) return res.status(404).json({ success: false, error: 'Challan not found.' });

    const validation = validateTransition(challan.status, 'VOIDED', req.user, reason);
    if (!validation.valid) {
      return res.status(400).json({ success: false, error: validation.error });
    }

    const before = { status: challan.status, reviewInfo: challan.reviewInfo };
    const trimmedReason = (reason && typeof reason === 'string') ? reason.trim() : '';
    const reviewInfo = {
      reviewedBy: req.user.username,
      reviewedAt: new Date().toISOString(),
      action: 'voided',
      reason: trimmedReason
    };

    const updated = await ChallanModel.findByIdAndUpdate(
      challan._id,
      {
        status: 'VOIDED',
        reviewInfo
      },
      { new: true }
    );

    await recordAuditLog({
      action: 'CHALLAN_VOIDED',
      actor: req.user,
      targetType: 'challan',
      targetId: challan.challanId,
      reason: trimmedReason,
      details: { before, after: { status: 'VOIDED', reviewInfo } },
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: `Approved Challan ${challan.challanId} successfully voided.`,
      challan: updated
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Correct vehicle registration plate number (and optionally violation classification)
 */
async function correctPlate(req, res, next) {
  try {
    const { id } = req.params;
    const { correctedPlate, correctedViolationType, fineAmount: customFine, reason, autoApprove = false } = req.body;

    const challan = await findChallanByIdOrCode(id);
    if (!challan) return res.status(404).json({ success: false, error: 'Challan not found.' });

    if (req.user && req.user.role === 'auditor') {
      return res.status(403).json({ success: false, error: 'Read-only Auditors are not permitted to modify vehicle registrations.' });
    }

    const cleanPlate = cleanRegistrationNumber(correctedPlate);
    if (!cleanPlate || cleanPlate.length < 4) {
      return res.status(400).json({ success: false, error: 'Valid corrected plate number is required.' });
    }

    const trimmedReason = (reason && typeof reason === 'string') ? reason.trim() : '';
    if (trimmedReason.length < 4) {
      return res.status(400).json({ success: false, error: 'A substantive reason (minimum 4 characters) is required when correcting a challan.' });
    }

    const beforePlate = challan.verifiedPlate;
    const beforeViolation = challan.violationType;
    const beforeFine = challan.fineAmount;

    const correctionRecord = {
      originalPlate: beforePlate,
      correctedPlate: cleanPlate,
      originalViolationType: beforeViolation,
      correctedViolationType: correctedViolationType || beforeViolation,
      originalFine: beforeFine,
      correctedFine: customFine ? Number(customFine) : beforeFine,
      reason: trimmedReason,
      correctedBy: req.user ? req.user.username : 'system',
      timestamp: new Date().toISOString()
    };

    const updates = {
      verifiedPlate: cleanPlate,
      requiresManualVerification: false
    };

    if (correctedViolationType && correctedViolationType !== beforeViolation) {
      updates.violationType = correctedViolationType;
      if (correctedViolationType === 'TRIPLE_RIDING') {
        updates.violationName = 'Triple Riding Offense';
        updates.fineAmount = customFine ? Number(customFine) : 2000;
        updates.sectionCode = 'Sec 128 / 194C MV Act';
      } else if (correctedViolationType === 'MULTIPLE_VIOLATIONS') {
        updates.violationName = 'Multiple Offenses (No Helmet & Triple Riding)';
        updates.fineAmount = customFine ? Number(customFine) : 3000;
        updates.sectionCode = 'Sec 128 / 129 / 194C / 194D MV Act';
      } else {
        updates.violationName = 'No Helmet Offense';
        updates.fineAmount = customFine ? Number(customFine) : 1000;
        updates.sectionCode = 'Sec 129 / 194D MV Act';
      }
    } else if (customFine && Number(customFine) !== beforeFine) {
      updates.fineAmount = Number(customFine);
    }

    // If autoApprove requested and user is authorized
    if (autoApprove && req.user.role !== 'auditor') {
      updates.status = 'APPROVED';
      updates.reviewInfo = {
        reviewedBy: req.user.username,
        reviewedAt: new Date().toISOString(),
        action: 'approved',
        reason: `Challan corrected and approved: ${trimmedReason}`
      };
    } else if (challan.status === 'APPROVED') {
      // If already approved, retain APPROVED status and record correction under reviewInfo
      updates.status = 'APPROVED';
      updates.reviewInfo = {
        reviewedBy: req.user.username,
        reviewedAt: new Date().toISOString(),
        action: 'amended',
        reason: `Approved record amended: ${trimmedReason}`
      };
    } else if (challan.status === 'MANUAL_VERIFICATION_REQUIRED') {
      // Return to PENDING_REVIEW so reviewer can inspect or approve later
      updates.status = 'PENDING_REVIEW';
    }

    const updated = await ChallanModel.findByIdAndUpdate(
      challan._id,
      {
        ...updates,
        $push: { correctionHistory: correctionRecord }
      },
      { new: true }
    );

    await recordAuditLog({
      action: challan.status === 'APPROVED' ? 'APPROVED_CHALLAN_AMENDED' : 'PLATE_CORRECTED',
      actor: req.user,
      targetType: 'challan',
      targetId: challan.challanId,
      reason: reason.trim(),
      details: {
        before: { plate: beforePlate, violation: beforeViolation },
        after: { plate: cleanPlate, violation: updates.violationType || beforeViolation, status: updates.status || challan.status }
      },
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: `Registration number updated to ${cleanPlate}. Original read preserved in audit history.`,
      challan: updated
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Flag a case for manual verification queue
 */
async function flagManual(req, res, next) {
  try {
    const { id } = req.params;
    const { reason = 'Reviewer flagged for plate clarity inspection.' } = req.body;

    const challan = await findChallanByIdOrCode(id);
    if (!challan) return res.status(404).json({ success: false, error: 'Challan not found.' });

    const updated = await ChallanModel.findByIdAndUpdate(
      challan._id,
      {
        status: 'MANUAL_VERIFICATION_REQUIRED',
        requiresManualVerification: true
      },
      { new: true }
    );

    await recordAuditLog({
      action: 'CHALLAN_FLAGGED_MANUAL',
      actor: req.user,
      targetType: 'challan',
      targetId: challan.challanId,
      reason,
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: `Case ${challan.challanId} moved to Manual Verification Queue.`,
      challan: updated
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Export approved challans as CSV report
 */
async function exportApprovedCSV(req, res, next) {
  try {
    const challans = await ChallanModel.find({ status: 'APPROVED' });

    let csvContent = 'Challan_ID,Verified_Plate,Detected_Plate,Violation_Type,Fine_Amount,Section_Code,Event_Timestamp,Approved_At,Reviewing_Admin,OCR_Conf,Detection_Conf,Location,Head_Proof_File,Plate_Crop_File\n';

    for (const c of challans) {
      const row = [
        c.challanId,
        c.verifiedPlate,
        c.detectedPlate,
        c.violationType,
        c.fineAmount,
        `"${c.sectionCode || ''}"`,
        c.eventTimestamp,
        c.reviewInfo?.reviewedAt || '',
        c.reviewInfo?.reviewedBy || '',
        c.ocrConfidence,
        c.detectionConfidence,
        `"${c.location || ''}"`,
        `"${c.evidence?.headProofUrl || ''}"`,
        `"${c.evidence?.plateCropUrl || ''}"`
      ];
      csvContent += row.join(',') + '\n';
    }

    await recordAuditLog({
      action: 'REPORT_EXPORTED',
      actor: req.user,
      targetType: 'challan',
      targetId: 'all_approved',
      details: { count: challans.length },
      ipAddress: req.ip
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="approved_challans_${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csvContent);
  } catch (err) {
    next(err);
  }
}

export {
  getChallans,
  getManualQueue,
  getApprovedRegister,
  getRejectedRecords,
  getChallanById,
  ingestDetection,
  approveChallan,
  rejectChallan,
  voidChallan,
  correctPlate,
  flagManual,
  exportApprovedCSV
};

export default {
  getChallans,
  getManualQueue,
  getApprovedRegister,
  getRejectedRecords,
  getChallanById,
  ingestDetection,
  approveChallan,
  rejectChallan,
  voidChallan,
  correctPlate,
  flagManual,
  exportApprovedCSV
};
