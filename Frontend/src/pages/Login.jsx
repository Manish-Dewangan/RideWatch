import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Video,
  Cpu,
  Activity,
  CheckCircle2,
  Sparkles,
  Fingerprint
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Login = () => {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [identifier, setIdentifier] = useState('admin');
  const [password, setPassword] = useState('Admin@123');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [authStage, setAuthStage] = useState(''); // 'verifying', 'biometric', 'success'

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError('');
    setAuthStage('verifying credentials...');

    try {
      await login(identifier, password);
      setAuthStage('access granted. launching command center...');
      setTimeout(() => {
        navigate('/');
      }, 500);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Authentication rejected. Verify credentials.');
      setAuthStage('');
    } finally {
      setLoading(false);
    }
  };


  const handleQuickLogin = async (user, pass) => {
    setIdentifier(user);
    setPassword(pass);
    setLoading(true);
    setError('');
    setAuthStage(`authenticating as ${user}...`);

    try {
      await login(user, pass);
      setAuthStage('clearance verified. redirecting...');
      setTimeout(() => {
        navigate('/');
      }, 500);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Quick login failed.');
      setAuthStage('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 flex items-center justify-center p-4 sm:p-6 lg:p-8 relative overflow-hidden">
      {/* Background ambient neon fields */}
      <div className="absolute top-0 left-1/4 w-[600px] h-[600px] bg-cyan-500/10 blur-[150px] pointer-events-none rounded-full" />
      <div className="absolute bottom-0 right-1/4 w-[600px] h-[600px] bg-indigo-600/10 blur-[150px] pointer-events-none rounded-full" />
      <div className="absolute top-1/2 right-10 w-[400px] h-[400px] bg-emerald-500/5 blur-[120px] pointer-events-none rounded-full" />

      {/* Main Dual-Pane Command Console Container */}
      <div className="relative w-full max-w-5xl rounded-3xl bg-slate-900/80 border border-slate-800 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] backdrop-blur-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px]">
        
        {/* LEFT PANE: ITS Command Briefing & Telemetry Showcase (5 cols) */}
        <div className="lg:col-span-5 bg-gradient-to-b from-slate-950 via-slate-900/95 to-slate-950 p-6 sm:p-8 border-b lg:border-b-0 lg:border-r border-slate-800/80 flex flex-col justify-between relative overflow-hidden">
          {/* Subtle radar scan grid in background */}
          <div className="absolute -right-20 -bottom-20 w-80 h-80 rounded-full border border-cyan-500/10 pointer-events-none flex items-center justify-center">
            <div className="w-60 h-60 rounded-full border border-cyan-500/15" />
            <div className="w-40 h-40 rounded-full border border-cyan-500/20" />
            <div className="absolute inset-0 bg-gradient-to-tr from-cyan-500/10 to-transparent rounded-full radar-sweep" />
          </div>

          <div className="relative z-10 space-y-6">
            {/* Government & System Header */}
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-mono font-bold tracking-wider mb-3">
                <span className="w-2 h-2 rounded-full bg-cyan-400 live-badge-dot" />
                MORTH • SMART TRAFFIC SURVEILLANCE
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white m-0">
                RideWatch <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-400">Pro ITS</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Centralized Autonomous Traffic Violation Detection, High Security Registration Plate (HSRP) Recognition & Statutory E-Challan Adjudication Portal.
              </p>
            </div>

            {/* Live Telemetry Cards */}
            <div className="space-y-3 pt-2">
              <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
                    <Video className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400 font-medium">Camera Nodes Active</div>
                    <div className="text-sm font-black font-mono text-slate-100">4 Metropolitan Junctions</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono">
                  1080p 30FPS
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/30">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400 font-medium">Neural Vision Engine</div>
                    <div className="text-sm font-black font-mono text-slate-100">YOLOv8x + EasyOCR</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 font-mono">
                  98.4% Acc
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400 font-medium">Legal Compliance</div>
                    <div className="text-sm font-black font-mono text-slate-100">MV Act Sec 128 / 129</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono">
                  ENFORCEABLE
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Security Clearance Notice */}
          <div className="relative z-10 pt-6 mt-6 border-t border-slate-800/80 text-[10px] text-slate-400 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-300">Protected Government IT Asset</span>
              <p className="text-slate-400 mt-0.5">
                Authorized law enforcement personnel only. Access logged under Section 43 of Information Technology Act 2000.
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT PANE: Officer Access Terminal (7 cols) */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between relative bg-gradient-to-tr from-slate-950/80 via-slate-900/60 to-slate-950/80">
          
          <div className="space-y-6">
            {/* Header Badge */}
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono font-bold tracking-widest text-cyan-400 uppercase">
                  Secure Officer Access Gateway
                </span>
                <h3 className="text-xl sm:text-2xl font-black text-slate-100 mt-0.5">
                  Sign In to Terminal
                </h3>
              </div>
              <div className="p-2.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 shadow-lg shadow-cyan-500/10">
                <Fingerprint className="w-6 h-6" />
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div className="p-3.5 text-xs bg-rose-950/80 border border-rose-500/50 text-rose-300 rounded-xl font-medium flex items-center gap-2.5 animate-fadeIn">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            {/* Auth Progress Message */}
            {authStage && (
              <div className="p-3 text-xs bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 rounded-xl font-mono flex items-center gap-2 animate-pulse">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                <span>{authStage}</span>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1.5 uppercase tracking-wider text-[11px]">
                  Officer Username / Official ID
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Enter username (e.g. admin)"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-950/80 border border-slate-700/80 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono text-xs transition shadow-inner"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-slate-300 font-semibold uppercase tracking-wider text-[11px]">
                    Security Passcode
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">256-Bit SSL Encrypted</span>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter security passcode"
                    className="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-950/80 border border-slate-700/80 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono text-xs transition shadow-inner"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl font-bold text-xs bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 transition shadow-lg shadow-cyan-500/25 flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 mt-2"
              >
                {loading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>Verifying Credentials...</span>
                  </>
                ) : (
                  <>
                    <span>Authenticate & Access Dashboard</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Quick 1-Click Viva Demo Logins */}
            <div className="pt-4 border-t border-slate-800">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  Viva Demo Quick Login Roles:
                </span>
                <span className="text-[10px] text-cyan-400 font-mono font-medium">1-Click Sign In</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleQuickLogin('admin', 'Admin@123')}
                  className="p-2.5 rounded-xl bg-slate-950/70 hover:bg-cyan-950/40 border border-slate-800 hover:border-cyan-500/50 text-left transition group"
                >
                  <div className="text-[11px] font-bold text-slate-200 group-hover:text-cyan-300 flex items-center justify-between">
                    <span>Super Admin</span>
                    <span className="text-[9px] px-1 rounded bg-cyan-500/20 text-cyan-300 font-mono">L3</span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                    admin / Admin@123
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleQuickLogin('reviewer', 'Review@123')}
                  className="p-2.5 rounded-xl bg-slate-950/70 hover:bg-emerald-950/40 border border-slate-800 hover:border-emerald-500/50 text-left transition group"
                >
                  <div className="text-[11px] font-bold text-slate-200 group-hover:text-emerald-300 flex items-center justify-between">
                    <span>Review Officer</span>
                    <span className="text-[9px] px-1 rounded bg-emerald-500/20 text-emerald-300 font-mono">L2</span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                    reviewer / Review@123
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleQuickLogin('auditor', 'Audit@123')}
                  className="p-2.5 rounded-xl bg-slate-950/70 hover:bg-indigo-950/40 border border-slate-800 hover:border-indigo-500/50 text-left transition group"
                >
                  <div className="text-[11px] font-bold text-slate-200 group-hover:text-indigo-300 flex items-center justify-between">
                    <span>Audit Officer</span>
                    <span className="text-[9px] px-1 rounded bg-indigo-500/20 text-indigo-300 font-mono">L1</span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                    auditor / Audit@123
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Footer System Version */}
          <div className="pt-4 text-center sm:text-left flex items-center justify-between text-[10px] text-slate-400 font-mono">
            <span>RideWatch Pro ITS v2.4 (Production Release)</span>
            <span className="text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> System Nominal
            </span>
          </div>

        </div>

      </div>
    </div>
  );
};

export default Login;
