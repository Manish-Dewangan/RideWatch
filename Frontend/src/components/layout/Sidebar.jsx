import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Camera,
  AlertOctagon,
  FileCheck2,
  FileX2,
  Video,
  BarChart3,
  ShieldAlert,
  Users,
  Settings,
  LogOut,
  ShieldCheck,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';

export const Sidebar = ({ isOpen, onClose, isCollapsed, onToggleCollapse }) => {
  const { user, logout, hasRole } = useAuth();
  const [counts, setCounts] = useState({ pendingReview: 0, manualQueue: 0 });

  useEffect(() => {
    // Fetch quick summary badges
    const fetchBadges = async () => {
      try {
        const res = await api.get('/api/analytics/dashboard-summary');
        if (res.data?.success && res.data.summary) {
          setCounts({
            pendingReview: res.data.summary.pendingReviews || 0,
            manualQueue: res.data.summary.manualQueueCount || 0
          });
        }
      } catch {}
    };

    fetchBadges();
    const interval = setInterval(fetchBadges, 30000);
    return () => clearInterval(interval);
  }, []);

  const navItems = [
    { to: '/', label: 'Dashboard Overview', icon: LayoutDashboard },
    {
      to: '/auto-challans',
      label: 'Auto-Detected Challans',
      icon: Camera,
      badge: counts.pendingReview > 0 ? counts.pendingReview : null,
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30'
    },
    {
      to: '/manual-queue',
      label: 'Manual Verification Queue',
      icon: AlertOctagon,
      badge: counts.manualQueue > 0 ? counts.manualQueue : null,
      badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30'
    },
    { to: '/approved-challans', label: 'Final Approved Challans', icon: FileCheck2 },
    { to: '/rejected-records', label: 'Rejected / Void Records', icon: FileX2 },
    {
      to: '/live-monitor',
      label: 'Live CCTV & Video Hub',
      icon: Video,
      badge: 'LIVE',
      badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30'
    },
    { to: '/analytics', label: 'Analytics & Reports', icon: BarChart3 },
    { to: '/audit-logs', label: 'Audit Logs & Ledger', icon: ShieldAlert },
    ...(hasRole('super_admin') ? [{ to: '/user-management', label: 'User & Role Management', icon: Users }] : []),
    { to: '/settings', label: 'System Settings', icon: Settings }
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden animate-fadeIn"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 bg-[#030712] border-r border-slate-800/90 flex flex-col transition-all duration-300 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${isCollapsed ? 'lg:w-20' : 'lg:w-72'} w-72`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80 bg-slate-950/70">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-slate-950 shadow-lg shadow-cyan-500/20 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            {!isCollapsed && (
              <div className="truncate animate-fadeIn">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black tracking-wider text-slate-100">RIDEWATCH</span>
                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 font-mono">
                    PRO ITS
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 font-medium">Smart Traffic Enforcement</p>
              </div>
            )}
          </div>

          {/* Desktop Collapse Toggle */}
          <button
            onClick={onToggleCollapse}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent hover:border-slate-800 transition"
            title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Live Surveillance Status Banner */}
        {!isCollapsed && (
          <div className="px-4 py-2.5 bg-gradient-to-r from-cyan-950/40 via-blue-950/20 to-transparent border-b border-slate-850 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 live-badge-dot" />
              <span className="text-slate-300 font-semibold">AI Surveillance Engine</span>
            </div>
            <span className="text-[10px] font-mono text-cyan-400 font-bold">ARMED</span>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                title={isCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center ${isCollapsed ? 'justify-center px-2 py-3' : 'justify-between px-3 py-2.5'} rounded-xl text-xs font-semibold transition-all duration-200 group ${
                    isActive
                      ? 'bg-gradient-to-r from-cyan-500/15 via-blue-500/10 to-transparent text-cyan-300 border border-cyan-500/30 shadow-sm shadow-cyan-500/5'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/80 border border-transparent'
                  }`
                }
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0 transition group-hover:scale-110" />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                </div>

                {!isCollapsed && item.badge && (
                  <span
                    className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                      item.badgeColor || 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* User Card & Officer Badge */}
        <div className="p-3 border-t border-slate-800/80 bg-slate-950/70">
          <div className={`flex items-center ${isCollapsed ? 'justify-center p-1.5' : 'gap-3 p-2.5'} rounded-xl bg-slate-900/90 border border-slate-800`}>
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-600 to-indigo-700 flex items-center justify-center text-white font-black text-xs uppercase border border-cyan-400/30 shadow shrink-0">
              {user?.username ? user.username.slice(0, 2) : 'EN'}
            </div>

            {!isCollapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-slate-200 truncate">{user?.name || user?.username || 'Officer'}</p>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="font-mono text-cyan-400 font-semibold">{user?.badgeId || 'ENF-OFFICER'}</span>
                  <span>•</span>
                  <span className="capitalize truncate">{user?.role ? user.role.replace('_', ' ') : 'Reviewer'}</span>
                </div>
              </div>
            )}

            {!isCollapsed && (
              <button
                onClick={logout}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
