/**
 * Strict state machine for Challan Lifecycles in RideWatch.
 * Enforces valid transition paths, role authorization, and mandatory reason logging.
 */

export const VALID_TRANSITIONS = {
  'DETECTION_CREATED': ['PENDING_REVIEW', 'MANUAL_VERIFICATION_REQUIRED', 'REJECTED'],
  'PENDING_REVIEW': ['MANUAL_VERIFICATION_REQUIRED', 'APPROVED', 'REJECTED'],
  'MANUAL_VERIFICATION_REQUIRED': ['PENDING_REVIEW', 'APPROVED', 'REJECTED'],
  'APPROVED': ['VOIDED'], // Only authorized super_admin can void an approved challan
  'REJECTED': [],          // Terminal state
  'VOIDED': []             // Terminal state
};

export const ACTIONS_REQUIRING_REASON = ['REJECTED', 'VOIDED', 'CORRECTED'];

/**
 * Validates whether a state transition is legal.
 * @param {string} currentStatus Current status of the challan
 * @param {string} newStatus Target status to transition to
 * @param {object} actor User attempting the transition
 * @param {string} reason Optional reason supplied
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateTransition(currentStatus, newStatus, actor, reason = '') {
  if (currentStatus === newStatus) {
    return { valid: false, error: `Challan is already in status '${currentStatus}'` };
  }

  const allowedNext = VALID_TRANSITIONS[currentStatus];
  if (!allowedNext || !allowedNext.includes(newStatus)) {
    return {
      valid: false,
      error: `Illegal state transition from '${currentStatus}' to '${newStatus}'. Allowed: [${(allowedNext || []).join(', ')}]`
    };
  }

  // Permission checks
  if (newStatus === 'APPROVED' && actor.role === 'auditor') {
    return { valid: false, error: 'Read-only Auditors are not permitted to approve challans.' };
  }

  if (newStatus === 'REJECTED' && actor.role === 'auditor') {
    return { valid: false, error: 'Read-only Auditors are not permitted to reject challans.' };
  }

  if (newStatus === 'VOIDED' && actor.role !== 'super_admin') {
    return { valid: false, error: 'Only Super Administrators can void an approved challan record.' };
  }

  // Mandatory reason enforcement
  if (ACTIONS_REQUIRING_REASON.includes(newStatus)) {
    if (!reason || reason.trim().length < 5) {
      return {
        valid: false,
        error: `A substantive reason (minimum 5 characters) is mandatory when setting status to '${newStatus}'.`
      };
    }
  }

  return { valid: true };
}

/**
 * Formats a clean registration number based on Indian RTO conventions.
 * E.g., removes spaces, hyphens, and converts to uppercase.
 */
export function cleanRegistrationNumber(rawNumber) {
  if (!rawNumber) return '';
  return rawNumber.replace(/[\s\-_.]/g, '').toUpperCase();
}

/**
 * Validates an Indian Vehicle Registration Number against standard RTO patterns:
 * Standard: SS DD AA DDDD (e.g., MP04ZD7116, MH12DE1433, DL01A1234, BH22AA1234)
 */
export function isValidIndianPlate(plateNumber) {
  if (!plateNumber) return false;
  const cleaned = cleanRegistrationNumber(plateNumber);
  const regex = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;
  return regex.test(cleaned);
}

export default {
  VALID_TRANSITIONS,
  ACTIONS_REQUIRING_REASON,
  validateTransition,
  cleanRegistrationNumber,
  isValidIndianPlate
};
