import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getToken, setToken } from '../lib/api';
import { SystemStatus, User, UserRole } from '../lib/types';

interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  role: 'patient' | 'doctor';
  // Optional patient fields
  date_of_birth?: string;
  sex?: string;
  blood_group?: string;
  phone?: string;
  location?: string;
  // Optional doctor fields
  specialization?: string;
  clinic_name?: string;
  license_reference?: string;
  bio?: string;
  years_experience?: number;
  consultation_fee_label?: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  systemStatus: SystemStatus | null;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  roleHomePath: (role?: UserRole) => string;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function roleHomePath(role?: UserRole): string {
  if (role === 'doctor') return '/doctor/dashboard';
  if (role === 'admin') return '/admin/dashboard';
  return '/patient/dashboard';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const status = await apiRequest<SystemStatus>('/health');
      setSystemStatus(status);
    } catch {
      // Backend might be temporarily unreachable
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiRequest<User>('/auth/me');
      setUser(me);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    void refreshUser();
  }, [fetchStatus, refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ access_token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const res = await apiRequest<{ access_token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: payload,
    });
    setToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, systemStatus, login, register, logout, refreshUser, roleHomePath }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
