import User from './User.js';
import Challan from './Challan.js';
import EvidenceAsset from './Evidence.js';
import AuditLog from './AuditLog.js';
import SystemConfig from './SystemConfig.js';

export const UserModel = User;
export const ChallanModel = Challan;
export const EvidenceModel = EvidenceAsset;
export const AuditLogModel = AuditLog;
export const SystemConfigModel = SystemConfig;

export {
  User,
  Challan,
  EvidenceAsset,
  AuditLog,
  SystemConfig
};

export default {
  User,
  Challan,
  EvidenceAsset,
  AuditLog,
  SystemConfig,
  UserModel,
  ChallanModel,
  EvidenceModel,
  AuditLogModel,
  SystemConfigModel
};
