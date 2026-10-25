import React from 'react';
import { CheckCircle2, Clock, AlertTriangle, XCircle, Ban, Layers } from 'lucide-react';

export const StatusBadge = ({ status, size = 'sm' }) => {
  const sizeClass = size === 'xs' ? 'text-[10px] px-2 py-0.5' : 'text-xs px-2.5 py-1';

  switch (status) {
    case 'APPROVED':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm ${sizeClass}`}>
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
          <span>Approved Challan</span>
        </span>
      );
    case 'PENDING_REVIEW':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 shadow-sm ${sizeClass}`}>
          <Clock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span>Pending Review</span>
        </span>
      );
    case 'MANUAL_VERIFICATION_REQUIRED':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 shadow-sm ${sizeClass}`}>
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
          <span>Manual Verification</span>
        </span>
      );
    case 'REJECTED':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30 shadow-sm ${sizeClass}`}>
          <XCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
          <span>Rejected / Void</span>
        </span>
      );
    case 'VOIDED':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-slate-800 text-slate-400 border border-slate-700 shadow-sm ${sizeClass}`}>
          <Ban className="w-3.5 h-3.5 shrink-0 text-slate-500" />
          <span>Revoked by Admin</span>
        </span>
      );
    case 'DETECTION_CREATED':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-sm ${sizeClass}`}>
          <Layers className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
          <span>AI Ingested</span>
        </span>
      );
    default:
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full font-medium bg-slate-800 text-slate-400 border border-slate-700 ${sizeClass}`}>
          {status || 'Unknown'}
        </span>
      );
  }
};

export default StatusBadge;
