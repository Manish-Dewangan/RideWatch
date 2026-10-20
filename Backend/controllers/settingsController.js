import { SystemConfigModel } from '../models/index.js';
import { recordAuditLog } from '../middleware/auditMiddleware.js';
import config from '../config/config.js';

/**
 * Get current system configuration
 */
async function getSettings(req, res, next) {
  try {
    let settings = await SystemConfigModel.findOne({ key: 'global_settings' });
    if (!settings) {
      settings = await SystemConfigModel.create({
        key: 'global_settings',
        ocrConfidenceThreshold: config.thresholds.ocrConfidence,
        detectionConfidenceThreshold: config.thresholds.modelConfidence,
        autoFlagUnreadable: true,
        plateRegexPattern: '^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$',
        jurisdictionCode: 'IN',
        soundAlerts: true,
        activeCameraSource: '0',
        enforceHelmetRule: true,
        enforceTripleRidingRule: true,
        updatedBy: 'system'
      });
    }

    res.json({
      success: true,
      settings
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Update system configuration (Super Admin only)
 */
async function updateSettings(req, res, next) {
  try {
    const {
      ocrConfidenceThreshold,
      detectionConfidenceThreshold,
      autoFlagUnreadable,
      plateRegexPattern,
      soundAlerts,
      activeCameraSource,
      enforceHelmetRule,
      enforceTripleRidingRule
    } = req.body;

    let current = await SystemConfigModel.findOne({ key: 'global_settings' });
    const before = current ? { ...current } : null;

    const updates = {
      updatedBy: req.user.username
    };

    if (typeof ocrConfidenceThreshold === 'number') updates.ocrConfidenceThreshold = ocrConfidenceThreshold;
    if (typeof detectionConfidenceThreshold === 'number') updates.detectionConfidenceThreshold = detectionConfidenceThreshold;
    if (typeof autoFlagUnreadable === 'boolean') updates.autoFlagUnreadable = autoFlagUnreadable;
    if (plateRegexPattern) updates.plateRegexPattern = plateRegexPattern;
    if (typeof soundAlerts === 'boolean') updates.soundAlerts = soundAlerts;
    if (activeCameraSource !== undefined) updates.activeCameraSource = String(activeCameraSource);
    if (typeof enforceHelmetRule === 'boolean') updates.enforceHelmetRule = enforceHelmetRule;
    if (typeof enforceTripleRidingRule === 'boolean') updates.enforceTripleRidingRule = enforceTripleRidingRule;

    let updated;
    if (current) {
      updated = await SystemConfigModel.findByIdAndUpdate(current._id, updates, { new: true });
    } else {
      updated = await SystemConfigModel.create({ key: 'global_settings', ...updates });
    }

    await recordAuditLog({
      action: 'SETTINGS_UPDATED',
      actor: req.user,
      targetType: 'settings',
      targetId: 'global_settings',
      details: { before, after: updates },
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: 'System parameters and confidence thresholds updated.',
      settings: updated
    });
  } catch (err) {
    next(err);
  }
}

export {
  getSettings,
  updateSettings
};

export default {
  getSettings,
  updateSettings
};
