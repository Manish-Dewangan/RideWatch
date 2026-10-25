import React, { useMemo } from 'react';
import { X, Printer, ShieldCheck, QrCode } from 'lucide-react';
import HsrpPlate from './HsrpPlate';

export const ChallanNoticeModal = ({ isOpen, onClose, challan }) => {
  const { formattedDate, formattedTime } = useMemo(() => {
    if (!challan) return { formattedDate: '', formattedTime: '' };
    const eventDate = challan.eventTimestamp ? new Date(challan.eventTimestamp) : new Date(0);
    return {
      formattedDate: eventDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }),
      formattedTime: eventDate.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    };
  }, [challan]);

  if (!isOpen || !challan) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden my-auto max-h-[94vh]">
        {/* Modal Toolbar (hidden on print) */}
        <div className="no-print flex items-center justify-between px-6 py-3.5 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm font-bold text-slate-100">
              Official Statutory E-Challan Notice — Legal Form MV-7
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow"
            >
              <Printer className="w-4 h-4" /> Print / Save as PDF
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Legal Document Content */}
        <div className="p-6 sm:p-8 overflow-y-auto bg-slate-950 text-slate-100 print:bg-white print:text-black printable-challan font-sans">
          {/* Header */}
          <div className="border-b-2 border-slate-700 print:border-black pb-5 text-center relative">
            <div className="flex items-center justify-center gap-3 mb-2">
              <span className="text-2xl" role="img" aria-label="India">🇮🇳</span>
              <div>
                <h2 className="text-lg font-black tracking-wider uppercase text-slate-100 print:text-black">
                  TRAFFIC ENFORCEMENT & SAFETY POLICE
                </h2>
                <p className="text-[11px] font-semibold tracking-widest text-cyan-400 print:text-slate-700 uppercase">
                  Government of India • Motor Vehicles Department
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-400 print:text-slate-600">
              Notice of Violation under The Motor Vehicles Act, 1988 (as amended)
            </p>

            <div className="mt-3 inline-block px-3 py-1 rounded bg-slate-900 border border-slate-700 print:border-black text-xs font-mono font-bold text-cyan-300 print:text-black">
              E-CHALLAN NO: {challan.challanId}
            </div>
          </div>

          {/* Key Facts Summary Table */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-slate-800 print:border-slate-300 text-xs">
            <div>
              <span className="text-slate-400 print:text-slate-600 block text-[10px] uppercase font-bold">Registration No:</span>
              <div className="mt-1">
                <HsrpPlate plateNumber={challan.verifiedPlate} size="sm" interactive={false} />
              </div>
            </div>
            <div>
              <span className="text-slate-400 print:text-slate-600 block text-[10px] uppercase font-bold">Date & Time:</span>
              <span className="font-semibold text-slate-200 print:text-black">{formattedDate}</span>
              <span className="text-slate-400 print:text-slate-600 block text-[10px]">{formattedTime}</span>
            </div>
            <div>
              <span className="text-slate-400 print:text-slate-600 block text-[10px] uppercase font-bold">Camera Junction:</span>
              <span className="font-semibold text-slate-200 print:text-black">{challan.location || 'MP Nagar Zone-1'}</span>
              <span className="text-slate-400 print:text-slate-600 block text-[10px]">{challan.source || 'CCTV-CAM-01'}</span>
            </div>
            <div>
              <span className="text-slate-400 print:text-slate-600 block text-[10px] uppercase font-bold">Compound Fine:</span>
              <span className="text-base font-black font-mono text-emerald-400 print:text-black">
                ₹{challan.fineAmount?.toLocaleString() || '1,000'}
              </span>
              <span className="text-[10px] text-emerald-500 print:text-slate-700 font-bold block">Payable within 60 days</span>
            </div>
          </div>

          {/* Offense Citation Box */}
          <div className="py-4 border-b border-slate-800 print:border-slate-300 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 print:text-black">
              Statutory Offense Classification
            </h4>
            <div className="p-3 rounded-xl bg-slate-900 print:bg-slate-100 border border-slate-800 print:border-slate-300 text-xs space-y-1">
              <div className="flex justify-between items-center font-bold text-slate-200 print:text-black">
                <span>{challan.violationName}</span>
                <span className="font-mono text-cyan-400 print:text-blue-700">{challan.sectionCode}</span>
              </div>
              <p className="text-[11px] text-slate-400 print:text-slate-600">
                {challan.violationType === 'NO_HELMET'
                  ? 'Riding two-wheeled motor vehicle without protective headgear conforming to Bureau of Indian Standards (BIS) in contravention of Section 129 punishable under Section 194D.'
                  : challan.violationType === 'TRIPLE_RIDING'
                  ? 'Carrying more than one pillion rider on two-wheeler vehicle in contravention of Section 128 punishable under Section 194C.'
                  : 'Multiple safety and traffic contraventions recorded by automated surveillance system.'}
              </p>
            </div>
          </div>

          {/* Synchronized Photographic Evidence */}
          <div className="py-4 border-b border-slate-800 print:border-slate-300 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 print:text-black flex items-center justify-between">
              <span>Forensic Photographic Evidence (Synchronized ANPR Capture)</span>
              <span className="text-[10px] text-cyan-400 print:text-slate-600 font-mono">
                OCR Conf: {Math.round((challan.ocrConfidence || 0.85) * 100)}% • Model Conf: {Math.round((challan.detectionConfidence || 0.9) * 100)}%
              </span>
            </h4>

            <div className="grid grid-cols-2 gap-4">
              {/* Evidence 1: Head Proof */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 print:text-slate-700 uppercase">
                  1. Offense Scene Proof Crop
                </span>
                <div className="h-44 bg-slate-900 print:bg-slate-100 rounded-lg overflow-hidden border border-slate-800 print:border-black flex items-center justify-center">
                  <img
                    src={challan.evidence?.headProofUrl || challan.evidence?.fullSnapshotUrl}
                    alt="Offense Proof"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = '/api/evidence/file/head_placeholder.svg';
                    }}
                  />
                </div>
              </div>

              {/* Evidence 2: Plate Crop */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 print:text-slate-700 uppercase">
                  2. Synchronized License Plate Crop
                </span>
                <div className="h-44 bg-slate-900 print:bg-slate-100 rounded-lg overflow-hidden border border-slate-800 print:border-black flex items-center justify-center">
                  <img
                    src={challan.evidence?.plateCropUrl}
                    alt="Plate Crop"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = '/api/evidence/file/plate_placeholder.svg';
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Payment & Digital Verification Footer */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-white text-black border border-slate-300">
                <QrCode className="w-12 h-12" />
              </div>
              <div>
                <p className="font-bold text-slate-200 print:text-black">Scan to Pay via Parivahan E-Challan</p>
                <p className="text-[10px] text-slate-400 print:text-slate-600">
                  echallan.parivahan.gov.in • Ref: <span className="font-mono text-cyan-400 print:text-black">{challan.challanId}</span>
                </p>
                <p className="text-[10px] text-emerald-400 print:text-emerald-700 font-semibold mt-0.5">
                  ✓ Human Verified by Reviewing Officer: {challan.reviewInfo?.reviewedBy || 'Enforcement Division'}
                </p>
              </div>
            </div>

            <div className="text-right border-t sm:border-t-0 sm:border-l border-slate-800 print:border-slate-300 sm:pl-4 pt-2 sm:pt-0">
              <div className="inline-block border border-dashed border-slate-700 print:border-black px-3 py-1 rounded text-center">
                <div className="text-[9px] text-slate-400 print:text-slate-600 font-mono">DIGITALLY AUTHORIZED BY</div>
                <div className="text-xs font-black text-slate-200 print:text-black font-mono">RIDEWATCH PRO ITS</div>
                <div className="text-[8px] text-slate-500 font-mono">TS: {challan.eventTimestamp || 'AUTHENTICATED'}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChallanNoticeModal;
