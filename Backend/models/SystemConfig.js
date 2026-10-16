import mongoose from 'mongoose';

const SystemConfigSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    default: 'global_settings'
  },
  ocrConfidenceThreshold: {
    type: Number,
    required: true,
    default: 0.40,
    min: 0,
    max: 1
  },
  detectionConfidenceThreshold: {
    type: Number,
    required: true,
    default: 0.40,
    min: 0,
    max: 1
  },
  autoFlagUnreadable: {
    type: Boolean,
    default: true
  },
  plateRegexPattern: {
    type: String,
    default: '^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$'
  },
  jurisdictionCode: {
    type: String,
    default: 'IN'
  },
  soundAlerts: {
    type: Boolean,
    default: true
  },
  activeCameraSource: {
    type: String,
    default: '0'
  },
  enforceHelmetRule: {
    type: Boolean,
    default: true
  },
  enforceTripleRidingRule: {
    type: Boolean,
    default: true
  },
  updatedBy: {
    type: String,
    default: 'system'
  }
}, {
  timestamps: true
});

const SystemConfig = mongoose.model('SystemConfig', SystemConfigSchema);
export default SystemConfig;
