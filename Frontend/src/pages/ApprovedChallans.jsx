import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  FileCheck2,
  Search,
  Eye,
  Camera,
  RefreshCw,
  Ban,
  FileSpreadsheet,
  Edit3,
  ShieldAlert,
  Printer
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import HsrpPlate from '../components/common/HsrpPlate';
import Pagination from '../components/common/Pagination';
import EvidenceModal from '../components/common/EvidenceModal';
import RejectionModal from '../components/common/RejectionModal';
import PlateCorrectionModal from '../components/common/PlateCorrectionModal';
import ChallanNoticeModal from '../components/common/ChallanNoticeModal';

export const ApprovedChallans = () => {
  const { hasRole } = useAuth();
  const [challans, setChallans] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [violationType, setViolationType] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Modals
  const [selectedCase, setSelectedCase] = useState(null);
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);
  const [isVoidOpen, setIsVoidOpen] = useState(false);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const [isNoticeOpen, setIsNoticeOpen] = useState(false);

  const isReviewer = hasRole('super_admin', 'reviewing_admin');
  const isSuperAdmin = hasRole('super_admin');

  const fetchApproved = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', page);
      params.set('limit', 12);
      if (search) params.set('search', search);
      if (violationType) params.set('violationType', violationType);

      const res = await api.get(`/api/challans/approved?${params.toString()}`);
      if (res.data?.success) {
        setChallans(res.data.approvedChallans || []);
        setTotal(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load approved challan register.');
    } finally {
      setLoading(false);
    }
  }, [page, search, violationType]);

  useEffect(() => {
    fetchApproved();
  }, [fetchApproved]);

  const handleSaveCorrection = async (data) => {
    if (!selectedCase) return;
    await api.post(`/api/challans/${selectedCase.challanId}/correct-plate`, data);
    setSuccessMsg(`Approved Challan ${selectedCase.challanId} record amended with audit trail.`);
    setTimeout(() => setSuccessMsg(''), 4000);
    fetchApproved();
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const response = await api.get('/api/challans/export/csv', { responseType: 'blob' });
      const blob = new Blob([response.data], { type: 'text/csv' });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.setAttribute('download', `approved_challans_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setSuccessMsg('Approved Challans register exported successfully.');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch {
      setError('Failed to export CSV report.');
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmVoid = async (reason) => {
    if (!selectedCase) return;
    await api.post(`/api/challans/${selectedCase.challanId}/void`, { reason });
    setSuccessMsg(`Approved Challan ${selectedCase.challanId} officially revoked/voided.`);
    setTimeout(() => setSuccessMsg(''), 4000);
    fetchApproved();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <FileCheck2 className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black tracking-tight text-slate-100 m-0">
              Final Approved Challans Register
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Official statutory repository of officer-verified traffic violation challans enforceable under the Motor Vehicles Act.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleExportCSV}
            disabled={exporting || total === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200 hover:text-white hover:bg-slate-800 transition disabled:opacity-40"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            {exporting ? 'Exporting...' : 'Export Verified CSV'}
          </button>
          <button
            onClick={fetchApproved}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition"
            title="Refresh Register"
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

      {/* Human-in-the-Loop Discretion Notice */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent border border-amber-500/30 flex items-start sm:items-center justify-between gap-3 text-xs text-amber-200">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 shrink-0 text-amber-400" />
          <span>
            <strong>Post-Approval Correction Authority:</strong> Even after approval, reviewing officers can click <strong>Edit</strong> on any challan to correct number plates, adjust fines, or update records with an automatic audit trail.
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-wrap items-center gap-3 shadow-lg">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search verified plate, Challan ID..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition"
          />
        </div>

        <div className="w-48">
          <select
            value={violationType}
            onChange={(e) => { setViolationType(e.target.value); setPage(1); }}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 transition"
          >
            <option value="">All Offense Types</option>
            <option value="NO_HELMET">No Helmet (₹1,000)</option>
            <option value="TRIPLE_RIDING">Triple Riding (₹2,000)</option>
            <option value="MULTIPLE_VIOLATIONS">Multiple Offenses</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">Challan ID</th>
                <th className="py-3 px-4">Verified Plate</th>
                <th className="py-3 px-4">Offense</th>
                <th className="py-3 px-4">Statutory Fine</th>
                <th className="py-3 px-4">Approved At</th>
                <th className="py-3 px-4">Reviewing Officer</th>
                <th className="py-3 px-4">Evidence</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan="8" className="text-center py-14 text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-400" />
                    Loading final approved records...
                  </td>
                </tr>
              ) : challans.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-14 text-slate-500">
                    No approved challan records found matching query.
                  </td>
                </tr>
              ) : (
                challans.map((c) => (
                  <tr key={c._id || c.challanId} className="hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4 font-mono font-bold text-cyan-400">
                      <Link to={`/cases/${c.challanId}`} className="hover:underline">
                        {c.challanId}
                      </Link>
                    </td>
                    <td className="py-3 px-4">
                      <HsrpPlate plateNumber={c.verifiedPlate} size="sm" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-200">{c.violationName}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{c.sectionCode}</div>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-400">
                      ₹{c.fineAmount?.toLocaleString() || '1,000'}
                    </td>
                    <td className="py-3 px-4 text-slate-300 font-mono">
                      {c.reviewInfo?.reviewedAt ? new Date(c.reviewInfo.reviewedAt).toLocaleString() : 'N/A'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-200">
                        {c.reviewInfo?.reviewedBy || 'Reviewing Officer'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        onClick={() => {
                          setSelectedCase(c);
                          setIsEvidenceOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium transition"
                      >
                        <Camera className="w-3.5 h-3.5 text-cyan-400" /> View
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => {
                            setSelectedCase(c);
                            setIsNoticeOpen(true);
                          }}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                          title="Print Legal E-Challan Notice"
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

                        {isReviewer && (
                          <button
                            onClick={() => {
                              setSelectedCase(c);
                              setIsCorrectionOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-bold transition shadow-sm"
                            title="Edit / Correct Plate, Offense, Fine"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                        )}

                        {isSuperAdmin && (
                          <button
                            onClick={() => {
                              setSelectedCase(c);
                              setIsVoidOpen(true);
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/50 text-slate-400 hover:text-rose-400 border border-slate-700 hover:border-rose-500/30 transition"
                            title="Super Admin Void / Revocation"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={total}
          onPageChange={(p) => setPage(p)}
        />
      </div>

      {/* Evidence Modal */}
      <EvidenceModal
        isOpen={isEvidenceOpen}
        onClose={() => setIsEvidenceOpen(false)}
        evidence={selectedCase?.evidence}
        title={`Verified Evidence Proof — Case ${selectedCase?.challanId}`}
      />

      {/* Edit / Plate Correction Modal */}
      <PlateCorrectionModal
        isOpen={isCorrectionOpen}
        onClose={() => setIsCorrectionOpen(false)}
        challan={selectedCase}
        onSaveCorrection={handleSaveCorrection}
      />

      {/* Super Admin Void Modal */}
      <RejectionModal
        isOpen={isVoidOpen}
        onClose={() => setIsVoidOpen(false)}
        challan={selectedCase}
        actionType="void"
        onConfirm={handleConfirmVoid}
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

export default ApprovedChallans;
