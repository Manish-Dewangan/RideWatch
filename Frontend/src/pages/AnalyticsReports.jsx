import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  RefreshCw
} from 'lucide-react';
import api from '../services/api';
import ViolationBarChart from '../components/charts/ViolationBarChart';
import TrendLineChart from '../components/charts/TrendLineChart';
import ReviewDonutChart from '../components/charts/ReviewDonutChart';

export const AnalyticsReports = () => {
  const [data, setData] = useState(null);
  const [reportsData, setReportsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [summaryRes, repRes] = await Promise.all([
        api.get('/api/analytics/dashboard-summary'),
        api.get('/api/analytics/reports')
      ]);

      if (summaryRes.data?.success) setData(summaryRes.data);
      if (repRes.data?.success) setReportsData(repRes.data);
    } catch {
      setError('Failed to load analytics telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const ocrPerf = reportsData?.ocrPerformance || {};

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <BarChart3 className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black tracking-tight text-slate-100 m-0">
              Analytics & Safety Reports
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Statistical metrics, OCR confidence distributions, compliance analytics, and enforcement performance.
          </p>
        </div>

        <button
          onClick={fetchAnalytics}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-semibold transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Telemetry
        </button>
      </div>

      {error && (
        <div className="p-3 text-xs bg-rose-950/70 border border-rose-500/40 text-rose-300 rounded-xl font-medium">
          {error}
        </div>
      )}

      {/* OCR Engine Forensic Health Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Evaluated Tracks</span>
          <div className="mt-2 text-3xl font-black font-mono text-cyan-400">
            {ocrPerf.totalEvaluated || 0}
          </div>
          <p className="text-[10px] text-slate-500 mt-1">Tracklets evaluated through ANPR model</p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">High Confidence (≥70%)</span>
          <div className="mt-2 text-3xl font-black font-mono text-emerald-400">
            {ocrPerf.highConfidence || 0}
          </div>
          <p className="text-[10px] text-slate-500 mt-1">Directly eligible for quick verification</p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Low Confidence (&lt;40%)</span>
          <div className="mt-2 text-3xl font-black font-mono text-amber-400">
            {ocrPerf.lowConfidence || 0}
          </div>
          <p className="text-[10px] text-slate-500 mt-1">Routed to human verification queue</p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Manual Correction Rate</span>
          <div className="mt-2 text-3xl font-black font-mono text-indigo-400">
            {ocrPerf.correctionRate || '0%'}
          </div>
          <p className="text-[10px] text-slate-500 mt-1">{ocrPerf.manualCorrectionsCount || 0} total cases amended by officers</p>
        </div>
      </div>

      {/* Main Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl">
          <h3 className="text-sm font-bold text-slate-100 mb-1">Violation Frequency by Offense</h3>
          <p className="text-[11px] text-slate-400 mb-4">Statutory distribution under MV Act</p>
          <ViolationBarChart categories={data?.violationCategories} />
        </div>

        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl">
          <h3 className="text-sm font-bold text-slate-100 mb-1">Case Adjudication Outcomes</h3>
          <p className="text-[11px] text-slate-400 mb-4">Ratio of approved vs rejected or manual cases</p>
          <ReviewDonutChart outcomes={data?.reviewOutcomes} />
        </div>
      </div>

      {/* Full 7-Day Trend Chart */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl">
        <h3 className="text-sm font-bold text-slate-100 mb-1">Temporal Detection vs Approval Trendline</h3>
        <p className="text-[11px] text-slate-400 mb-4">Daily surveillance volumes across all camera posts</p>
        <TrendLineChart trends={data?.dailyTrends} />
      </div>
    </div>
  );
};

export default AnalyticsReports;
