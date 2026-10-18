import { AuditLogModel } from '../models/index.js';

/**
 * Utility to write an immutable audit log entry.
 * @param {object} params
 * @param {string} params.action Action code (e.g., 'CHALLAN_APPROVED')
 * @param {object} params.actor User object from req.user
 * @param {string} params.targetType 'challan' | 'user' | 'settings' | 'evidence'
 * @param {string} params.targetId Identifier of target resource
 * @param {string} [params.reason] Reason for action
 * @param {object} [params.before] State snapshot before
 * @param {object} [params.after] State snapshot after
 * @param {object} [params.meta] Additional contextual metadata
 * @param {string} [params.ipAddress] Client IP
 */
export async function recordAuditLog({
  action,
  actor,
  targetType,
  targetId,
  reason = '',
  before = null,
  after = null,
  meta = null,
  ipAddress = '127.0.0.1'
}) {
  try {
    const entry = {
      action,
      actor: {
        id: actor?.id || 'system',
        username: actor?.username || 'system',
        name: actor?.name || 'System Worker',
        role: actor?.role || 'system'
      },
      targetType,
      targetId: String(targetId),
      reason,
      details: {
        before,
        after,
        meta
      },
      ipAddress,
      timestamp: new Date().toISOString()
    };

    await AuditLogModel.create(entry);
    console.log(`[AUDIT] Action: ${action} | Actor: ${entry.actor.username} | Target: ${targetType}:${targetId}`);
    return entry;
  } catch (err) {
    console.error(`[AUDIT ERROR] Failed to record audit log: ${err.message}`);
  }
}

export default {
  recordAuditLog
};
