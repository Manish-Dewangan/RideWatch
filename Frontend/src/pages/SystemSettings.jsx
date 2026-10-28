import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings,
  Sliders,
  ShieldCheck,
  Save,
  RefreshCw,
  AlertCircle,
  Sparkles,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import HsrpPlate from '../components/common/HsrpPlate';

export const SystemSettings = () => {
  const { hasRole } = useAuth();
  const [settings, setSettings] = useState({
    ocrConfidenceThreshold: 0.40,
    detectionConfidenceThreshold: 0.40,
    autoFlagUnreadable: true,
    plateRegexPattern: '^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$',
    jurisdictionCode: 'IN',
    soundAlerts: true,
    activeCameraSource: '0',
    enforceHelmetRule: true,
    enforceTripleRidingRule: true
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Interactive Live Regex Plate Validator Sandbox
  const [testPlate, setTestPlate] = useState('MP04ZD7116');

  const isSuperAdmin = hasRole('super_admin');

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/settings');
      if (res.data?.success && res.data.settings) {
        setSettings(res.data.settings);
      }
    } catch {
      setError('Failed to fetch system configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSaving(true);
    setError('');
    try {
      const res = await api.put('/api/settings', settings);
      if (res.data?.success) {
        setSuccessMsg('System configuration and confidence thresholds updated.');
        setTimeout(() => setSuccessMsg(''), 4000);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  // Check test plate against active regex
  let isTestPlateValid = false;
  try {
    const reg = new RegExp(settings.plateRegexPattern);
    isTestPlateValid = reg.test(testPlate.trim().toUpperCase());
  } catch {
    isTestPlateValid = false;
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin" />
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest font-mono">
          Loading Configuration Parameters...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
            <Settings className="w-5 h-5" />
          </span>
          <h1 className="text-2xl font-black tracking-tight text-slate-100 m-0">
            System & Confidence Settings
          </h1>
        </div>
        <p className="text-xs text-slate-400 mt-1">
          Tune automated adjudication gates, ANPR OCR sensitivity, RTO regex syntax, and device inputs.
        </p>
      </div>

      {successMsg && (
        <div className="p-3 text-xs bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 rounded-xl font-medium animate-fadeIn">
          ✓ {successMsg}
        </div>
      )}

      {error && (
        <div className="p-3 text-xs bg-rose-950/70 border border-rose-500/40 text-rose-300 rounded-xl font-medium">
          ⚠️ {error}
        </div>
      )}

      {!isSuperAdmin && (
        <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Read-only notice: Only authorized Super Administrators can modify system thresholds.</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Confidence Thresholds */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5 shadow-xl">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-slate-100">Automated Adjudication Gates</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            {/* OCR Threshold */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="font-semibold text-slate-300">
                  OCR Engine Confidence Threshold
                </label>
                <span className="font-mono text-cyan-400 font-bold">
                  {Math.round(settings.ocrConfidenceThreshold * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.10"
                max="0.95"
                step="0.05"
                disabled={!isSuperAdmin}
                value={settings.ocrConfidenceThreshold}
                onChange={(e) => setSettings({ ...settings, ocrConfidenceThreshold: parseFloat(e.target.value) })}
                className="w-full h-2 bg-slate-950 rounded-lg appearance-none cursor-pointer accent-cyan-400 disabled:opacity-50"
              />
              <p className="text-[11px] text-slate-500">
                Plates reading below this confidence are automatically diverted to the Manual Verification Queue.
              </p>
            </div>

            {/* Model Detection Threshold */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="font-semibold text-slate-300">
                  YOLOv8 Detection Confidence Threshold
                </label>
                <span className="font-mono text-cyan-400 font-bold">
                  {Math.round(settings.detectionConfidenceThreshold * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.10"
                max="0.95"
                step="0.05"
                disabled={!isSuperAdmin}
                value={settings.detectionConfidenceThreshold}
                onChange={(e) => setSettings({ ...settings, detectionConfidenceThreshold: parseFloat(e.target.value) })}
                className="w-full h-2 bg-slate-950 rounded-lg appearance-none cursor-pointer accent-cyan-400 disabled:opacity-50"
              />
              <p className="text-[11px] text-slate-500">
                Minimum bounding box confidence required to latch violation tracks.
              </p>
            </div>
          </div>
        </div>

        {/* Regulatory Syntax & Rules */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5 shadow-xl">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-slate-100">Jurisdiction & RTO Syntax Matching</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Target Jurisdiction Country</label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={settings.jurisdictionCode}
                onChange={(e) => setSettings({ ...settings, jurisdictionCode: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Indian HSRP RegEx Pattern</label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={settings.plateRegexPattern}
                onChange={(e) => setSettings({ ...settings, plateRegexPattern: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 font-mono text-xs"
              />
            </div>
          </div>

          {/* Interactive Live Regex Tester Sandbox */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> Live RTO Regex Validator Sandbox
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1 ${
                isTestPlateValid
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
              }`}>
                {isTestPlateValid ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                {isTestPlateValid ? 'VALID RTO FORMAT' : 'INVALID PATTERN'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3">
              <input
                type="text"
                value={testPlate}
                onChange={(e) => setTestPlate(e.target.value.toUpperCase())}
                placeholder="Test a plate e.g. MP04ZD7116"
                className="w-full sm:flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 font-mono text-xs font-bold uppercase tracking-wider"
              />
              <div className="shrink-0">
                <HsrpPlate plateNumber={testPlate} size="sm" interactive={false} />
              </div>
            </div>
            <p className="text-[10px] text-slate-500">
              Validates standard Indian state vehicle formats e.g. MP 04 ZD 7116, DL 01 AB 1234, MH 12 CD 5678.
            </p>
          </div>

          <div className="flex flex-col gap-3 text-xs pt-2">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isSuperAdmin}
                checked={settings.autoFlagUnreadable}
                onChange={(e) => setSettings({ ...settings, autoFlagUnreadable: e.target.checked })}
                className="w-4 h-4 rounded text-cyan-600 bg-slate-950 border-slate-700"
              />
              <span className="text-slate-300">
                Automatically route unreadable / distorted number plates to Manual Queue
              </span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isSuperAdmin}
                checked={settings.soundAlerts}
                onChange={(e) => setSettings({ ...settings, soundAlerts: e.target.checked })}
                className="w-4 h-4 rounded text-cyan-600 bg-slate-950 border-slate-700"
              />
              <span className="text-slate-300">
                Enable audible chime upon confirmed violation detection
              </span>
            </label>
          </div>
        </div>

        {/* Submit */}
        {isSuperAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition shadow-lg shadow-cyan-500/20 disabled:opacity-40"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Changes...' : 'Save Parameters'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default SystemSettings;
