import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { UserModel, ChallanModel, SystemConfigModel, AuditLogModel } from '../models/index.js';
import { connectDB } from '../config/db.js';

export async function seedDatabase() {
  console.log('[SEED] Populating system with initial users, rules, and realistic violations...');

  // 1. Create Default Administrative Users (Configurable via ENV with safe dev fallbacks)
  const adminPass = process.env.ADMIN_SEED_PASSWORD || 'Admin@123';
  const reviewerPass = process.env.REVIEWER_SEED_PASSWORD || 'Review@123';
  const auditorPass = process.env.AUDITOR_SEED_PASSWORD || 'Audit@123';

  if (process.env.NODE_ENV === 'production' && (!process.env.ADMIN_SEED_PASSWORD || adminPass === 'Admin@123')) {
    console.warn('[SECURITY WARNING] Default development password in use for admin account in production mode. Set ADMIN_SEED_PASSWORD in .env!');
  }

  const salt = await bcrypt.genSalt(10);
  const defaultPasswordHash = await bcrypt.hash(adminPass, salt);
  const reviewerPasswordHash = await bcrypt.hash(reviewerPass, salt);
  const auditorPasswordHash = await bcrypt.hash(auditorPass, salt);

  const usersToSeed = [
    {
      username: 'admin',
      email: 'admin@ridewatch.gov.in',
      passwordHash: defaultPasswordHash,
      name: 'Superintendent K. Sharma',
      role: 'super_admin',
      badgeId: 'ENF-SP-001',
      isActive: true
    },
    {
      username: 'reviewer',
      email: 'reviewer@ridewatch.gov.in',
      passwordHash: reviewerPasswordHash,
      name: 'Inspector Rajesh Verma',
      role: 'reviewing_admin',
      badgeId: 'ENF-INS-104',
      isActive: true
    },
    {
      username: 'auditor',
      email: 'auditor@ridewatch.gov.in',
      passwordHash: auditorPasswordHash,
      name: 'Auditor Priya Nair',
      role: 'auditor',
      badgeId: 'AUD-GOV-502',
      isActive: true
    }
  ];

  for (const u of usersToSeed) {
    const exists = await UserModel.findOne({ username: u.username });
    if (!exists) {
      await UserModel.create(u);
      console.log(`[SEED] Created User: ${u.username} (${u.role})`);
    }
  }

  // 2. Create System Configuration
  const existingConfig = await SystemConfigModel.findOne({ key: 'global_settings' });
  if (!existingConfig) {
    await SystemConfigModel.create({
      key: 'global_settings',
      ocrConfidenceThreshold: 0.40,
      detectionConfidenceThreshold: 0.40,
      autoFlagUnreadable: true,
      plateRegexPattern: '^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$',
      jurisdictionCode: 'IN',
      soundAlerts: true,
      activeCameraSource: '0',
      enforceHelmetRule: true,
      enforceTripleRidingRule: true,
      updatedBy: 'system'
    });
    console.log('[SEED] Initialized System Configuration.');
  }

  // 3. Seed Realistic Challans (Derived from existing runs / CSV logs)
  const existingChallansCount = await ChallanModel.countDocuments();
  if (existingChallansCount === 0) {
    const seedChallans = [
      {
        challanId: 'CH-2026-00101',
        source: 'Live CCTV Camera 01 (Ring Road)',
        location: 'Civil Lines Crossing, North Sector',
        violationType: 'NO_HELMET',
        violationName: 'No Helmet Offense',
        sectionCode: 'Sec 129 / 194D MV Act',
        fineAmount: 1000,
        status: 'APPROVED',
        detectedPlate: 'MP04ZD7116',
        verifiedPlate: 'MP04ZD7116',
        detectionConfidence: 0.88,
        ocrConfidence: 0.87,
        requiresManualVerification: false,
        evidence: {
          headProofUrl: '/evidence/snapshots/head_proof_20261016_213556_t6_d00df5.jpg',
          plateCropUrl: '/evidence/plate_crops/plate_20261016_213556_t6_d00df5.jpg',
          fullSnapshotUrl: '/evidence/snapshots/head_proof_20261016_213556_t6_d00df5.jpg',
          storageProvider: 'local'
        },
        correctionHistory: [],
        reviewInfo: {
          reviewedBy: 'reviewer',
          reviewedAt: new Date(Date.now() - 3600000 * 2).toISOString(),
          action: 'approved',
          reason: 'High-confidence plate match verified against zoomed evidence crop.'
        },
        eventTimestamp: new Date(Date.now() - 3600000 * 5).toISOString()
      },
      {
        challanId: 'CH-2026-00102',
        source: 'Live CCTV Camera 02 (Highway Post)',
        location: 'Bhopal Bypass Highway, KM 14',
        violationType: 'TRIPLE_RIDING',
        violationName: 'Triple Riding Offense',
        sectionCode: 'Sec 128 / 194C MV Act',
        fineAmount: 2000,
        status: 'APPROVED',
        detectedPlate: 'MP04UY8885',
        verifiedPlate: 'MP04UY8885',
        detectionConfidence: 0.82,
        ocrConfidence: 0.74,
        requiresManualVerification: false,
        evidence: {
          headProofUrl: '/evidence/snapshots/head_proof_20261016_213640_t8_06e3d7.jpg',
          plateCropUrl: '/evidence/plate_crops/plate_20261016_213640_t8_06e3d7.jpg',
          fullSnapshotUrl: '/evidence/snapshots/head_proof_20261016_213640_t8_06e3d7.jpg',
          storageProvider: 'local'
        },
        correctionHistory: [],
        reviewInfo: {
          reviewedBy: 'admin',
          reviewedAt: new Date(Date.now() - 3600000 * 3).toISOString(),
          action: 'approved',
          reason: 'Three riders clearly confirmed on single motorcycle with distinct license plate.'
        },
        eventTimestamp: new Date(Date.now() - 3600000 * 6).toISOString()
      },
      {
        challanId: 'CH-2026-00103',
        source: 'Video Analysis (14571162_3840_2160.mp4)',
        location: 'MG Road Junction - Camera 04',
        violationType: 'NO_HELMET',
        violationName: 'No Helmet Offense',
        sectionCode: 'Sec 129 / 194D MV Act',
        fineAmount: 1000,
        status: 'PENDING_REVIEW',
        detectedPlate: 'MP04ZE9619',
        verifiedPlate: 'MP04ZE9619',
        detectionConfidence: 0.88,
        ocrConfidence: 0.84,
        requiresManualVerification: false,
        evidence: {
          headProofUrl: '/evidence/snapshots/head_proof_20261016_223653_t5_82a013.jpg',
          plateCropUrl: '/evidence/plate_crops/plate_20261016_223653_t5_82a013.jpg',
          fullSnapshotUrl: '/evidence/snapshots/head_proof_20261016_223653_t5_82a013.jpg',
          storageProvider: 'local'
        },
        correctionHistory: [],
        reviewInfo: { reviewedBy: null, action: null },
        eventTimestamp: new Date(Date.now() - 1800000).toISOString()
      },
      {
        challanId: 'CH-2026-00104',
        source: 'Live CCTV Camera 01 (Ring Road)',
        location: 'Civil Lines Crossing, North Sector',
        violationType: 'NO_HELMET',
        violationName: 'No Helmet Offense',
        sectionCode: 'Sec 129 / 194D MV Act',
        fineAmount: 1000,
        status: 'MANUAL_VERIFICATION_REQUIRED',
        detectedPlate: 'UNREADABLE / MANUAL REVIEW',
        verifiedPlate: 'UNREADABLE / MANUAL REVIEW',
        detectionConfidence: 0.85,
        ocrConfidence: 0.27,
        requiresManualVerification: true,
        evidence: {
          headProofUrl: '/evidence/snapshots/head_proof_20261016_213556_t5_ebb26b.jpg',
          plateCropUrl: '/evidence/plate_crops/plate_20261016_213556_t5_ebb26b.jpg',
          fullSnapshotUrl: '/evidence/snapshots/head_proof_20261016_213556_t5_ebb26b.jpg',
          storageProvider: 'local'
        },
        correctionHistory: [],
        reviewInfo: { reviewedBy: null, action: null },
        eventTimestamp: new Date(Date.now() - 3600000).toISOString()
      },
      {
        challanId: 'CH-2026-00105',
        source: 'Live CCTV Camera 03 (Market Area)',
        location: 'Main Commercial Market Entrance',
        violationType: 'NO_HELMET',
        violationName: 'No Helmet Offense',
        sectionCode: 'Sec 129 / 194D MV Act',
        fineAmount: 1000,
        status: 'MANUAL_VERIFICATION_REQUIRED',
        detectedPlate: 'UP01ZB74',
        verifiedPlate: 'UP01ZB74',
        detectionConfidence: 0.78,
        ocrConfidence: 0.35,
        requiresManualVerification: true,
        evidence: {
          headProofUrl: '/evidence/snapshots/head_proof_20261016_213546_t2_5427d4.jpg',
          plateCropUrl: '/evidence/plate_crops/plate_20261016_213546_t2_5427d4.jpg',
          fullSnapshotUrl: '/evidence/snapshots/head_proof_20261016_213546_t2_5427d4.jpg',
          storageProvider: 'local'
        },
        correctionHistory: [],
        reviewInfo: { reviewedBy: null, action: null },
        eventTimestamp: new Date(Date.now() - 7200000).toISOString()
      },
      {
        challanId: 'CH-2026-00106',
        source: 'Live CCTV Camera 01 (Ring Road)',
        location: 'Civil Lines Crossing, North Sector',
        violationType: 'NO_HELMET',
        violationName: 'No Helmet Offense',
        sectionCode: 'Sec 129 / 194D MV Act',
        fineAmount: 1000,
        status: 'REJECTED',
        detectedPlate: 'MP04ZD2116',
        verifiedPlate: 'MP04ZD2116',
        detectionConfidence: 0.70,
        ocrConfidence: 0.69,
        requiresManualVerification: false,
        evidence: {
          headProofUrl: '/evidence/snapshots/head_proof_20261016_221632_t2_30b8d9.jpg',
          plateCropUrl: '/evidence/plate_crops/plate_20261016_221632_t2_30b8d9.jpg',
          fullSnapshotUrl: '/evidence/snapshots/head_proof_20261016_221632_t2_30b8d9.jpg',
          storageProvider: 'local'
        },
        correctionHistory: [],
        reviewInfo: {
          reviewedBy: 'reviewer',
          reviewedAt: new Date(Date.now() - 3600000 * 8).toISOString(),
          action: 'rejected',
          reason: 'Upon close inspection of zoomed proof, rider was wearing a certified turban compliant with local exemption.'
        },
        eventTimestamp: new Date(Date.now() - 3600000 * 10).toISOString()
      },
      {
        challanId: 'CH-2026-00107',
        source: 'Video Analysis (14571068_3840_2160.mp4)',
        location: 'Overpass Lane 2',
        violationType: 'TRIPLE_RIDING',
        violationName: 'Triple Riding Offense',
        sectionCode: 'Sec 128 / 194C MV Act',
        fineAmount: 2000,
        status: 'VOIDED',
        detectedPlate: 'MP04ZD7116',
        verifiedPlate: 'MP04ZD7116',
        detectionConfidence: 0.75,
        ocrConfidence: 0.81,
        requiresManualVerification: false,
        evidence: {
          headProofUrl: '/evidence/snapshots/head_proof_20261016_224007_t2_405a32.jpg',
          plateCropUrl: '/evidence/plate_crops/plate_20261016_224007_t2_405a32.jpg',
          fullSnapshotUrl: '/evidence/snapshots/head_proof_20261016_224007_t2_405a32.jpg',
          storageProvider: 'local'
        },
        correctionHistory: [],
        reviewInfo: {
          reviewedBy: 'admin',
          reviewedAt: new Date(Date.now() - 3600000 * 12).toISOString(),
          action: 'voided',
          reason: 'Duplicate penalty issued for same vehicle within 30-second trajectory.'
        },
        eventTimestamp: new Date(Date.now() - 3600000 * 14).toISOString()
      }
    ];

    for (const c of seedChallans) {
      await ChallanModel.create(c);
      console.log(`[SEED] Created Challan: ${c.challanId} | ${c.violationType} | ${c.verifiedPlate} (${c.status})`);
    }
  }

  // 4. Initial Audit Log
  const auditCount = await AuditLogModel.countDocuments();
  if (auditCount === 0) {
    await AuditLogModel.create({
      action: 'SYSTEM_SETTINGS_INITIALIZED',
      actor: { id: 'sys_init', username: 'system', name: 'RideWatch System Initializer', role: 'system' },
      targetType: 'system',
      targetId: 'bootstrap',
      reason: 'Full-stack platform initialized with default security roles and schemas.',
      ipAddress: '127.0.0.1',
      timestamp: new Date().toISOString()
    });
  }

  console.log('[SEED] System seeding complete.');
}

// Self-execute check
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  connectDB().then(() => {
    seedDatabase().then(() => {
      console.log('[SEED] Finished.');
      process.exit(0);
    });
  }).catch(err => {
    console.error('[SEED ERROR]', err);
    process.exit(1);
  });
}

export default { seedDatabase };
