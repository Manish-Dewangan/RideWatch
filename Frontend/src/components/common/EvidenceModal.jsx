import React, { useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, ExternalLink, Image as ImageIcon } from 'lucide-react';

export const EvidenceModal = ({ isOpen, onClose, evidence, title = 'Case Evidence Viewer' }) => {
  const [activeTab, setActiveTab] = useState('headProof'); // 'headProof' | 'plateCrop' | 'full'
  const [zoomLevel, setZoomLevel] = useState(1);

  if (!isOpen) return null;

  const headUrl = evidence?.headProofUrl || '';
  const plateUrl = evidence?.plateCropUrl || '';
  const fullUrl = evidence?.fullSnapshotUrl || headUrl;

  const currentImage = activeTab === 'headProof' ? headUrl : activeTab === 'plateCrop' ? plateUrl : fullUrl;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">{title}</h3>
              <p className="text-xs text-slate-400">Forensic High-Resolution Evidence Triangulation</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher & Zoom Controls */}
        <div className="flex items-center justify-between px-6 py-2.5 bg-slate-900/90 border-b border-slate-800 text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={() => { setActiveTab('headProof'); setZoomLevel(1); }}
              className={`px-3 py-1.5 rounded-lg font-medium transition ${activeTab === 'headProof' ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-300 hover:bg-slate-800'}`}
            >
              1. Bare Head / Offense Crop
            </button>
            <button
              onClick={() => { setActiveTab('plateCrop'); setZoomLevel(1); }}
              className={`px-3 py-1.5 rounded-lg font-medium transition ${activeTab === 'plateCrop' ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-300 hover:bg-slate-800'}`}
            >
              2. Number Plate Crop
            </button>
            <button
              onClick={() => { setActiveTab('full'); setZoomLevel(1); }}
              className={`px-3 py-1.5 rounded-lg font-medium transition ${activeTab === 'full' ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-300 hover:bg-slate-800'}`}
            >
              3. Full Frame Snapshot
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setZoomLevel(z => Math.max(0.5, z - 0.25))}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-mono text-slate-400 min-w-10 text-center">{Math.round(zoomLevel * 100)}%</span>
            <button
              onClick={() => setZoomLevel(z => Math.min(3, z + 0.25))}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoomLevel(1)}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              title="Reset Zoom"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            {currentImage && (
              <a
                href={currentImage}
                target="_blank"
                rel="noreferrer"
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-400 transition"
                title="Open in new tab"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>

        {/* Image Preview Canvas */}
        <div className="relative flex-1 p-6 flex items-center justify-center overflow-auto bg-slate-950/90 min-h-[380px]">
          {currentImage ? (
            <img
              src={currentImage}
              alt="Evidence Asset"
              className="max-w-full max-h-[60vh] object-contain transition-transform duration-200 rounded-lg shadow-xl"
              style={{ transform: `scale(${zoomLevel})` }}
              onError={(e) => {
                e.target.onerror = null;
                e.target.src = '/api/evidence/file/placeholder.svg';
              }}
            />
          ) : (
            <div className="text-center text-slate-500 py-12">
              <ImageIcon className="w-12 h-12 mx-auto mb-2 opacity-40" />
              <p>No image asset available for this evidence slot.</p>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-xs text-slate-400">
          <span>Storage Provider: <strong className="text-slate-200 uppercase">{evidence?.storageProvider || 'Local Storage'}</strong></span>
          <span>Asset Reference: <code className="text-cyan-400">{currentImage ? currentImage.split('/').pop() : 'N/A'}</code></span>
        </div>
      </div>
    </div>
  );
};

export default EvidenceModal;
