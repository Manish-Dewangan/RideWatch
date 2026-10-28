import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  Edit3,
  Camera,
  History,
  AlertTriangle,
  ZoomIn,
  RefreshCw,
  Printer,
  ShieldCheck,
  ShieldAlert,
  Scale
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/common/StatusBadge';
import HsrpPlate from '../components/common/HsrpPlate';
import ConfidenceMeter from '../components/common/ConfidenceMeter';
import PlateCorrectionModal from '../components/common/PlateCorrectionModal';
import RejectionModal from '../components/common/RejectionModal';
import EvidenceModal from '../components/common/EvidenceModal';
import ChallanNoticeModal from '../components/common/ChallanNoticeModal';

export const CaseDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();

  const [challan, setChallan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Forensic image inspection filters
  const [plateFilter, setPlateFilter] = useState('normal'); // 'normal' | 'contrast' | 'invert'

  // Modals
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const [isRejectOpen, setIsRejectOpen] = useState(false);
  const [isNoticeOpen, setIsNoticeOpen] = useState(false);

  const fetchCase = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/api/challans/${id}`);
      if (res.data?.success) {
        setChallan(res.data.challan);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load case details.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchCase();
  }, [fetchCase]);

  const handleApprove = async () => {
    if (!challan) return;
    if (challan.verifiedPlate.includes('UNREADABLE')) {
      setIsCorrectionOpen(true);
      return;
    }

    try {
      await api.post(`/api/challans/${challan.challanId}/approve`, {
        reason: 'Officer verified evidence and confirmed vehicle registration.'
      });
      setSuccessMsg(`Challan ${challan.challanId} officially approved!`);
      setTimeout(() => setSuccessMsg(''), 4000);
      fetchCase();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to approve case.');
    }
  };

  const handleSaveCorrection = async (data) => {
    await api.post(`/api/challans/${challan.challanId}/correct-plate`, data);
    setSuccessMsg('Registration corrected and recorded in history ledger.');
    setTimeout(() => setSuccessMsg(''), 4000);
    fetchCase();
  };

  const handleConfirmRejection = async (reason) => {
    await api.post(`/api/challans/${challan.challanId}/reject`, { reason });
    setSuccessMsg(`Case ${challan.challanId} rejected with reason: ${reason}`);
    setTimeout(() => setSuccessMsg(''), 4000);
    fetchCase();
  };

  const isReviewer = hasRole('super_admin', 'reviewing_admin');

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin" />
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest font-mono">
          Loading Forensic Case Dossier...
        </p>
      </div>
    );
  }

  if (!challan) {
    return (
      <div className="p-12 text-center rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto" />
        <h3 className="text-lg font-bold text-slate-200">Case Record Not Found</h3>
        <p className="text-xs text-slate-400">The requested Challan ID does not exist or may have been purged.</p>
        <button
          onClick={() => navigate('/auto-challans')}
          className="px-4 py-2 rounded-xl bg-slate-800 text-cyan-400 text-xs font-semibold hover:bg-slate-700 transition"
        >
          Return to Auto Challans
        </button>
      </div>
    );
  }

  let filterClass = '';
  if (plateFilter === 'contrast') filterClass = 'filter-contrast-boost';
  if (plateFilter === 'invert') filterClass = 'filter-invert';

  return (
    <div className="space-y-6">
      {/* Back button & Action Row */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-xl font-mono font-black text-cyan-400">{challan.challanId}</span>
              <StatusBadge status={challan.status} />
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Incident Registered:{' '}
              {challan.eventTimestamp ? new Date(challan.eventTimestamp).toLocaleString() : 'N/A'}
            </p>
          </div>
        </div>

        {/* Action Controls for Reviewing Officers */}
        <div className="flex items-center flex-wrap gap-2">
          {/* Print Official Notice Button */}
          <button
            onClick={() => setIsNoticeOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:text-white hover:bg-slate-800 text-xs font-bold transition shadow"
          >
            <Printer className="w-4 h-4 text-emerald-400" /> Print Official Notice
          </button>

          {isReviewer && (
            <>
              {challan.status !== 'VOIDED' && (
                <button
                  onClick={() => setIsCorrectionOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold transition shadow-sm"
                >
                  <Edit3 className="w-4 h-4" /> Edit / Amend Case
                </button>
              )}

              {challan.status !== 'APPROVED' && challan.status !== 'VOIDED' && challan.status !== 'REJECTED' && (
                <>
                  <button
                    onClick={() => setIsRejectOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-rose-500/30 text-rose-400 hover:bg-rose-950/40 text-xs font-bold transition"
                  >
                    <XCircle className="w-4 h-4" /> Reject Case
                  </button>
                  <button
                    onClick={handleApprove}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow-lg shadow-emerald-500/20 active:scale-95"
                  >
                    <CheckCircle className="w-4 h-4" /> Approve Challan
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Human-in-the-Loop Discretion Notice */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent border border-amber-500/30 flex items-start sm:items-center gap-3 text-xs text-amber-200">
        <ShieldAlert className="w-5 h-5 shrink-0 text-amber-400" />
        <span>
          <strong>Officer Statutory Authority:</strong> AI computer vision flags potential contraventions, but legal adjudication rests entirely with sworn enforcement officers. You may verify evidence photos, correct plate characters, reclassify violations, or revoke erroneous detections at any time.
        </span>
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

      {/* Main Grid: Left Evidence & Right Case Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Forensic Synchronized Evidence Panel (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Camera className="w-4 h-4 text-cyan-400" />
                  Forensic Synchronized Evidence
                </h3>
                <p className="text-[11px] text-slate-400">Captured camera video frame and synchronized license plate crop</p>
              </div>
              <button
                onClick={() => setIsEvidenceOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-cyan-400 text-xs font-semibold hover:bg-slate-700 transition"
              >
                <ZoomIn className="w-3.5 h-3.5" /> High-Res Zoom
              </button>
            </div>

            {/* Images Grid: Offense proof crop + Plate crop */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Offense proof */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  1. Bare Head / Occupancy Proof
                </span>
                <div
                  onClick={() => setIsEvidenceOpen(true)}
                  className="h-60 bg-black rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center cursor-pointer group relative"
                >
                  <img
                    src={challan.evidence?.headProofUrl || challan.evidence?.fullSnapshotUrl}
                    alt="Offense Proof"
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = '/api/evidence/file/head_placeholder.svg';
                    }}
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                    <span className="px-3 py-1 rounded-lg bg-slate-900/90 text-cyan-400 text-xs font-semibold">
                      Click to Inspect
                    </span>
                  </div>
                </div>
              </div>

              {/* Number plate crop with Decryption Filters */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    2. Plate Crop
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setPlateFilter(f => f === 'contrast' ? 'normal' : 'contrast')}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition ${
                        plateFilter === 'contrast' ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500' : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      Contrast
                    </button>
                    <button
                      onClick={() => setPlateFilter(f => f === 'invert' ? 'normal' : 'invert')}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition ${
                        plateFilter === 'invert' ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500' : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      Invert
                    </button>
                  </div>
                </div>

                <div
                  onClick={() => setIsEvidenceOpen(true)}
                  className="h-60 bg-black rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center cursor-pointer group relative"
                >
                  <img
                    src={challan.evidence?.plateCropUrl}
                    alt="Plate Crop"
                    className={`w-full h-full object-cover group-hover:scale-105 transition duration-300 ${filterClass}`}
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = '/api/evidence/file/plate_placeholder.svg';
                    }}
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                    <span className="px-3 py-1 rounded-lg bg-slate-900/90 text-cyan-400 text-xs font-semibold">
                      Click to Inspect
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Audit History Timeline */}
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <History className="w-4 h-4 text-cyan-400" />
              Plate Correction & Adjudication Trail
            </h3>

            {challan.correctionHistory && challan.correctionHistory.length > 0 ? (
              <div className="space-y-3">
                {challan.correctionHistory.map((h, i) => (
                  <div key={i} className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="line-through text-slate-500 font-mono">{h.originalPlate}</span>
                        <span>→</span>
                        <HsrpPlate plateNumber={h.correctedPlate} size="sm" />
                      </div>
                      <span className="text-slate-400 font-mono">
                        {h.timestamp ? new Date(h.timestamp).toLocaleString() : ''}
                      </span>
                    </div>
                    <p className="text-slate-300 italic">"{h.reason}"</p>
                    <p className="text-[10px] text-slate-400 font-semibold">
                      Officer: <span className="text-cyan-400 font-mono">{h.correctedBy}</span>
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic py-2">
                No manual amendments recorded. Plate conforms directly to AI ANPR inference.
              </p>
            )}
          </div>
        </div>

        {/* Right Column: Case Metadata & Legal Assessment (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Statutory Violation Assessment */}
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-100 border-b border-slate-800 pb-2 flex items-center gap-2">
              <Scale className="w-4 h-4 text-cyan-400" />
              Statutory Violation Assessment
            </h3>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Current Verified Plate:</span>
                <HsrpPlate plateNumber={challan.verifiedPlate} size="md" />
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Original AI OCR Read:</span>
                <span className="font-mono text-slate-300 font-semibold">{challan.detectedPlate}</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Offense Classification:</span>
                <span className="font-bold text-slate-100">{challan.violationName}</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Legal Section:</span>
                <span className="font-mono text-cyan-400 font-semibold">{challan.sectionCode}</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Statutory Fine:</span>
                <span className="font-mono font-black text-emerald-400 text-sm">
                  ₹{challan.fineAmount?.toLocaleString() || '1,000'}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Surveillance Source:</span>
                <span className="text-slate-200">{challan.source}</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Location Tag:</span>
                <span className="text-slate-200">{challan.location}</span>
              </div>
            </div>

            {/* Confidence Gauges */}
            <div className="pt-3 border-t border-slate-800 space-y-3">
              <ConfidenceMeter value={challan.ocrConfidence} label="Optical Character Recognition (OCR) Engine" />
              <ConfidenceMeter value={challan.detectionConfidence} label="YOLOv8 Violation Detector Model" />
            </div>
          </div>

          {/* Adjudication Outcome Status */}
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Adjudication Review Log
            </h3>
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Review Outcome:</span>
                <StatusBadge status={challan.status} />
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Reviewing Officer:</span>
                <span className="font-semibold text-slate-200">
                  {challan.reviewInfo?.reviewedBy || 'Pending Review'}
                </span>
              </div>
              {challan.reviewInfo?.reason && (
                <div className="pt-2 border-t border-slate-800">
                  <span className="text-slate-400 block mb-1">Officer Notes:</span>
                  <p className="text-slate-300 italic">"{challan.reviewInfo.reason}"</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Forensic Evidence Modal */}
      <EvidenceModal
        isOpen={isEvidenceOpen}
        onClose={() => setIsEvidenceOpen(false)}
        evidence={challan.evidence}
        title={`Forensic Case Inspection — ${challan.challanId}`}
      />

      {/* Plate Correction Modal */}
      <PlateCorrectionModal
        isOpen={isCorrectionOpen}
        onClose={() => setIsCorrectionOpen(false)}
        challan={challan}
        onSaveCorrection={handleSaveCorrection}
      />

      {/* Rejection Modal */}
      <RejectionModal
        isOpen={isRejectOpen}
        onClose={() => setIsRejectOpen(false)}
        challan={challan}
        actionType="reject"
        onConfirm={handleConfirmRejection}
      />

      {/* Official Legal E-Challan Notice Modal */}
      <ChallanNoticeModal
        isOpen={isNoticeOpen}
        onClose={() => setIsNoticeOpen(false)}
        challan={challan}
      />
    </div>
  );
};

export default CaseDetail;
