import { AuditLogModel } from '../models/index.js';

/**
 * Get paginated list of audit logs with action and target filtering
 */
export async function getAuditLogs(req, res, next) {
  try {
    const { action, targetType, search, page = 1, limit = 20 } = req.query;

    const filter = {};
    if (action) filter.action = action;
    if (targetType) filter.targetType = targetType;

    let items = await AuditLogModel.find(filter).sort({ timestamp: -1 });

    if (search && search.trim()) {
      const q = search.trim().toUpperCase();
      items = items.filter(a =>
        (a.action && a.action.includes(q)) ||
        (a.targetId && a.targetId.toUpperCase().includes(q)) ||
        (a.actor && a.actor.username && a.actor.username.toUpperCase().includes(q)) ||
        (a.reason && a.reason.toUpperCase().includes(q))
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
      logs: paginated
    });
  } catch (err) {
    next(err);
  }
}

export default {
  getAuditLogs
};
