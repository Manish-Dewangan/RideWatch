import mongoose from 'mongoose';

const PlateCorrectionSchema = new mongoose.Schema({
  originalPlate: { type: String, required: true },
  correctedPlate: { type: String, required: true },
  originalViolationType: { type: String },
  correctedViolationType: { type: String },
  reason: { type: String, required: true },
  correctedBy: { type: String, required: true },
  timestamp: { type: Date, default: Date.now }
}, { _id: false });

const ReviewInfoSchema = new mongoose.Schema({
  reviewedBy: { type: String },
  reviewedAt: { type: Date },
  action: { 
    type: String, 
    enum: ['approved', 'rejected', 'voided', 'flagged_manual', 'corrected', null],
    default: null 
  },
  reason: { type: String, default: '' }
}, { _id: false });

const EvidenceSchema = new mongoose.Schema({
  headProofUrl: { type: String, default: '' },
  headProofPublicId: { type: String, default: '' },
  plateCropUrl: { type: String, default: '' },
  plateCropPublicId: { type: String, default: '' },
  fullSnapshotUrl: { type: String, default: '' },
  videoClipUrl: { type: String, default: '' },
  storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' }
}, { _id: false });

const ChallanSchema = new mongoose.Schema({
  challanId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  source: {
    type: String,
    default: 'Live CCTV Camera 01'
  },
  location: {
    type: String,
    default: 'Civil Lines Intersection - North Sector'
  },
  violationType: {
    type: String,
    enum: ['NO_HELMET', 'TRIPLE_RIDING', 'MULTIPLE_VIOLATIONS'],
    required: true,
    index: true
  },
  violationName: {
    type: String,
    required: true
  },
  sectionCode: {
    type: String,
    default: 'Sec 129 / 194D MV Act'
  },
  fineAmount: {
    type: Number,
    required: true,
    default: 1000
  },
  status: {
    type: String,
    enum: [
      'DETECTION_CREATED',
      'PENDING_REVIEW',
      'MANUAL_VERIFICATION_REQUIRED',
      'APPROVED',
      'REJECTED',
      'VOIDED'
    ],
    default: 'PENDING_REVIEW',
    index: true
  },
  detectedPlate: {
    type: String,
    required: true,
    default: 'UNREADABLE / MANUAL REVIEW'
  },
  verifiedPlate: {
    type: String,
    required: true,
    index: true
  },
  detectionConfidence: {
    type: Number,
    required: true,
    min: 0,
    max: 1
  },
  ocrConfidence: {
    type: Number,
    required: true,
    min: 0,
    max: 1
  },
  requiresManualVerification: {
    type: Boolean,
    default: false,
    index: true
  },
  evidence: {
    type: EvidenceSchema,
    default: () => ({})
  },
  correctionHistory: [PlateCorrectionSchema],
  reviewInfo: {
    type: ReviewInfoSchema,
    default: () => ({})
  },
  eventTimestamp: {
    type: Date,
    default: Date.now,
    index: true
  }
}, {
  timestamps: true
});

ChallanSchema.index({ status: 1, eventTimestamp: -1 });
ChallanSchema.index({ verifiedPlate: 1, eventTimestamp: -1 });

const Challan = mongoose.model('Challan', ChallanSchema);
export default Challan;
