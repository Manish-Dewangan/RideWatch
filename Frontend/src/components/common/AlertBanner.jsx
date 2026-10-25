import React from 'react';
import { AlertCircle, CheckCircle, Info, X } from 'lucide-react';

export const AlertBanner = ({ type = 'info', message, onClose }) => {
  if (!message) return null;

  const styles = {
    success: 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200',
    error: 'bg-rose-950/70 border-rose-500/40 text-rose-200',
    warning: 'bg-amber-950/70 border-amber-500/40 text-amber-200',
    info: 'bg-cyan-950/70 border-cyan-500/40 text-cyan-200'
  }[type] || 'bg-slate-900 border-slate-700 text-slate-200';

  const Icon = {
    success: CheckCircle,
    error: AlertCircle,
    warning: AlertCircle,
    info: Info
  }[type] || Info;

  return (
    <div className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border backdrop-blur-md mb-4 text-sm ${styles}`}>
      <div className="flex items-center gap-2.5">
        <Icon className="w-5 h-5 shrink-0" />
        <span className="font-medium">{message}</span>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-white/10 transition text-slate-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export default AlertBanner;
