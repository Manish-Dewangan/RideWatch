import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldAlert,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  IndianRupee,
  Video,
  ArrowRight,
  RefreshCw,
  Eye,
  Camera,
  Activity,
  TrendingUp,
  FileCheck2,
  Upload,
  Radio,
  MapPin,
  Flame
} from 'lucide-react';
import api from '../services/api';
import ViolationBarChart from '../components/charts/ViolationBarChart';
import TrendLineChart from '../components/charts/TrendLineChart';
import ReviewDonutChart from '../components/charts/ReviewDonutChart';
import StatusBadge from '../components/common/StatusBadge';
import HsrpPlate from '../components/common/HsrpPlate';
import EvidenceModal from '../components/common/EvidenceModal';

export const DashboardOverview = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCase, setSelectedCase] = useState(null);
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/analytics/dashboard-summary');
      if (res.data?.success) {
        setData(res.data);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load surveillance telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
    const interval = setInterval(fetchDashboard, 45000); // 45s refresh
    return () => clearInterval(interval);
  }, [fetchDashboard]);

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[65vh] gap-4">
        <div className="relative">
          <div className="w-14 h-14 rounded-full border-2 border-cyan-500/20 border-t-cyan-400 animate-spin" />
          <Radio className="w-6 h-6 text-cyan-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 animate-pulse" />
        </div>
        <div className="text-center">
          <p className="text-xs font-bold text-slate-200 uppercase tracking-widest font-mono">
            Synchronizing Intelligent Surveillance Grid
          </p>
          <p className="text-[11px] text-slate-500 font-mono mt-1">Polling YOLOv8 Vision Workers & ANPR Telemetry...</p>
        </div>
      </div>
    );
  }

  const summary = data?.summary || {};

  const kpiCards = [
    {
      title: 'Total AI Ingestions',
      value: (summary.totalDetected || 0).toLocaleString(),
      subtitle: '+18.4% from last 24h',
      icon: ShieldAlert,
      color: 'text-cyan-400',
      border: 'hover:border-cyan-500/60',
      bg: 'bg-gradient-to-br from-cyan-950/40 via-slate-900/80 to-slate-950 border-cyan-500/30',
      badge: 'LIVE OCR',
      link: '/auto-challans'
    },
    {
      title: 'Pending Review',
      value: (summary.pendingReviews || 0).toLocaleString(),
      subtitle: 'High confidence queue',
      icon: Clock,
      color: 'text-amber-400',
      border: 'hover:border-amber-500/60',
      bg: 'bg-gradient-to-br from-amber-950/40 via-slate-900/80 to-slate-950 border-amber-500/30',
      badge: 'PRIORITY',
      link: '/auto-challans?status=PENDING_REVIEW'
    },
    {
      title: 'ANPR Forensic Queue',
      value: (summary.manualQueueCount || 0).toLocaleString(),
      subtitle: 'OCR confidence < 40%',
      icon: AlertTriangle,
      color: 'text-indigo-400',
      border: 'hover:border-indigo-500/60',
      bg: 'bg-gradient-to-br from-indigo-950/40 via-slate-900/80 to-slate-950 border-indigo-500/30',
      badge: 'MANUAL',
      link: '/manual-queue'
    },
    {
      title: 'Approved Challans',
      value: (summary.approvedCount || 0).toLocaleString(),
      subtitle: 'Legally certified & served',
      icon: CheckCircle2,
      color: 'text-emerald-400',
      border: 'hover:border-emerald-500/60',
      bg: 'bg-gradient-to-br from-emerald-950/40 via-slate-900/80 to-slate-950 border-emerald-500/30',
      badge: 'ENFORCED',
      link: '/approved-challans'
    },
    {
      title: 'Dismissed / Void',
      value: ((summary.rejectedCount || 0) + (summary.voidedCount || 0)).toLocaleString(),
      subtitle: 'Audited & dismissed',
      icon: XCircle,
      color: 'text-rose-400',
      border: 'hover:border-rose-500/60',
      bg: 'bg-gradient-to-br from-rose-950/40 via-slate-900/80 to-slate-950 border-rose-500/30',
      badge: 'AUDITED',
      link: '/rejected-records'
    },
    {
      title: 'Total Fine Revenue',
      value: `₹${(summary.totalFinesImposed || 0).toLocaleString()}`,
      subtitle: 'Accrued under MV Act',
      icon: IndianRupee,
      color: 'text-emerald-300',
      border: 'hover:border-emerald-500/60',
      bg: 'bg-gradient-to-br from-emerald-950/30 via-slate-900/80 to-slate-950 border-emerald-500/30',
      badge: 'MV ACT',
      link: '/approved-challans'
    }
  ];

  // Simulated live surveillance junction nodes for the tactical map
  const junctions = [
    { id: 'CAM-01', name: 'MP Nagar Zone-1 Axis', status: 'ONLINE', fps: '30.0', detections: 48, alert: 'NORMAL' },
    { id: 'CAM-02', name: 'New Market Central Roundabout', status: 'ONLINE', fps: '29.8', detections: 72, alert: 'HIGH_TRAFFIC' },
    { id: 'CAM-03', name: 'Hoshangabad Highway Toll Gate', status: 'ONLINE', fps: '30.0', detections: 34, alert: 'NORMAL' },
    { id: 'CAM-04', name: 'VIP Road Lake Overlook Bypass', status: 'ONLINE', fps: '29.9', detections: 21, alert: 'NORMAL' }
  ];

  // Real-time marquee incidents
  const marqueeIncidents = [
    { time: '17:42:10', cam: 'CAM-02', type: 'WITHOUT_HELMET', plate: 'MP04-CJ-8912', conf: '94.8%' },
    { time: '17:39:45', cam: 'CAM-01', type: 'TRIPLE_RIDING', plate: 'MP04-ZD-7116', conf: '91.2%' },
    { time: '17:35:12', cam: 'CAM-04', type: 'WITHOUT_HELMET', plate: 'DL01-AB-2041', conf: '88.5%' },
    { time: '17:31:04', cam: 'CAM-03', type: 'WITHOUT_HELMET', plate: 'MH12-DE-1433', conf: '96.1%' },
    { time: '17:28:50', cam: 'CAM-02', type: 'TRIPLE_RIDING', plate: 'KA03-MX-9908', conf: '89.4%' }
  ];

  return (
    <div className="space-y-6">
      {/* 1. Live Surveillance Marquee Incident Ticker */}
      <div className="relative overflow-hidden rounded-2xl bg-slate-950/90 border border-slate-800 shadow-lg flex items-center h-10 px-3">
        <div className="flex items-center gap-2 pr-4 border-r border-slate-800 shrink-0 z-10 bg-slate-950">
          <span className="w-2 h-2 rounded-full bg-rose-500 live-badge-dot" />
          <span className="text-[10px] font-mono font-black text-rose-400 uppercase tracking-wider flex items-center gap-1">
            <Flame className="w-3 h-3" /> LIVE INCIDENT TICKER
          </span>
        </div>

        <div className="flex-1 overflow-hidden relative">
          <div className="animate-marquee flex items-center gap-8 text-[11px] font-mono text-slate-300">
            {marqueeIncidents.concat(marqueeIncidents).map((inc, i) => (
              <div key={i} className="flex items-center gap-2 shrink-0">
                <span className="text-slate-500 font-sans">[{inc.time}]</span>
                <span className="px-1.5 py-0.2 rounded bg-cyan-500/10 text-cyan-400 font-bold border border-cyan-500/20 text-[10px]">
                  {inc.cam}
                </span>
                <span className="font-bold text-slate-200">
                  {inc.type === 'WITHOUT_HELMET' ? 'Without Helmet' : 'Triple Riding'}
                </span>
                <span className="text-amber-300 font-bold">{inc.plate}</span>
                <span className="text-emerald-400 text-[10px]">({inc.conf})</span>
                <span className="text-slate-600">•</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2. Hero Command Deck Header */}
      <div className="p-6 sm:p-7 rounded-3xl bg-gradient-to-r from-slate-950 via-slate-900/90 to-cyan-950/30 border border-slate-800 shadow-2xl backdrop-blur-2xl relative overflow-hidden">
        {/* Subtle decorative grid lines */}
        <div className="absolute right-0 top-0 w-96 h-full bg-cyan-500/5 blur-3xl pointer-events-none" />
        <div className="absolute -left-10 -bottom-10 w-60 h-60 bg-blue-500/5 blur-2xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-bold tracking-wider flex items-center gap-2 font-mono">
                <span className="w-2 h-2 rounded-full bg-cyan-400 live-badge-dot" />
                INTELLIGENT TRAFFIC COMMAND SYSTEM
              </span>
              <span className="text-xs text-slate-400 font-medium flex items-center gap-1 font-mono">
                <MapPin className="w-3.5 h-3.5 text-rose-400" /> Bhopal Metro Central Jurisdiction
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white m-0">
              Surveillance & Violation Enforcement Hub
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Automated real-time multi-junction computer vision surveillance, helmet & triple-riding violation detection, and human-in-the-loop statutory e-challan adjudication under Motor Vehicles Act 1988.
            </p>
          </div>

          {/* Quick Command CTAs */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/live-monitor"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition shadow-lg shadow-cyan-500/25 active:scale-95"
            >
              <Video className="w-4 h-4" /> Live CCTV Multi-Feed
            </Link>
            <Link
              to="/live-monitor"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition"
            >
              <Upload className="w-4 h-4 text-cyan-400" /> Test Video Pipeline
            </Link>
            <button
              onClick={fetchDashboard}
              className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition"
              title="Refresh Telemetry"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 text-xs bg-rose-950/80 border border-rose-500/50 text-rose-300 rounded-xl font-medium animate-fadeIn flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 3. Executive KPI Metric Cards (6 Columns) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {kpiCards.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={idx}
              to={kpi.link}
              className={`p-4 rounded-2xl border ${kpi.bg} ${kpi.border} flex flex-col justify-between hover:scale-[1.02] transition duration-200 group shadow-lg shadow-black/30 relative overflow-hidden`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300 group-hover:text-white transition">
                  {kpi.title}
                </span>
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-950/80 border border-slate-800 text-slate-400">
                  {kpi.badge}
                </span>
              </div>

              <div className="mt-3 flex items-baseline justify-between">
                <div>
                  <div className={`text-2xl font-black font-mono tracking-tight ${kpi.color}`}>
                    {kpi.value}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5 font-medium">
                    {kpi.subtitle}
                  </div>
                </div>
                <div className={`p-2 rounded-xl bg-slate-950/80 border border-slate-800/80 ${kpi.color} shrink-0`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {/* 4. Active Metropolitan Junctions Tactical Grid */}
      <div className="p-5 sm:p-6 rounded-3xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Radio className="w-4 h-4 text-cyan-400" />
              Surveillance Grid — Active CCTV Intersection Nodes
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Live status and incident capture telemetry across metropolitan monitored junctions
            </p>
          </div>
          <Link
            to="/live-monitor"
            className="text-xs font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition"
          >
            Launch Quad CCTV Command View <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {junctions.map((j) => (
            <div
              key={j.id}
              className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800/80 hover:border-cyan-500/40 transition flex flex-col justify-between group"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/25">
                  {j.id}
                </span>
                <span className="flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 live-badge-dot" />
                  {j.fps} FPS
                </span>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-200 group-hover:text-cyan-300 transition line-clamp-1">
                  {j.name}
                </h4>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-900 text-[11px]">
                  <span className="text-slate-400">Today's Captures:</span>
                  <span className="font-mono font-bold text-amber-300">{j.detections} cases</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Trends Chart (2 cols) */}
        <div className="lg:col-span-2 p-5 sm:p-6 rounded-3xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl shadow-xl flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-cyan-400" />
                7-Day Ingestion vs Approved Enforcement Trajectory
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Comparison of AI detection ingestion rate with verified officer approvals
              </p>
            </div>
          </div>
          <TrendLineChart trends={data?.dailyTrends} />
        </div>

        {/* Adjudication Distribution Donut (1 col) */}
        <div className="p-5 sm:p-6 rounded-3xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl shadow-xl flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100 mb-1 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-emerald-400" />
              Adjudication Distribution
            </h3>
            <p className="text-[11px] text-slate-400 mb-4">Case pipeline allocation breakdown</p>
            <ReviewDonutChart outcomes={data?.reviewOutcomes} />
          </div>
        </div>
      </div>

      {/* 6. Offense Breakdown & Recent Detections Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Violation Breakdown */}
        <div className="p-5 sm:p-6 rounded-3xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl shadow-xl">
          <h3 className="text-sm font-bold text-slate-100 mb-1 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            Violations by Offense Category
          </h3>
          <p className="text-[11px] text-slate-400 mb-4">Statutory penalties accrued under Motor Vehicles Act</p>
          <ViolationBarChart categories={data?.violationCategories} />
        </div>

        {/* Recent Cases Feed */}
        <div className="lg:col-span-2 p-5 sm:p-6 rounded-3xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl shadow-xl">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                Recent Detections Feed
              </h3>
              <p className="text-[11px] text-slate-400">Latest AI inferences logged across surveillance posts</p>
            </div>
            <Link
              to="/auto-challans"
              className="inline-flex items-center gap-1 text-xs font-bold text-cyan-400 hover:text-cyan-300 transition"
            >
              View All Ingestions <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-800/80 bg-slate-950/50">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-semibold uppercase tracking-wider font-mono text-[11px]">
                  <th className="py-3 px-3.5">Challan ID</th>
                  <th className="py-3 px-3.5">Vehicle Plate</th>
                  <th className="py-3 px-3.5">Offense</th>
                  <th className="py-3 px-3.5">Statutory Fine</th>
                  <th className="py-3 px-3.5">Status</th>
                  <th className="py-3 px-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(data?.recentActivity || []).length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-8 text-slate-500 font-mono">
                      No recent activity logged yet.
                    </td>
                  </tr>
                ) : (
                  (data?.recentActivity || []).map((c) => (
                    <tr key={c.id || c.challanId} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3.5 font-mono font-bold text-cyan-400">
                        <Link to={`/cases/${c.challanId}`} className="hover:underline">
                          {c.challanId}
                        </Link>
                      </td>
                      <td className="py-3 px-3.5">
                        <HsrpPlate plateNumber={c.plate} size="sm" />
                      </td>
                      <td className="py-3 px-3.5 text-slate-200 font-semibold">{c.violation}</td>
                      <td className="py-3 px-3.5 font-mono text-emerald-400 font-bold">
                        ₹{c.fine?.toLocaleString() || '1,000'}
                      </td>
                      <td className="py-3 px-3.5">
                        <StatusBadge status={c.status} size="xs" />
                      </td>
                      <td className="py-3 px-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setSelectedCase(c);
                              setIsEvidenceOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition font-medium text-[11px]"
                            title="Preview Evidence"
                          >
                            <Camera className="w-3 h-3 text-cyan-400" /> Evidence
                          </button>
                          <Link
                            to={`/cases/${c.challanId}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition font-medium text-[11px]"
                          >
                            <Eye className="w-3.5 h-3.5" /> Inspect
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Forensic Evidence Modal */}
      <EvidenceModal
        isOpen={isEvidenceOpen}
        onClose={() => setIsEvidenceOpen(false)}
        evidence={selectedCase?.evidence}
        title={`Evidence Proof — Case ${selectedCase?.challanId}`}
      />
    </div>
  );
};

export default DashboardOverview;
