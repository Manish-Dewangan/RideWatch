import React from 'react';

export const ConfidenceMeter = ({ value, label = 'Confidence', size = 'sm', showTier = true }) => {
  const raw = typeof value === 'number' ? value : parseFloat(value) || 0;
  const numVal = Math.min(100, Math.max(0, Math.round(raw <= 1.0 ? raw * 100 : raw)));

  let tierLabel = 'Low (<40%)';
  let barGradient = 'from-rose-500 to-rose-400';
  let textBadgeColor = 'text-rose-400 bg-rose-500/10 border-rose-500/30';

  if (numVal >= 70) {
    tierLabel = 'High (≥70%)';
    barGradient = 'from-emerald-500 to-teal-400';
    textBadgeColor = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
  } else if (numVal >= 40) {
    tierLabel = 'Borderline (40-69%)';
    barGradient = 'from-amber-500 to-yellow-400';
    textBadgeColor = 'text-amber-400 bg-amber-500/10 border-amber-500/30';
  }

  if (size === 'xs') {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-mono" title={`Confidence: ${numVal}% — ${tierLabel}`}>
        <div className="w-14 bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
          <div
            className={`h-full bg-gradient-to-r ${barGradient} transition-all duration-300`}
            style={{ width: `${numVal}%` }}
          />
        </div>
        <span className={`font-mono font-bold text-[11px] ${numVal >= 70 ? 'text-emerald-400' : numVal >= 40 ? 'text-amber-400' : 'text-rose-400'}`}>
          {numVal}%
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <div className="flex justify-between items-center text-xs">
          <span className="text-slate-400 font-medium">{label}</span>
          <div className="flex items-center gap-1.5">
            <span className="font-mono font-bold text-slate-100">{numVal}%</span>
            {showTier && (
              <span className={`text-[10px] font-semibold px-1.5 py-0.2 rounded border ${textBadgeColor}`}>
                {tierLabel}
              </span>
            )}
          </div>
        </div>
      )}
      <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800 p-0.5 shadow-inner">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${barGradient} transition-all duration-500`}
          style={{ width: `${numVal}%` }}
        />
      </div>
    </div>
  );
};

export default ConfidenceMeter;
