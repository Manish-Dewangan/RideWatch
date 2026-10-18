import jwt from 'jsonwebtoken';
import config from '../config/config.js';
import { UserModel } from '../models/index.js';

/**
 * Middleware to authenticate requests using JWT Bearer tokens
 */
export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Missing or malformed Bearer token.'
      });
    }

    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, config.jwtSecret);
    } catch (jwtErr) {
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired token. Please log in again.'
      });
    }

    // Lookup user in MongoDB repository
    const user = await UserModel.findById(decoded.id || decoded.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'User account associated with this session no longer exists.'
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        error: 'Your account has been deactivated. Contact an administrator.'
      });
    }

    req.user = {
      id: user._id.toString(),
      username: user.username,
      name: user.name,
      role: user.role,
      badgeId: user.badgeId
    };

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Middleware generator for Role-Based Access Control (RBAC)
 * @param  {...string} allowedRoles Roles permitted to access the route
 */
export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Unauthorized request.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Access denied. Role '${req.user.role}' is not authorized for this resource. Required: [${allowedRoles.join(', ')}]`
      });
    }

    next();
  };
}

export default {
  authenticate,
  authorize
};
