import React from 'react';

export const TrendLineChart = ({ trends = [] }) => {
  if (!trends || trends.length === 0) {
    return <div className="text-center text-slate-500 py-8 text-xs">No trend records available.</div>;
  }

  const maxVal = Math.max(...trends.map(t => Math.max(t.detected || 0, t.approved || 0)), 5);
  const chartHeight = 160;
  const chartWidth = 500;
  const padding = 30;

  const pointsDetected = trends.map((t, idx) => {
    const x = padding + (idx / Math.max(1, trends.length - 1)) * (chartWidth - 2 * padding);
    const y = chartHeight - padding - ((t.detected || 0) / maxVal) * (chartHeight - 2 * padding);
    return { x, y, ...t };
  });

  const pointsApproved = trends.map((t, idx) => {
    const x = padding + (idx / Math.max(1, trends.length - 1)) * (chartWidth - 2 * padding);
    const y = chartHeight - padding - ((t.approved || 0) / maxVal) * (chartHeight - 2 * padding);
    return { x, y, ...t };
  });

  const lineD = pointsDetected.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '');
  const lineA = pointsApproved.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '');

  return (
    <div className="w-full">
      <div className="flex items-center justify-end gap-4 mb-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-1 bg-cyan-400 rounded-full" />
          <span className="text-slate-400">Total Detected</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-1 bg-emerald-400 rounded-full" />
          <span className="text-slate-400">Approved Challans</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="w-full h-44 overflow-visible">
        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((pct, i) => {
          const y = chartHeight - padding - pct * (chartHeight - 2 * padding);
          return (
            <g key={i}>
              <line x1={padding} y1={y} x2={chartWidth - padding} y2={y} stroke="#1e293b" strokeDasharray="3 3" />
              <text x={padding - 8} y={y + 3} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">
                {Math.round(pct * maxVal)}
              </text>
            </g>
          );
        })}

        {/* Lines */}
        <path d={lineD} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
        <path d={lineA} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />

        {/* Points & Date Labels */}
        {pointsDetected.map((p, idx) => (
          <g key={idx}>
            <circle cx={p.x} cy={p.y} r="3.5" fill="#38bdf8" />
            <circle cx={pointsApproved[idx].x} cy={pointsApproved[idx].y} r="3.5" fill="#10b981" />
            <text x={p.x} y={chartHeight - 8} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
              {(p.date || '').slice(5)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export default TrendLineChart;
