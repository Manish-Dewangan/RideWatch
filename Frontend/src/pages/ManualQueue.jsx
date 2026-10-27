import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle,
  XCircle,
  Edit3,
  RefreshCw,
  Eye,
  Sparkles,
  ArrowRight
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import HsrpPlate from '../components/common/HsrpPlate';
import ConfidenceMeter from '../components/common/ConfidenceMeter';
import StatusBadge from '../components/common/StatusBadge';
import Pagination from '../components/common/Pagination';
import EvidenceModal from '../components/common/EvidenceModal';
import PlateCorrectionModal from '../components/common/PlateCorrectionModal';
import RejectionModal from '../components/common/RejectionModal';

export const ManualQueue = () => {
  const { hasRole } = useAuth();
  const [queue, setQueue] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Image filter toggle state per card
  const [activeFilters, setActiveFilters] = useState({}); // { [challanId]: 'normal' | 'invert' | 'contrast' | 'grayscale' }

  // Modals state
  const [selectedCase, setSelectedCase] = useState(null);
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const [isRejectOpen, setIsRejectOpen] = useState(false);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/api/challans/manual-queue?page=${page}&limit=10`);
      if (res.data?.success) {
        setQueue(res.data.queue || []);
        setTotal(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to fetch manual verification queue.');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const setFilterForCase = (id, filterName) => {
    setActiveFilters(prev => ({
      ...prev,
      [id]: prev[id] === filterName ? 'normal' : filterName
    }));
  };

  const handleSaveCorrection = async (data) => {
    if (!selectedCase) return;
    await api.post(`/api/challans/${selectedCase.challanId}/correct-plate`, data);
    setSuccessMsg(`Vehicle registration verified & updated for case ${selectedCase.challanId}.`);
    setTimeout(() => setSuccessMsg(''), 4000);
    fetchQueue();
  };

  const handleConfirmRejection = async (reason) => {
    if (!selectedCase) return;
    await api.post(`/api/challans/${selectedCase.challanId}/reject`, { reason });
    setSuccessMsg(`Case ${selectedCase.challanId} dismissed/rejected with justification.`);
    setTimeout(() => setSuccessMsg(''), 4000);
    fetchQueue();
  };

  const isReviewer = hasRole('super_admin', 'reviewing_admin');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black tracking-tight text-slate-100 m-0">
              Manual Verification Queue
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Forensic workstation for cases with low OCR confidence (&lt;40%), blurred plates, or character optical distortions.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300">
            Pending Officer Verification: <strong className="text-indigo-400">{total}</strong>
          </span>
          <button
            onClick={fetchQueue}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition"
            title="Refresh Queue"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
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

      {/* Forensic Enhancement Guide Banner */}
      <div className="p-3.5 rounded-2xl bg-indigo-950/40 border border-indigo-500/30 flex items-start sm:items-center justify-between gap-3 text-xs text-indigo-200">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 shrink-0 text-indigo-400" />
          <span>
            <strong>Forensic Decryption Tools:</strong> Use the <strong>Invert Negative</strong> or <strong>High Contrast</strong> filter buttons below any blurred plate crop to reveal obscured embossed characters and disambiguate similar letters (e.g. 8 vs B, 0 vs D).
          </span>
        </div>
      </div>

      {/* Queue Cards / Grid View */}
      {loading ? (
        <div className="text-center py-20 text-slate-500">
          <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2 text-indigo-400" />
          Loading forensic verification queue...
        </div>
      ) : queue.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3 shadow-xl">
          <CheckCircle className="w-12 h-12 text-emerald-400 mx-auto opacity-70" />
          <h3 className="text-base font-bold text-slate-200">Manual Verification Queue is Clean</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            All AI-detected violations currently meet the automatic high-confidence threshold or have already been verified by reviewing officers.
          </p>
          <Link
            to="/auto-challans"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 text-cyan-400 hover:bg-slate-700 text-xs font-semibold transition"
          >
            Browse Auto-Detected Challans <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {queue.map((c) => {
            const currentFilter = activeFilters[c.challanId] || 'normal';
            let filterClass = '';
            if (currentFilter === 'invert') filterClass = 'filter-invert';
            else if (currentFilter === 'contrast') filterClass = 'filter-contrast-boost';
            else if (currentFilter === 'grayscale') filterClass = 'filter-grayscale-boost';

            return (
              <div
                key={c._id || c.challanId}
                className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between hover:border-indigo-500/40 transition duration-200 shadow-xl space-y-4"
              >
                <div>
                  {/* Card Top */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-cyan-400 text-sm">{c.challanId}</span>
                      <StatusBadge status={c.status} size="xs" />
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      {c.eventTimestamp ? new Date(c.eventTimestamp).toLocaleTimeString() : ''}
                    </span>
                  </div>

                  {/* Evidence Thumbnails & Plate Row */}
                  <div className="grid grid-cols-2 gap-3 mb-3 p-3 rounded-xl bg-slate-950 border border-slate-800/80">
                    {/* Plate Crop with Filter Toolbar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] uppercase font-bold text-slate-400">
                        <span>Plate Region Crop</span>
                        {currentFilter !== 'normal' && (
                          <span className="text-cyan-400 font-mono capitalize">{currentFilter}</span>
                        )}
                      </div>
                      <div
                        onClick={() => {
                          setSelectedCase(c);
                          setIsEvidenceOpen(true);
                        }}
                        className="h-24 bg-black rounded-lg overflow-hidden flex items-center justify-center cursor-pointer border border-slate-800 hover:border-cyan-500 transition relative group"
                      >
                        {c.evidence?.plateCropUrl ? (
                          <img
                            src={c.evidence.plateCropUrl}
                            alt="Plate Crop"
                            className={`w-full h-full object-cover transition-all duration-200 ${filterClass}`}
                            onError={(e) => {
                              e.target.onerror = null;
                              e.target.src = '/api/evidence/file/plate_placeholder.svg';
                            }}
                          />
                        ) : (
                          <Camera className="w-5 h-5 text-slate-600" />
                        )}
                      </div>

                      {/* Decryption Filter Chips */}
                      <div className="flex items-center gap-1 pt-1">
                        <button
                          type="button"
                          onClick={() => setFilterForCase(c.challanId, 'contrast')}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition ${
                            currentFilter === 'contrast'
                              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                          }`}
                        >
                          Contrast
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilterForCase(c.challanId, 'invert')}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition ${
                            currentFilter === 'invert'
                              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                          }`}
                        >
                          Invert
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilterForCase(c.challanId, 'grayscale')}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition ${
                            currentFilter === 'grayscale'
                              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                          }`}
                        >
                          B&W
                        </button>
                      </div>
                    </div>

                    {/* Offense Crop Preview */}
                    <div className="space-y-1.5">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Bare Head / Occupancy Proof
                      </span>
                      <div
                        onClick={() => {
                          setSelectedCase(c);
                          setIsEvidenceOpen(true);
                        }}
                        className="h-24 bg-black rounded-lg overflow-hidden flex items-center justify-center cursor-pointer border border-slate-800 hover:border-cyan-500 transition"
                      >
                        {c.evidence?.headProofUrl ? (
                          <img
                            src={c.evidence.headProofUrl}
                            alt="Head Proof"
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.target.onerror = null;
                              e.target.src = '/api/evidence/file/head_placeholder.svg';
                            }}
                          />
                        ) : (
                          <Camera className="w-5 h-5 text-slate-600" />
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 pt-1 font-mono">
                        YOLO Conf: <strong className="text-slate-300">{Math.round((c.detectionConfidence || 0) * 100)}%</strong>
                      </div>
                    </div>
                  </div>

                  {/* Detection Details */}
                  <div className="space-y-2 text-xs mb-3">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Current Extracted Plate:</span>
                      <HsrpPlate plateNumber={c.verifiedPlate} size="sm" />
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Violation Offense:</span>
                      <span className="font-semibold text-slate-200">{c.violationName}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Applicable Fine:</span>
                      <span className="font-mono font-bold text-emerald-400">
                        ₹{c.fineAmount?.toLocaleString() || '1,000'}
                      </span>
                    </div>
                    <div className="pt-1">
                      <ConfidenceMeter value={c.ocrConfidence} label="ANPR OCR Certainty (Requires Review)" size="sm" />
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                  <Link
                    to={`/cases/${c.challanId}`}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
                  >
                    <Eye className="w-3.5 h-3.5 inline mr-1" /> Inspect Case
                  </Link>

                  {isReviewer && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setSelectedCase(c);
                          setIsRejectOpen(true);
                        }}
                        className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition text-xs font-semibold"
                        title="Dismiss Unreadable / Invalid Case"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => {
                          setSelectedCase(c);
                          setIsCorrectionOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition shadow-lg shadow-indigo-600/25 active:scale-95"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Verify & Correct Plate
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={(p) => setPage(p)}
      />

      {/* Forensic Evidence Modal */}
      <EvidenceModal
        isOpen={isEvidenceOpen}
        onClose={() => setIsEvidenceOpen(false)}
        evidence={selectedCase?.evidence}
        title={`Forensic Decryption — Case ${selectedCase?.challanId}`}
      />

      {/* Plate Correction Modal */}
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
    </div>
  );
};

export default ManualQueue;
