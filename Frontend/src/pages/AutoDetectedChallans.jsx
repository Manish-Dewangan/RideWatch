import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  CheckCircle,
  XCircle,
  Edit3,
  Eye,
  RefreshCw,
  Camera,
  Layers,
  ShieldAlert,
  LayoutGrid,
  List,
  Printer,
  CheckSquare,
  Square
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/common/StatusBadge';
import HsrpPlate from '../components/common/HsrpPlate';
import ConfidenceMeter from '../components/common/ConfidenceMeter';
import Pagination from '../components/common/Pagination';
import EvidenceModal from '../components/common/EvidenceModal';
import PlateCorrectionModal from '../components/common/PlateCorrectionModal';
import RejectionModal from '../components/common/RejectionModal';
import ChallanNoticeModal from '../components/common/ChallanNoticeModal';

export const AutoDetectedChallans = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasRole } = useAuth();

  const [challans, setChallans] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // View Mode: 'table' or 'grid'
  const [viewMode, setViewMode] = useState('table');

  // Multi-select batch actions
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Modals state
  const [selectedCase, setSelectedCase] = useState(null);
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const [isRejectOpen, setIsRejectOpen] = useState(false);
  const [isNoticeOpen, setIsNoticeOpen] = useState(false);

  // Filters from query params
  const page = parseInt(searchParams.get('page') || '1', 10);
  const search = searchParams.get('search') || '';
  const status = searchParams.get('status') || '';
  const violationType = searchParams.get('violationType') || '';

  const fetchChallans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', page);
      params.set('limit', 12);
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      if (violationType) params.set('violationType', violationType);

      const res = await api.get(`/api/challans?${params.toString()}`);
      if (res.data?.success) {
        setChallans(res.data.challans || []);
        setTotal(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
        setSelectedIds([]);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to fetch challan records.');
    } finally {
      setLoading(false);
    }
  }, [page, search, status, violationType]);

  useEffect(() => {
    fetchChallans();
  }, [fetchChallans]);

  const updateParam = (key, val) => {
    const next = new URLSearchParams(searchParams);
    if (val) {
      next.set(key, val);
    } else {
      next.delete(key);
    }
    next.set('page', '1');
    setSearchParams(next);
  };

  // Selection handlers
  const handleToggleSelectAll = () => {
    if (selectedIds.length === challans.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(challans.map(c => c.challanId));
    }
  };

  const handleToggleSelectOne = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Bulk Approve Handler
  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    setBulkProcessing(true);
    setError('');
    try {
      let approvedCount = 0;
      for (const id of selectedIds) {
        try {
          await api.post(`/api/challans/${id}/approve`, {
            reason: 'Batch officer verification approved.'
          });
          approvedCount++;
        } catch (e) {
          console.warn(`Could not approve ${id}:`, e);
        }
      }
      setSuccessMsg(`Successfully batch approved ${approvedCount} challans!`);
      setTimeout(() => setSuccessMsg(''), 4000);
      fetchChallans();
    } catch {
      setError('Bulk approval encountered issues.');
    } finally {
      setBulkProcessing(false);
    }
  };

  // Quick Approve Single
  const handleQuickApprove = async (caseItem) => {
    if (caseItem.verifiedPlate.includes('UNREADABLE')) {
      setSelectedCase(caseItem);
      setIsCorrectionOpen(true);
      return;
    }

    try {
      await api.post(`/api/challans/${caseItem.challanId}/approve`, {
        reason: 'Reviewing officer quick verification approved.'
      });
      setSuccessMsg(`Challan ${caseItem.challanId} officially approved!`);
      setTimeout(() => setSuccessMsg(''), 4000);
      fetchChallans();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to approve challan.');
    }
  };

  // Save Plate Correction
  const handleSaveCorrection = async (data) => {
    if (!selectedCase) return;
    await api.post(`/api/challans/${selectedCase.challanId}/correct-plate`, data);
    setSuccessMsg(`Registration amended for ${selectedCase.challanId}.`);
    setTimeout(() => setSuccessMsg(''), 4000);
    fetchChallans();
  };

  // Confirm Rejection
  const handleConfirmRejection = async (reason) => {
    if (!selectedCase) return;
    await api.post(`/api/challans/${selectedCase.challanId}/reject`, { reason });
    setSuccessMsg(`Case ${selectedCase.challanId} rejected with audit justification.`);
    setTimeout(() => setSuccessMsg(''), 4000);
    fetchChallans();
  };

  const isReviewer = hasRole('super_admin', 'reviewing_admin');

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Camera className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black tracking-tight text-slate-100 m-0">
              Auto-Detected Challans
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Machine Learning Ingestion Stream, Automated Number Plate Recognition (ANPR), and Case Adjudication
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* View mode toggle */}
          <div className="flex items-center p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs">
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg transition ${
                viewMode === 'table' ? 'bg-cyan-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
              }`}
              title="Table View"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition ${
                viewMode === 'grid' ? 'bg-cyan-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
              }`}
              title="Forensic Cards Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={fetchChallans}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-semibold transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3 text-xs bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 rounded-xl font-medium animate-fadeIn">
          ✓ {successMsg}
        </div>
      )}

      {error && (
        <div className="p-3 text-xs bg-rose-950/70 border border-rose-500/40 text-rose-300 rounded-xl font-medium animate-fadeIn">
          ⚠️ {error}
        </div>
      )}

      {/* Human-in-the-Loop Discretion Notice */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent border border-amber-500/30 flex items-start sm:items-center justify-between gap-3 text-xs text-amber-200">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 shrink-0 text-amber-400" />
          <span>
            <strong>Human-in-the-Loop Review Authority:</strong> Even when AI confidence exceeds 95%, visual artifacts or dust on registration plates can occur. Reviewing officers have full statutory power to click <strong>Edit</strong> on any challan to verify number plates, amend offenses, or recalculate fines.
          </span>
        </div>
      </div>

      {/* Filter & Batch Actions Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          {/* Search */}
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => updateParam('search', e.target.value)}
              placeholder="Search Challan ID or Plate (e.g. MP04)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition"
            />
          </div>

          {/* Status Filter */}
          <div className="w-44">
            <select
              value={status}
              onChange={(e) => updateParam('status', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 transition"
            >
              <option value="">All Review Statuses</option>
              <option value="PENDING_REVIEW">Pending Review</option>
              <option value="MANUAL_VERIFICATION_REQUIRED">Manual Verification</option>
              <option value="APPROVED">Approved Challans</option>
              <option value="REJECTED">Rejected Cases</option>
              <option value="VOIDED">Voided Cases</option>
            </select>
          </div>

          {/* Violation Type Filter */}
          <div className="w-44">
            <select
              value={violationType}
              onChange={(e) => updateParam('violationType', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 transition"
            >
              <option value="">All Offenses</option>
              <option value="NO_HELMET">No Helmet (Sec 129)</option>
              <option value="TRIPLE_RIDING">Triple Riding (Sec 128)</option>
              <option value="MULTIPLE_VIOLATIONS">Multiple Offenses</option>
            </select>
          </div>
        </div>

        {/* Bulk Action Controls */}
        {isReviewer && selectedIds.length > 0 && (
          <div className="flex items-center gap-2 pl-3 border-l border-slate-800 animate-fadeIn">
            <span className="text-xs text-cyan-400 font-mono font-bold">
              {selectedIds.length} Selected
            </span>
            <button
              onClick={handleBulkApprove}
              disabled={bulkProcessing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow-lg shadow-emerald-500/20 disabled:opacity-50"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              {bulkProcessing ? 'Processing...' : 'Bulk Approve'}
            </button>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* VIEW MODE 1: TABULAR DENSE VIEW                                          */}
      {/* ========================================================================= */}
      {viewMode === 'table' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-semibold uppercase tracking-wider">
                  {isReviewer && (
                    <th className="py-3 px-3 w-10 text-center">
                      <button
                        onClick={handleToggleSelectAll}
                        className="text-slate-400 hover:text-cyan-400 transition"
                      >
                        {selectedIds.length > 0 && selectedIds.length === challans.length ? (
                          <CheckSquare className="w-4 h-4 text-cyan-400" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </th>
                  )}
                  <th className="py-3 px-4">Case ID</th>
                  <th className="py-3 px-4">Vehicle Plate</th>
                  <th className="py-3 px-4">Offense</th>
                  <th className="py-3 px-4">Statutory Fine</th>
                  <th className="py-3 px-4">OCR Conf</th>
                  <th className="py-3 px-4">Model Conf</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Evidence</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {loading ? (
                  <tr>
                    <td colSpan="10" className="text-center py-14 text-slate-500">
                      <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-cyan-400" />
                      Fetching verified detection stream...
                    </td>
                  </tr>
                ) : challans.length === 0 ? (
                  <tr>
                    <td colSpan="10" className="text-center py-14 text-slate-500">
                      <Layers className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      No detection records matched your criteria.
                    </td>
                  </tr>
                ) : (
                  challans.map((c) => {
                    const isSelected = selectedIds.includes(c.challanId);
                    return (
                      <tr
                        key={c._id || c.challanId}
                        className={`hover:bg-slate-800/40 transition ${
                          isSelected ? 'bg-cyan-950/20' : ''
                        }`}
                      >
                        {isReviewer && (
                          <td className="py-3 px-3 text-center">
                            <button
                              onClick={() => handleToggleSelectOne(c.challanId)}
                              className="text-slate-400 hover:text-cyan-400 transition"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-cyan-400" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                        )}

                        {/* Case ID */}
                        <td className="py-3 px-4 font-mono font-bold text-cyan-400">
                          <Link to={`/cases/${c.challanId}`} className="hover:underline">
                            {c.challanId}
                          </Link>
                        </td>

                        {/* Vehicle Plate */}
                        <td className="py-3 px-4">
                          <HsrpPlate plateNumber={c.verifiedPlate} size="sm" />
                        </td>

                        {/* Offense */}
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-200">{c.violationName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{c.sectionCode}</div>
                        </td>

                        {/* Fine Amount */}
                        <td className="py-3 px-4 font-mono font-bold text-emerald-400">
                          ₹{c.fineAmount?.toLocaleString() || '1,000'}
                        </td>

                        {/* OCR Conf */}
                        <td className="py-3 px-4">
                          <ConfidenceMeter value={c.ocrConfidence} label="" size="xs" />
                        </td>

                        {/* Model Conf */}
                        <td className="py-3 px-4">
                          <ConfidenceMeter value={c.detectionConfidence} label="" size="xs" />
                        </td>

                        {/* Status */}
                        <td className="py-3 px-4">
                          <StatusBadge status={c.status} size="xs" />
                        </td>

                        {/* Evidence Thumb */}
                        <td className="py-3 px-4">
                          <button
                            onClick={() => {
                              setSelectedCase(c);
                              setIsEvidenceOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium transition"
                          >
                            <Camera className="w-3.5 h-3.5 text-cyan-400" /> Proof
                          </button>
                        </td>

                        {/* Review Actions */}
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedCase(c);
                                setIsNoticeOpen(true);
                              }}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                              title="Print / View Legal Challan Notice"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>

                            <Link
                              to={`/cases/${c.challanId}`}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                              title="Full Case Inspection"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Link>

                            {/* Always show Edit for Reviewers on active cases */}
                            {isReviewer && c.status !== 'VOIDED' && (
                              <button
                                onClick={() => {
                                  setSelectedCase(c);
                                  setIsCorrectionOpen(true);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-bold transition shadow-sm"
                                title="Edit / Correct Case Details (Plate, Offense, Fine)"
                              >
                                <Edit3 className="w-3 h-3" /> Edit
                              </button>
                            )}

                            {/* Quick Approve / Reject for pending verification cases */}
                            {isReviewer && c.status !== 'APPROVED' && c.status !== 'VOIDED' && c.status !== 'REJECTED' && (
                              <>
                                <button
                                  onClick={() => handleQuickApprove(c)}
                                  className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 transition"
                                  title="Verify & Approve Challan"
                                >
                                  <CheckCircle className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  onClick={() => {
                                    setSelectedCase(c);
                                    setIsRejectOpen(true);
                                  }}
                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition"
                                  title="Reject Case with Reason"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW MODE 2: FORENSIC CARDS GRID VIEW                                    */}
      {/* ========================================================================= */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {loading ? (
            <div className="col-span-full text-center py-14 text-slate-500">
              <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2 text-cyan-400" />
              Loading visual cards...
            </div>
          ) : challans.length === 0 ? (
            <div className="col-span-full text-center py-14 text-slate-500">
              No detection records matched your criteria.
            </div>
          ) : (
            challans.map((c) => (
              <div
                key={c._id || c.challanId}
                className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 transition flex flex-col justify-between shadow-xl space-y-4"
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono font-bold text-cyan-400 text-xs">{c.challanId}</span>
                    <StatusBadge status={c.status} size="xs" />
                  </div>

                  {/* Dual Evidence Crop Preview */}
                  <div className="grid grid-cols-2 gap-2 p-2 rounded-xl bg-slate-950 border border-slate-800 mb-3">
                    <div
                      onClick={() => {
                        setSelectedCase(c);
                        setIsEvidenceOpen(true);
                      }}
                      className="h-28 bg-black rounded-lg overflow-hidden relative cursor-pointer group"
                    >
                      <img
                        src={c.evidence?.headProofUrl || c.evidence?.fullSnapshotUrl}
                        alt="Head Proof"
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = '/api/evidence/file/head_placeholder.svg';
                        }}
                      />
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-slate-200 font-bold uppercase">
                        Head Crop
                      </span>
                    </div>

                    <div
                      onClick={() => {
                        setSelectedCase(c);
                        setIsEvidenceOpen(true);
                      }}
                      className="h-28 bg-black rounded-lg overflow-hidden relative cursor-pointer group"
                    >
                      <img
                        src={c.evidence?.plateCropUrl}
                        alt="Plate Crop"
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = '/api/evidence/file/plate_placeholder.svg';
                        }}
                      />
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-cyan-300 font-bold uppercase">
                        Plate Crop
                      </span>
                    </div>
                  </div>

                  {/* Details */}
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Verified Plate:</span>
                      <HsrpPlate plateNumber={c.verifiedPlate} size="sm" />
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Offense:</span>
                      <span className="font-semibold text-slate-200">{c.violationName}</span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Compound Fine:</span>
                      <span className="font-mono font-bold text-emerald-400 text-sm">
                        ₹{c.fineAmount?.toLocaleString() || '1,000'}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <ConfidenceMeter value={c.ocrConfidence} label="ANPR OCR Confidence" size="xs" />
                      <ConfidenceMeter value={c.detectionConfidence} label="Model Confidence" size="xs" />
                    </div>
                  </div>
                </div>

                {/* Card Action Footer */}
                <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        setSelectedCase(c);
                        setIsNoticeOpen(true);
                      }}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                      title="Print Official Notice"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    <Link
                      to={`/cases/${c.challanId}`}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                      title="Inspect Case"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {isReviewer && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setSelectedCase(c);
                          setIsCorrectionOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold transition shadow-sm"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>

                      {c.status !== 'APPROVED' && c.status !== 'VOIDED' && c.status !== 'REJECTED' && (
                        <button
                          onClick={() => handleQuickApprove(c)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow-md shadow-emerald-500/20"
                        >
                          <CheckCircle className="w-3.5 h-3.5" /> Approve
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Pagination */}
      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={(p) => updateParam('page', p)}
      />

      {/* Forensic Evidence Modal */}
      <EvidenceModal
        isOpen={isEvidenceOpen}
        onClose={() => setIsEvidenceOpen(false)}
        evidence={selectedCase?.evidence}
        title={`Evidence Proof — Case ${selectedCase?.challanId}`}
      />

      {/* Manual Plate Correction Modal */}
      <PlateCorrectionModal
        isOpen={isCorrectionOpen}
        onClose={() => setIsCorrectionOpen(false)}
        challan={selectedCase}
        onSaveCorrection={handleSaveCorrection}
      />

      {/* Rejection Modal */}
      <RejectionModal
        isOpen={isRejectOpen}
        onClose={() => setIsRejectOpen(false)}
        challan={selectedCase}
        actionType="reject"
        onConfirm={handleConfirmRejection}
      />

      {/* Official Legal E-Challan Notice Modal */}
      <ChallanNoticeModal
        isOpen={isNoticeOpen}
        onClose={() => setIsNoticeOpen(false)}
        challan={selectedCase}
      />
    </div>
  );
};

export default AutoDetectedChallans;
