import mongoose from 'mongoose';

const EvidenceAssetSchema = new mongoose.Schema({
  assetId: {
    type: String,
    required: true,
    unique: true
  },
  caseId: {
    type: String,
    required: true,
    index: true
  },
  evidenceType: {
    type: String,
    enum: ['head_proof', 'plate_crop', 'snapshot', 'video_clip', 'annotated_video'],
    required: true
  },
  originalFilename: {
    type: String,
    required: true
  },
  mimeType: {
    type: String,
    default: 'image/jpeg'
  },
  fileSizeBytes: {
    type: Number,
    default: 0
  },
  storageProvider: {
    type: String,
    enum: ['cloudinary', 'local'],
    default: 'local'
  },
  cloudinaryPublicId: {
    type: String,
    default: ''
  },
  secureUrl: {
    type: String,
    required: true
  },
  localFilePath: {
    type: String,
    default: ''
  },
  uploadedBy: {
    type: String,
    default: 'ml_service'
  }
}, {
  timestamps: true
});

const EvidenceAsset = mongoose.model('EvidenceAsset', EvidenceAssetSchema);
export default EvidenceAsset;
