import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './components/layout/AppLayout';

import DashboardOverview from './pages/DashboardOverview';
import AutoDetectedChallans from './pages/AutoDetectedChallans';
import ManualQueue from './pages/ManualQueue';
import ApprovedChallans from './pages/ApprovedChallans';
import RejectedRecords from './pages/RejectedRecords';
import CaseDetail from './pages/CaseDetail';
import LiveMonitor from './pages/LiveMonitor';
import AnalyticsReports from './pages/AnalyticsReports';
import AuditLogs from './pages/AuditLogs';
import UserManagement from './pages/UserManagement';
import SystemSettings from './pages/SystemSettings';
import Login from './pages/Login';

// Protected Route Wrapper
const ProtectedRoute = ({ children, requiredRoles = [] }) => {
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#080c14] flex items-center justify-center text-cyan-400 text-sm font-medium">
        Loading RideWatch Security Context...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requiredRoles.length > 0 && !requiredRoles.includes(user?.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Login Route */}
          <Route path="/login" element={<Login />} />

          {/* Protected Enforcement Application */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardOverview />} />
            <Route path="auto-challans" element={<AutoDetectedChallans />} />
            <Route path="manual-queue" element={<ManualQueue />} />
            <Route path="approved-challans" element={<ApprovedChallans />} />
            <Route path="rejected-records" element={<RejectedRecords />} />
            <Route path="cases/:id" element={<CaseDetail />} />
            <Route path="live-monitor" element={<LiveMonitor />} />
            <Route path="analytics" element={<AnalyticsReports />} />
            <Route path="audit-logs" element={<AuditLogs />} />
            <Route
              path="user-management"
              element={
                <ProtectedRoute requiredRoles={['super_admin']}>
                  <UserManagement />
                </ProtectedRoute>
              }
            />
            <Route path="settings" element={<SystemSettings />} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
