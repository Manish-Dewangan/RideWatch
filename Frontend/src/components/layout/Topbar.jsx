import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  Search,
  CheckCircle2,
  Volume2,
  VolumeX,
  Maximize2,
  Clock,
  Cpu,
  ChevronDown
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';

export const Topbar = ({ onMenuToggle }) => {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [dbStatus, setDbStatus] = useState({ mode: 'mongodb_atlas', connected: true });
  const [mlStatus, setMlStatus] = useState({ serviceOnline: true, latency: '12ms' });
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [showHealthMenu, setShowHealthMenu] = useState(false);
  const [showRoleMenu, setShowRoleMenu] = useState(false);

  const healthRef = useRef(null);
  const roleRef = useRef(null);

  // Live Clock (1 second interval)
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Poll system health
  useEffect(() => {
    const checkHealth = async () => {
      try {
        const start = Date.now();
        const res = await api.get('/api/health');
        const latency = `${Date.now() - start}ms`;
        if (res.data?.database) {
          setDbStatus(res.data.database);
        }
        setMlStatus(prev => ({ ...prev, latency }));
      } catch {
        setDbStatus({ mode: 'local_fallback', connected: false });
      }

      try {
        const mlRes = await api.get('/api/ml/status');
        if (mlRes.data) {
          setMlStatus(prev => ({ ...prev, serviceOnline: Boolean(mlRes.data.serviceOnline) }));
        }
      } catch {
        setMlStatus(prev => ({ ...prev, serviceOnline: false }));
      }
    };

    checkHealth();
    const pollTimer = setInterval(checkHealth, 30000);
    return () => clearInterval(pollTimer);
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (healthRef.current && !healthRef.current.contains(e.target)) {
        setShowHealthMenu(false);
      }
      if (roleRef.current && !roleRef.current.contains(e.target)) {
        setShowRoleMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard shortcut Ctrl+K to focus search
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        document.getElementById('global-search-input')?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/auto-challans?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Quick switch role for viva demo
  const handleQuickRoleSwitch = async (roleName, demoUser, demoPass) => {
    setShowRoleMenu(false);
    try {
      await login(demoUser, demoPass);
    } catch (e) {
      console.warn('Role switch demo failed:', e);
    }
  };

  // Play gentle synthesizer chime test
  const toggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    if (next) {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      } catch {}
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-slate-950/85 backdrop-blur-xl border-b border-slate-800/80 px-4 lg:px-8 flex items-center justify-between transition-all">
      {/* Left: Mobile Menu & Global Command Search */}
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <button
          onClick={onMenuToggle}
          className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent hover:border-slate-800 lg:hidden transition"
          aria-label="Open Navigation Menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <form onSubmit={handleSearch} className="relative flex-1 hidden sm:block max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            id="global-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Challan ID, License Plate (e.g. MP04ZD7116)..."
            className="w-full pl-9 pr-14 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/40 transition shadow-inner"
          />
          <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-400 font-mono">
            ⌘K
          </kbd>
        </form>
      </div>

      {/* Right Controls: Command Center HUD Telemetry */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Real-time IST & UTC Clock */}
        <div className="hidden xl:flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300 font-mono">
          <Clock className="w-3.5 h-3.5 text-cyan-400" />
          <span>
            {currentTime.toLocaleTimeString('en-IN', { hour12: false })} <span className="text-[10px] text-slate-500 font-sans">IST</span>
          </span>
        </div>

        {/* Audio Alerts Toggle Button */}
        <button
          onClick={toggleAudio}
          className={`p-2 rounded-xl border transition ${
            audioEnabled
              ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-400 shadow-sm shadow-cyan-500/20'
              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
          title={audioEnabled ? "Audible alert chimes enabled" : "Audible alerts muted (Click to enable)"}
        >
          {audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>

        {/* Fullscreen HUD Toggle */}
        <button
          onClick={handleToggleFullscreen}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition hidden sm:inline-flex"
          title="Toggle Fullscreen Surveillance Mode"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        {/* System Health Dropdown Indicator */}
        <div className="relative" ref={healthRef}>
          <button
            onClick={() => setShowHealthMenu(!showHealthMenu)}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-700 text-xs transition"
          >
            <span className={`w-2 h-2 rounded-full ${mlStatus.serviceOnline ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400'}`} />
            <span className="hidden sm:inline text-slate-300 font-semibold text-[11px]">
              {mlStatus.serviceOnline ? 'ITS Online' : 'Standby'}
            </span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {showHealthMenu && (
            <div className="absolute right-0 mt-2 w-72 p-3 bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl space-y-2.5 z-40 text-xs animate-fadeIn">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-cyan-400" /> System Telemetry
                </span>
                <span className="text-[10px] font-mono text-cyan-400">{mlStatus.latency}</span>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between items-center p-1.5 rounded bg-slate-950 border border-slate-850">
                  <span className="text-slate-400">Database Engine:</span>
                  <span className={`font-semibold ${dbStatus.connected ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {dbStatus.connected ? 'MongoDB Active' : 'Local Fallback'}
                  </span>
                </div>

                <div className="flex justify-between items-center p-1.5 rounded bg-slate-950 border border-slate-850">
                  <span className="text-slate-400">YOLOv8 Inference:</span>
                  <span className={`font-semibold ${mlStatus.serviceOnline ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {mlStatus.serviceOnline ? 'Port 5001 Active' : 'Standby'}
                  </span>
                </div>

                <div className="flex justify-between items-center p-1.5 rounded bg-slate-950 border border-slate-850">
                  <span className="text-slate-400">OCR Recognition:</span>
                  <span className="font-semibold text-emerald-400">CRNN + EasyOCR</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Demo Role Switcher Dropdown */}
        <div className="relative" ref={roleRef}>
          <button
            onClick={() => setShowRoleMenu(!showRoleMenu)}
            className="flex items-center gap-2 pl-2 sm:pl-3 border-l border-slate-800 hover:opacity-90 transition"
          >
            <div className="hidden md:block text-right">
              <p className="text-xs font-bold text-slate-200 leading-tight truncate max-w-[120px]">
                {user?.name || user?.username || 'Officer'}
              </p>
              <p className="text-[10px] text-cyan-400 font-mono capitalize">
                {user?.role ? user.role.replace('_', ' ') : 'Officer'}
              </p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center text-white font-bold text-xs uppercase shadow-md shadow-cyan-600/25 border border-cyan-400/30">
              {user?.username ? user.username[0] : 'U'}
            </div>
          </button>

          {showRoleMenu && (
            <div className="absolute right-0 mt-2 w-60 p-2.5 bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl space-y-1.5 z-40 text-xs animate-fadeIn">
              <div className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Quick Role Switcher (Viva Demo)
              </div>
              <button
                onClick={() => handleQuickRoleSwitch('super_admin', 'admin', 'Admin@123')}
                className={`w-full text-left p-2 rounded-xl transition flex items-center justify-between ${
                  user?.role === 'super_admin' ? 'bg-cyan-500/15 text-cyan-300 font-bold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div>
                  <div className="font-semibold">Super Admin</div>
                  <div className="text-[10px] text-slate-500">Full system & user access</div>
                </div>
                {user?.role === 'super_admin' && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />}
              </button>

              <button
                onClick={() => handleQuickRoleSwitch('reviewing_admin', 'reviewer', 'Review@123')}
                className={`w-full text-left p-2 rounded-xl transition flex items-center justify-between ${
                  user?.role === 'reviewing_admin' ? 'bg-emerald-500/15 text-emerald-300 font-bold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div>
                  <div className="font-semibold">Reviewing Officer</div>
                  <div className="text-[10px] text-slate-500">Verify, amend & approve</div>
                </div>
                {user?.role === 'reviewing_admin' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
              </button>

              <button
                onClick={() => handleQuickRoleSwitch('auditor', 'auditor', 'Audit@123')}
                className={`w-full text-left p-2 rounded-xl transition flex items-center justify-between ${
                  user?.role === 'auditor' ? 'bg-amber-500/15 text-amber-300 font-bold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div>
                  <div className="font-semibold">Compliance Auditor</div>
                  <div className="text-[10px] text-slate-500">Read-only ledger review</div>
                </div>
                {user?.role === 'auditor' && <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Topbar;
