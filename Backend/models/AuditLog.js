import mongoose from 'mongoose';

const AuditLogSchema = new mongoose.Schema({
  action: {
    type: String,
    required: true,
    enum: [
      'USER_LOGIN',
      'USER_CREATED',
      'USER_ROLE_UPDATED',
      'CHALLAN_CREATED',
      'CHALLAN_APPROVED',
      'CHALLAN_REJECTED',
      'CHALLAN_VOIDED',
      'CHALLAN_FLAGGED_MANUAL',
      'PLATE_CORRECTED',
      'VIOLATION_TYPE_CORRECTED',
      'SETTINGS_UPDATED',
      'SYSTEM_SETTINGS_INITIALIZED',
      'REPORT_EXPORTED',
      'EVIDENCE_UPLOADED'
    ],
    index: true
  },
  actor: {
    id: { type: String, required: true },
    username: { type: String, required: true },
    name: { type: String },
    role: { type: String, required: true }
  },
  targetType: {
    type: String,
    enum: ['challan', 'user', 'settings', 'evidence', 'system'],
    required: true
  },
  targetId: {
    type: String,
    required: true,
    index: true
  },
  reason: {
    type: String,
    default: ''
  },
  details: {
    before: { type: mongoose.Schema.Types.Mixed },
    after: { type: mongoose.Schema.Types.Mixed },
    meta: { type: mongoose.Schema.Types.Mixed }
  },
  ipAddress: {
    type: String,
    default: '127.0.0.1'
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true
  }
}, {
  timestamps: false // Immutable audit trail
});

AuditLogSchema.index({ timestamp: -1 });

const AuditLog = mongoose.model('AuditLog', AuditLogSchema);
export default AuditLog;
