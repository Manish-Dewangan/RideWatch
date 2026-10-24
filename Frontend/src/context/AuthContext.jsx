import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Restore session from localStorage
    const savedToken = localStorage.getItem('ridewatch_token');
    const savedUser = localStorage.getItem('ridewatch_user');

    if (savedToken && savedUser) {
      try {
        setToken(savedToken);
        setUser(JSON.parse(savedUser));
      } catch {
        localStorage.removeItem('ridewatch_token');
        localStorage.removeItem('ridewatch_user');
      }
    }
    setLoading(false);
  }, []);

  const login = async (identifier, password) => {
    const res = await api.post('/api/auth/login', { identifier, password });
    if (res.data && res.data.success) {
      const { token: newToken, user: userData } = res.data;
      setToken(newToken);
      setUser(userData);
      localStorage.setItem('ridewatch_token', newToken);
      localStorage.setItem('ridewatch_user', JSON.stringify(userData));
      return userData;
    }
    throw new Error(res.data.error || 'Login failed');
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('ridewatch_token');
    localStorage.removeItem('ridewatch_user');
    window.location.href = '/login';
  };

  const hasRole = (...allowedRoles) => {
    if (!user) return false;
    return allowedRoles.includes(user.role);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, hasRole, isAuthenticated: Boolean(user) }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
