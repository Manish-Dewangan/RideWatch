import React, { useState } from 'react';

export const HsrpPlate = ({ plateNumber, size = 'md', interactive = true }) => {
  const [copied, setCopied] = useState(false);
  const plate = String(plateNumber || '').trim().toUpperCase();
  const isUnreadable = !plate || plate.includes('UNREADABLE') || plate.includes('MANUAL REVIEW');

  if (isUnreadable) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 font-mono text-[11px] font-semibold tracking-wide">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
        UNREADABLE / MANUAL REVIEW
      </span>
    );
  }

  const handleCopy = (e) => {
    e.stopPropagation();
    if (!interactive) return;
    navigator.clipboard?.writeText(plate);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const sizeStyles = {
    xs: {
      wrap: 'text-[10px] px-1.5 py-0.5 rounded border-[1.5px]',
      ind: 'text-[6px] mr-1 pr-1 border-r',
      flag: 'w-2 h-1.5',
      letterSpacing: 'tracking-wider'
    },
    sm: {
      wrap: 'text-xs px-2 py-0.5 rounded-md border-[1.5px]',
      ind: 'text-[7px] mr-1.5 pr-1.5 border-r',
      flag: 'w-2.5 h-2',
      letterSpacing: 'tracking-wider'
    },
    md: {
      wrap: 'text-sm px-2.5 py-1 rounded-lg border-2',
      ind: 'text-[8px] mr-2 pr-2 border-r',
      flag: 'w-3 h-2.5',
      letterSpacing: 'tracking-widest'
    },
    lg: {
      wrap: 'text-lg px-4 py-2 rounded-xl border-2 font-black',
      ind: 'text-[10px] mr-2.5 pr-2.5 border-r-2',
      flag: 'w-4 h-3',
      letterSpacing: 'tracking-widest'
    }
  }[size] || {
    wrap: 'text-xs px-2 py-0.5 rounded-md border-[1.5px]',
    ind: 'text-[7px] mr-1.5 pr-1.5 border-r',
    flag: 'w-2.5 h-2',
    letterSpacing: 'tracking-wider'
  };

  return (
    <div
      onClick={handleCopy}
      title={interactive ? "Click to copy registration number" : undefined}
      className={`inline-flex items-center bg-white text-slate-950 border-slate-900 font-mono font-black ${sizeStyles.letterSpacing} ${sizeStyles.wrap} shadow-md transition-all duration-150 select-all group relative ${
        interactive ? 'cursor-pointer hover:border-cyan-500 hover:shadow-cyan-500/20 active:scale-95' : ''
      }`}
      style={{
        boxShadow: '0 2px 4px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.9), inset 0 -1px 0 rgba(0,0,0,0.1)'
      }}
    >
      {/* Left Blue IND Strip with Chakra */}
      <div className={`flex flex-col items-center justify-center border-slate-300 text-blue-700 font-black leading-none ${sizeStyles.ind}`}>
        {/* Hologram / Chakra simulation dot */}
        <span className="text-[9px] mb-0.5" role="img" aria-label="India">🇮🇳</span>
        <span className="font-sans font-black tracking-tighter">IND</span>
      </div>

      {/* Embossed Registration Plate String */}
      <span className="text-slate-950 font-black text-shadow-sm">{plate}</span>

      {/* Copy notification popup */}
      {copied && (
        <span className="absolute -top-7 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-900 border border-cyan-500 text-cyan-300 text-[10px] font-sans font-semibold shadow-lg whitespace-nowrap animate-fadeIn z-30">
          Copied!
        </span>
      )}
    </div>
  );
};

export default HsrpPlate;
