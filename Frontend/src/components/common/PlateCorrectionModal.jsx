import React, { useState, useEffect } from 'react';
import { X, Edit3, CheckCircle, Save, AlertCircle, ShieldAlert, Image as ImageIcon } from 'lucide-react';
import HsrpPlate from './HsrpPlate';

const DEFAULT_FINES = {
  NO_HELMET: 1000,
  TRIPLE_RIDING: 2000,
  MULTIPLE_VIOLATIONS: 3000
};

export const PlateCorrectionModal = ({ isOpen, onClose, challan, onSaveCorrection }) => {
  const [plate, setPlate] = useState('');
  const [violationType, setViolationType] = useState('NO_HELMET');
  const [fineAmount, setFineAmount] = useState(1000);
  const [reason, setReason] = useState('');
  const [autoApprove, setAutoApprove] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showEvidencePreview, setShowEvidencePreview] = useState(true);

  useEffect(() => {
    if (challan) {
      setPlate(challan.verifiedPlate && !challan.verifiedPlate.includes('UNREADABLE') ? challan.verifiedPlate : '');
      const vType = challan.violationType || 'NO_HELMET';
      setViolationType(vType);
      setFineAmount(challan.fineAmount || DEFAULT_FINES[vType] || 1000);
      setReason('');
      setAutoApprove(challan.status !== 'APPROVED');
      setError('');
    }
  }, [challan]);

  if (!isOpen || !challan) return null;

  const handleViolationChange = (newType) => {
    setViolationType(newType);
    setFineAmount(DEFAULT_FINES[newType] || 1000);
  };

  const handleQuickReason = (text) => {
    setReason((prev) => (prev ? `${prev}; ${text}` : text));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const clean = plate.replace(/[\s\-_.]/g, '').toUpperCase();
    if (!clean || clean.length < 4 || clean.length > 12) {
      setError('Please enter a valid registration number (4 to 12 alphanumeric characters).');
      return;
    }

    if (!reason || reason.trim().length < 4) {
      setError('Please provide a valid explanation or evidence rationale for this correction.');
      return;
    }

    setLoading(true);
    try {
      await onSaveCorrection({
        correctedPlate: clean,
        correctedViolationType: violationType,
        fineAmount: Number(fineAmount) || DEFAULT_FINES[violationType] || 1000,
        reason: reason.trim(),
        autoApprove
      });
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to save correction.');
    } finally {
      setLoading(false);
    }
  };

  const evidenceUrl = challan.evidence?.fullFrameUrl || challan.evidence?.frameUrl;
  const plateCropUrl = challan.evidence?.plateCropUrl;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden my-auto max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-100">Review & Edit Challan Details</h3>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-cyan-950 text-cyan-400 border border-cyan-800">
                  {challan.status}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Case ID: <span className="font-mono text-cyan-400 font-bold">{challan.challanId}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Human-in-the-Loop AI Discretion Banner */}
        <div className="px-6 py-2.5 bg-amber-500/10 border-b border-amber-500/20 flex items-start gap-2.5 text-xs text-amber-300">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <p className="m-0 leading-relaxed">
            <strong>Human-in-the-Loop Override:</strong> High AI confidence (even 95%+) does not guarantee 100% accuracy in real-world conditions. Reviewing officers have full authority to modify vehicle plates, offense types, or fines based on photographic evidence.
          </p>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="flex items-center gap-2 p-3 text-xs bg-rose-950/60 border border-rose-500/40 text-rose-300 rounded-lg">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Visual Evidence Comparison Preview */}
          {(evidenceUrl || plateCropUrl) && (
            <div className="p-3.5 bg-slate-950/60 rounded-xl border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                <span className="flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" /> Forensic Evidence Snapshot
                </span>
                <button
                  type="button"
                  onClick={() => setShowEvidencePreview(!showEvidencePreview)}
                  className="text-[11px] text-cyan-400 hover:underline"
                >
                  {showEvidencePreview ? 'Hide Preview' : 'Show Preview'}
                </button>
              </div>

              {showEvidencePreview && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {evidenceUrl && (
                    <div className="rounded-lg overflow-hidden border border-slate-800 bg-black max-h-44 flex items-center justify-center">
                      <img
                        src={evidenceUrl}
                        alt="Violation Scene"
                        className="w-full h-auto max-h-44 object-contain"
                      />
                    </div>
                  )}
                  {plateCropUrl ? (
                    <div className="flex flex-col items-center justify-center p-2 rounded-lg border border-slate-800 bg-black">
                      <span className="text-[10px] text-slate-400 mb-1">Cropped Plate OCR Region</span>
                      <img
                        src={plateCropUrl}
                        alt="Plate Crop"
                        className="max-h-24 object-contain border border-slate-700 rounded"
                      />
                    </div>
                  ) : (
                    <div className="flex flex-col justify-center p-3 rounded-lg border border-slate-800 bg-slate-900/40 text-xs text-slate-400 space-y-1">
                      <div>Raw Detected: <strong className="font-mono text-slate-200">{challan.detectedPlate || 'N/A'}</strong></div>
                      <div>OCR Conf: <strong className="font-mono text-cyan-400">{Math.round((challan.ocrConfidence || 0) * 100)}%</strong></div>
                      <div>Model Conf: <strong className="font-mono text-emerald-400">{Math.round((challan.detectionConfidence || 0) * 100)}%</strong></div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* AI vs Human Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-950/40 rounded-xl border border-slate-800 text-xs">
            <div>
              <span className="text-slate-400 block mb-1">AI Detected Plate:</span>
              <HsrpPlate plateNumber={challan.detectedPlate} size="sm" />
              <div className="text-[11px] text-slate-400 mt-1">
                OCR Confidence: <span className="font-mono font-bold text-cyan-400">{Math.round((challan.ocrConfidence || 0) * 100)}%</span>
              </div>
            </div>
            <div>
              <span className="text-slate-400 block mb-1">Current Active Plate:</span>
              <HsrpPlate plateNumber={challan.verifiedPlate} size="sm" />
              <div className="text-[11px] text-slate-400 mt-1">
                Model Certainty: <span className="font-mono font-bold text-emerald-400">{Math.round((challan.detectionConfidence || 0) * 100)}%</span>
              </div>
            </div>
          </div>

          {/* Corrected Registration Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Verified Vehicle Registration Number (HSRP) *
            </label>
            <input
              type="text"
              value={plate}
              onChange={(e) => setPlate(e.target.value.toUpperCase())}
              placeholder="e.g. MP04ZD7116 or DL01AB1234"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 font-mono font-black text-sm tracking-widest placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
              required
            />
            <div className="mt-2 flex items-center gap-2">
              <span className="text-xs text-slate-400">Live Preview:</span>
              {plate ? <HsrpPlate plateNumber={plate} size="sm" /> : <span className="text-xs text-slate-500 italic">Enter plate above</span>}
            </div>
          </div>

          {/* Violation Classification & Fine Amount in 2 cols */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Violation Classification *
              </label>
              <select
                value={violationType}
                onChange={(e) => handleViolationChange(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-cyan-500"
              >
                <option value="NO_HELMET">No Helmet Offense (Sec 129 / 194D)</option>
                <option value="TRIPLE_RIDING">Triple Riding Offense (Sec 128 / 194C)</option>
                <option value="MULTIPLE_VIOLATIONS">Multiple Offenses (Combined)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Fine Amount (₹ INR) *
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={fineAmount}
                onChange={(e) => setFineAmount(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs font-mono font-bold focus:outline-none focus:border-cyan-500"
                required
              />
            </div>
          </div>

          {/* Mandatory Reason / Audit Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Correction Reason / Audit Explanation *
              </label>
              <span className="text-[10px] text-slate-400">Permanent Audit Log</span>
            </div>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Provide evidence rationale for this edit (e.g., character 8 was blurred by mud on plate; zoomed manual inspection confirms character as B)."
              rows={3}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs placeholder-slate-500 focus:outline-none focus:border-cyan-500 resize-none"
              required
            />
            {/* Quick Chips */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className="text-[10px] text-slate-500 py-0.5">Quick reasons:</span>
              {[
                'Blurred OCR corrected via visual inspection',
                'Character 8 vs B disambiguation',
                'Pillion rider helmet false negative',
                'Front light reflection on number plate',
                'Corrected offense type to Multiple'
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleQuickReason(chip)}
                  className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] transition border border-slate-700/60"
                >
                  + {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Option to Auto-Approve (only if not already approved) */}
          {challan.status !== 'APPROVED' && (
            <div className="flex items-center gap-2.5 p-3 bg-slate-950/40 rounded-xl border border-slate-800">
              <input
                type="checkbox"
                id="autoApproveCheck"
                checked={autoApprove}
                onChange={(e) => setAutoApprove(e.target.checked)}
                className="w-4 h-4 rounded text-cyan-600 focus:ring-cyan-500 bg-slate-900 border-slate-700"
              />
              <label htmlFor="autoApproveCheck" className="text-xs text-slate-300 select-none cursor-pointer">
                Directly approve and move to <strong>Final Approved Register</strong> upon saving
              </label>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-black bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 transition shadow-lg shadow-amber-500/20 disabled:opacity-50"
            >
              {loading ? (
                'Saving...'
              ) : autoApprove ? (
                <>
                  <CheckCircle className="w-4 h-4" /> Save & Approve Challan
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" /> Save Challan Edits
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PlateCorrectionModal;
