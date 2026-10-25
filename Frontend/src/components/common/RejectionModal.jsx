import React, { useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';

export const RejectionModal = ({ isOpen, onClose, challan, actionType = 'reject', onConfirm }) => {
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !challan) return null;

  const isVoid = actionType === 'void';
  const title = isVoid ? 'Void Approved Challan Record' : 'Reject Violation Case';
  const buttonText = isVoid ? 'Confirm Record Revocation' : 'Confirm Case Rejection';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reason || reason.trim().length < 5) {
      setError('A substantive explanation (minimum 5 characters) is required for administrative audit logging.');
      return;
    }

    setLoading(true);
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Operation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/30">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">{title}</h3>
              <p className="text-xs text-slate-400">Case ID: <span className="font-mono text-cyan-400">{challan.challanId}</span></p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs bg-rose-950/60 border border-rose-500/40 text-rose-300 rounded-lg">
              {error}
            </div>
          )}

          <p className="text-xs text-slate-300 leading-relaxed">
            {isVoid
              ? 'Voiding an approved challan will permanently revoke the penalty and flag the record as VOIDED in the immutable audit ledger.'
              : 'Rejecting this case will remove it from active review and flag it as REJECTED. A formal reason is mandatory for regulatory accountability.'}
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Mandatory Regulatory Reason *
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., False positive helmet detection; rider wearing compliant headwear or duplicate frame."
              rows={3}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs placeholder-slate-500 focus:outline-none focus:border-rose-500 resize-none"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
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
              className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition shadow-lg shadow-rose-600/20 disabled:opacity-50"
            >
              {loading ? 'Processing...' : buttonText}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RejectionModal;
