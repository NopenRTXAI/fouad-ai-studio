'use client';

import { createContext, useCallback, useContext, useMemo, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { hasLocalLangChoice, useI18n } from './i18n';
import type { Lang, User } from './types';

interface AuthState {
  user: User | null;
  loading: boolean;
  setupRequired: boolean;
  refresh: () => Promise<{ user: User | null; setupRequired: boolean } | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function AuthSync() {
  const { user, loading } = useAuth();
  const { setLang } = useI18n();
  useEffect(() => {
    if (loading || !user?.prefs.lang) return;
    if (!hasLocalLangChoice()) setLang(user.prefs.lang as Lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user?.id]);
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const d = await api.get<{ user: User | null; setupRequired: boolean }>('/api/auth/me');
      setUser(d.user);
      setSetupRequired(d.setupRequired);
      setLoading(false);
      return d;
    } catch {
      setLoading(false);
      return null;
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await api.post('/api/auth/logout').catch(() => undefined);
    setUser(null);
    window.location.href = '/login';
  }, []);

  const value = useMemo(() => ({ user, loading, setupRequired, refresh, signOut }), [user, loading, setupRequired, refresh, signOut]);
  return (
    <AuthContext.Provider value={value}>
      <AuthSync />
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
