import { ChallanModel } from '../models/index.js';

/**
 * Real aggregated statistics for dashboard cards & charts
 */
async function getDashboardSummary(req, res, next) {
  try {
    const allChallans = await ChallanModel.find({});

    const totalDetected = allChallans.length;
    const pendingReviews = allChallans.filter(c => c.status === 'PENDING_REVIEW').length;
    const manualQueueCount = allChallans.filter(c => c.status === 'MANUAL_VERIFICATION_REQUIRED' || c.requiresManualVerification).length;
    const approvedCount = allChallans.filter(c => c.status === 'APPROVED').length;
    const rejectedCount = allChallans.filter(c => c.status === 'REJECTED').length;
    const voidedCount = allChallans.filter(c => c.status === 'VOIDED').length;

    // Violations by Type
    const helmetCount = allChallans.filter(c => c.violationType === 'NO_HELMET').length;
    const tripleCount = allChallans.filter(c => c.violationType === 'TRIPLE_RIDING').length;
    const multipleCount = allChallans.filter(c => c.violationType === 'MULTIPLE_VIOLATIONS').length;

    // Financial totals
    const totalFinesImposed = allChallans
      .filter(c => c.status === 'APPROVED')
      .reduce((sum, c) => sum + (c.fineAmount || 0), 0);

    const pendingFines = allChallans
      .filter(c => c.status === 'PENDING_REVIEW' || c.status === 'MANUAL_VERIFICATION_REQUIRED')
      .reduce((sum, c) => sum + (c.fineAmount || 0), 0);

    // Review outcomes distribution
    const reviewOutcomes = [
      { name: 'Approved', count: approvedCount, color: '#10B981' },
      { name: 'Pending Review', count: pendingReviews, color: '#F59E0B' },
      { name: 'Manual Queue', count: manualQueueCount, color: '#6366F1' },
      { name: 'Rejected', count: rejectedCount, color: '#EF4444' },
      { name: 'Voided', count: voidedCount, color: '#64748B' }
    ];

    // Violations category distribution
    const violationCategories = [
      { type: 'NO_HELMET', label: 'No Helmet', count: helmetCount, fine: 1000 },
      { type: 'TRIPLE_RIDING', label: 'Triple Riding', count: tripleCount, fine: 2000 }
    ];
    if (multipleCount > 0) {
      violationCategories.push({ type: 'MULTIPLE_VIOLATIONS', label: 'Multiple Offenses', count: multipleCount, fine: 3000 });
    }

    // Daily trends over last 7 days
    const now = new Date();
    const trendMap = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      trendMap[key] = { date: key, detected: 0, approved: 0, manual: 0 };
    }

    allChallans.forEach(c => {
      const rawDate = c.eventTimestamp || c.createdAt;
      const dateStr = rawDate instanceof Date ? rawDate.toISOString().slice(0, 10) : (rawDate ? String(rawDate).slice(0, 10) : '');
      if (trendMap[dateStr]) {
        trendMap[dateStr].detected++;
        if (c.status === 'APPROVED') trendMap[dateStr].approved++;
        if (c.status === 'MANUAL_VERIFICATION_REQUIRED' || c.requiresManualVerification) trendMap[dateStr].manual++;
      }
    });

    const dailyTrends = Object.values(trendMap);

    // Recent 10 activity records
    const recentActivity = allChallans.slice(0, 8).map(c => ({
      id: c._id,
      challanId: c.challanId,
      plate: c.verifiedPlate,
      violation: c.violationName,
      status: c.status,
      timestamp: c.eventTimestamp || c.createdAt,
      fine: c.fineAmount,
      ocrConf: c.ocrConfidence
    }));

    res.json({
      success: true,
      summary: {
        totalDetected,
        pendingReviews,
        manualQueueCount,
        approvedCount,
        rejectedCount,
        voidedCount,
        totalFinesImposed,
        pendingFines
      },
      reviewOutcomes,
      violationCategories,
      dailyTrends,
      recentActivity
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Deep trends and OCR performance analytics
 */
async function getReportsData(req, res, next) {
  try {
    const allChallans = await ChallanModel.find({});

    // OCR Confidence Brackets: High (>= 0.70), Medium (0.40 - 0.69), Low (< 0.40)
    let highConf = 0;
    let medConf = 0;
    let lowConf = 0;
    let manualCorrectionsCount = 0;

    allChallans.forEach(c => {
      const conf = c.ocrConfidence || 0;
      if (conf >= 0.70) highConf++;
      else if (conf >= 0.40) medConf++;
      else lowConf++;

      if (c.correctionHistory && c.correctionHistory.length > 0) {
        manualCorrectionsCount++;
      }
    });

    res.json({
      success: true,
      ocrPerformance: {
        totalEvaluated: allChallans.length,
        highConfidence: highConf,
        mediumConfidence: medConf,
        lowConfidence: lowConf,
        manualCorrectionsCount,
        correctionRate: allChallans.length > 0 ? ((manualCorrectionsCount / allChallans.length) * 100).toFixed(1) + '%' : '0%'
      }
    });
  } catch (err) {
    next(err);
  }
}

export {
  getDashboardSummary,
  getReportsData
};

export default {
  getDashboardSummary,
  getReportsData
};
