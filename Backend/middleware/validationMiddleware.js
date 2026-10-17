import { isValidIndianPlate, cleanRegistrationNumber } from '../services/challanStateMachine.js';

/**
 * Validates registration number update request
 */
export function validatePlateCorrection(req, res, next) {
  const { correctedPlate, reason } = req.body;

  if (!correctedPlate) {
    return res.status(400).json({
      success: false,
      error: 'Field "correctedPlate" is required.'
    });
  }

  const cleaned = cleanRegistrationNumber(correctedPlate);
  if (cleaned.length < 4 || cleaned.length > 12) {
    return res.status(400).json({
      success: false,
      error: `Invalid registration number length: '${correctedPlate}'. Must be between 4 and 12 characters.`
    });
  }

  if (!reason || typeof reason !== 'string' || reason.trim().length < 4) {
    return res.status(400).json({
      success: false,
      error: 'A valid explanation/reason (minimum 4 characters) is required when correcting a vehicle plate number.'
    });
  }

  req.body.cleanedPlate = cleaned;
  next();
}

/**
 * Validates rejection request body
 */
export function validateRejection(req, res, next) {
  const { reason } = req.body;
  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    return res.status(400).json({
      success: false,
      error: 'A substantive rejection reason (minimum 5 characters) is mandatory to reject or void a challan.'
    });
  }
  next();
}

export default {
  validatePlateCorrection,
  validateRejection
};
