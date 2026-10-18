import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import config from '../config/config.js';
import { UserModel } from '../models/index.js';
import { recordAuditLog } from '../middleware/auditMiddleware.js';

/**
 * Log in with username/email and password
 */
export async function login(req, res, next) {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        error: 'Please provide both username/email and password.'
      });
    }

    const trimmed = identifier.trim();
    const user = await UserModel.findOne({
      $or: [
        { username: trimmed },
        { email: trimmed.toLowerCase() }
      ]
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials. User not found.'
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        error: 'Account is deactivated. Please contact the system administrator.'
      });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials. Password incorrect.'
      });
    }

    // Update last login
    await UserModel.findByIdAndUpdate(user._id, {
      lastLogin: new Date().toISOString()
    });

    // Generate JWT
    const token = jwt.sign(
      {
        id: user._id.toString(),
        username: user.username,
        role: user.role
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );

    await recordAuditLog({
      action: 'USER_LOGIN',
      actor: { id: user._id.toString(), username: user.username, role: user.role },
      targetType: 'user',
      targetId: user._id.toString(),
      details: { role: user.role },
      ipAddress: req.ip
    });

    res.json({
      success: true,
      token,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        name: user.name,
        role: user.role,
        badgeId: user.badgeId
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Get current logged in user details
 */
export async function getMe(req, res, next) {
  try {
    const user = await UserModel.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User profile not found.' });
    }

    res.json({
      success: true,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        name: user.name,
        role: user.role,
        badgeId: user.badgeId,
        lastLogin: user.lastLogin
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Register a new administrative user (Super Admin only)
 */
export async function register(req, res, next) {
  try {
    const { username, email, password, name, role = 'reviewing_admin', badgeId } = req.body;

    if (!username || !email || !password || !name) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: username, email, password, name.'
      });
    }

    const existing = await UserModel.findOne({
      $or: [
        { username: username.trim() },
        { email: email.trim().toLowerCase() }
      ]
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        error: 'A user with that username or email address already exists.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const newUser = await UserModel.create({
      username: username.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
      name: name.trim(),
      role,
      badgeId: badgeId || `ENF-${Math.floor(100 + Math.random() * 900)}`,
      isActive: true
    });

    await recordAuditLog({
      action: 'USER_CREATED',
      actor: req.user,
      targetType: 'user',
      targetId: newUser._id.toString(),
      details: { username: newUser.username, role: newUser.role },
      ipAddress: req.ip
    });

    res.status(201).json({
      success: true,
      message: `User '${newUser.username}' created successfully.`,
      user: {
        id: newUser._id.toString(),
        username: newUser.username,
        email: newUser.email,
        name: newUser.name,
        role: newUser.role,
        badgeId: newUser.badgeId
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * List all users (Super Admin only)
 */
export async function getUsers(req, res, next) {
  try {
    const users = await UserModel.find({});
    res.json({
      success: true,
      users: users.map(u => ({
        id: u._id.toString(),
        username: u.username,
        email: u.email,
        name: u.name,
        role: u.role,
        badgeId: u.badgeId,
        isActive: u.isActive,
        lastLogin: u.lastLogin,
        createdAt: u.createdAt
      }))
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Update user role or active status (Super Admin only)
 */
export async function updateUserRole(req, res, next) {
  try {
    const { id } = req.params;
    const { role, isActive } = req.body;

    const user = await UserModel.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    const before = { role: user.role, isActive: user.isActive };
    const updates = {};
    if (role && ['super_admin', 'reviewing_admin', 'auditor'].includes(role)) {
      updates.role = role;
    }
    if (typeof isActive === 'boolean') {
      updates.isActive = isActive;
    }

    const updated = await UserModel.findByIdAndUpdate(id, updates, { new: true });

    await recordAuditLog({
      action: 'USER_ROLE_UPDATED',
      actor: req.user,
      targetType: 'user',
      targetId: id,
      details: { before, after: updates }
    });

    res.json({
      success: true,
      user: {
        id: updated._id.toString(),
        username: updated.username,
        role: updated.role,
        isActive: updated.isActive
      }
    });
  } catch (err) {
    next(err);
  }
}

export default {
  login,
  getMe,
  register,
  getUsers,
  updateUserRole
};
