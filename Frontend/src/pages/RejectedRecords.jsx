import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  FileX2,
  Search,
  Eye,
  Camera,
  RefreshCw
} from 'lucide-react';
import api from '../services/api';
import HsrpPlate from '../components/common/HsrpPlate';
import StatusBadge from '../components/common/StatusBadge';
import Pagination from '../components/common/Pagination';
import EvidenceModal from '../components/common/EvidenceModal';

export const RejectedRecords = () => {
  const [records, setRecords] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedCase, setSelectedCase] = useState(null);
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', page);
      params.set('limit', 12);
      if (search) params.set('search', search);

      const res = await api.get(`/api/challans/rejected?${params.toString()}`);
      if (res.data?.success) {
        setRecords(res.data.rejectedRecords || []);
        setTotal(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to fetch rejected records.');
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20">
              <FileX2 className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black tracking-tight text-slate-100 m-0">
              Rejected & Voided Records
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Archived log of dismissed detections, non-violating trajectories, and Super Admin revoked challans.
          </p>
        </div>

        <button
          onClick={fetchRecords}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition"
          title="Refresh Archive"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="p-3 text-xs bg-rose-950/70 border border-rose-500/40 text-rose-300 rounded-xl font-medium">
          {error}
        </div>
      )}

      {/* Search */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-lg">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search rejected plate, Case ID, or rejection reason keyword..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">Case ID</th>
                <th className="py-3 px-4">Vehicle Plate</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Regulatory Justification / Reason</th>
                <th className="py-3 px-4">Adjudicating Officer</th>
                <th className="py-3 px-4">Evidence</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan="7" className="text-center py-14 text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-rose-400" />
                    Loading archived records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan="7" className="text-center py-14 text-slate-500">
                    No rejected or voided records found.
                  </td>
                </tr>
              ) : (
                records.map((c) => (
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
                      <StatusBadge status={c.status} size="xs" />
                    </td>
                    <td className="py-3 px-4 max-w-sm">
                      <p className="text-slate-300 text-xs italic line-clamp-2">
                        "{c.reviewInfo?.reason || 'No specific explanation recorded.'}"
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-200">
                        {c.reviewInfo?.reviewedBy || 'Officer'}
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
                        <Camera className="w-3.5 h-3.5 text-cyan-400" /> Proof
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to={`/cases/${c.challanId}`}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition inline-flex"
                        title="View Full Audit History"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Link>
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

      <EvidenceModal
        isOpen={isEvidenceOpen}
        onClose={() => setIsEvidenceOpen(false)}
        evidence={selectedCase?.evidence}
        title={`Archived Evidence — Case ${selectedCase?.challanId}`}
      />
    </div>
  );
};

export default RejectedRecords;
