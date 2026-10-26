import React from 'react';

export const ReviewDonutChart = ({ outcomes = [] }) => {
  const total = outcomes.reduce((sum, o) => sum + (o.count || 0), 0);

  if (total === 0) {
    return <div className="text-center text-slate-500 py-8 text-xs">No case outcomes to display yet.</div>;
  }

  const { stops: gradientStops } = outcomes.reduce((acc, o) => {
    const sliceAngle = ((o.count || 0) / total) * 360;
    const start = acc.currentAngle;
    const end = start + sliceAngle;
    acc.stops.push(`${o.color || '#64748b'} ${start}deg ${end}deg`);
    acc.currentAngle = end;
    return acc;
  }, { stops: [], currentAngle: 0 });

  const conicStyle = {
    background: `conic-gradient(${gradientStops.join(', ')})`
  };

  return (
    <div className="flex flex-col sm:flex-row items-center justify-around gap-6">
      {/* Donut Circle */}
      <div className="relative w-36 h-36 rounded-full flex items-center justify-center p-2.5 shadow-xl" style={conicStyle}>
        <div className="w-24 h-24 rounded-full bg-slate-950 flex flex-col items-center justify-center border border-slate-800">
          <span className="text-xl font-black font-mono text-slate-100">{total}</span>
          <span className="text-[10px] text-slate-400 font-medium uppercase">Total Cases</span>
        </div>
      </div>

      {/* Legend */}
      <div className="space-y-2 flex-1 max-w-xs">
        {outcomes.map((item, idx) => {
          const pct = Math.round(((item.count || 0) / total) * 100);
          return (
            <div key={idx} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                <span className="text-slate-300 font-medium">{item.name}</span>
              </div>
              <div className="flex items-center gap-2 font-mono">
                <span className="font-bold text-slate-100">{item.count}</span>
                <span className="text-slate-500 text-[10px]">({pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ReviewDonutChart;
