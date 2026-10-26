import React from 'react';

export const ViolationBarChart = ({ categories = [] }) => {
  if (!categories || categories.length === 0) {
    return <div className="text-center text-slate-500 py-8 text-xs">No violation data available.</div>;
  }

  const maxVal = Math.max(...categories.map(c => c.count), 1);

  return (
    <div className="space-y-4">
      {categories.map((cat, idx) => {
        const percent = Math.round((cat.count / maxVal) * 100);
        const color = cat.type === 'NO_HELMET' ? 'bg-gradient-to-r from-amber-500 to-rose-500' : 'bg-gradient-to-r from-purple-500 to-indigo-500';

        return (
          <div key={idx} className="space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-slate-300">{cat.label || cat.type}</span>
              <span className="font-mono text-slate-400">
                <strong className="text-slate-100">{cat.count}</strong> cases (Fine: ₹{cat.fine?.toLocaleString() || '1,000'})
              </span>
            </div>
            <div className="w-full bg-slate-900 h-3 rounded-full overflow-hidden border border-slate-800">
              <div
                className={`h-full ${color} rounded-full transition-all duration-700`}
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ViolationBarChart;
