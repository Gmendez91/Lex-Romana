import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiFetch, setInMemoryAuthToken } from '../lib/api';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  needsSuperadminClaim: boolean;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (fullName: string, email: string, password: string) => Promise<User>;
  claimSuperadmin: (fullName: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSuperadminClaim, setNeedsSuperadminClaim] = useState(false);

  const refreshUser = useCallback(async () => {
    try {
      const [meRes, bootRes] = await Promise.all([
        apiFetch<{ user: User | null }>('/api/auth/me'),
        apiFetch<{ needsSuperadminClaim: boolean }>('/api/auth/bootstrap-status'),
      ]);
      setUser(meRes.user);
      setNeedsSuperadminClaim(bootRes.needsSuperadminClaim);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setInMemoryAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(
    async (fullName: string, email: string, password: string) => {
      const res = await apiFetch<{ user: User; token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password }),
      });
      setInMemoryAuthToken(res.token);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const claimSuperadmin = useCallback(
    async (fullName: string, email: string, password: string) => {
      const res = await apiFetch<{ user: User; token: string }>(
        '/api/auth/claim-superadmin',
        {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password }),
        }
      );
      setInMemoryAuthToken(res.token);
      setUser(res.user);
      setNeedsSuperadminClaim(false);
      return res.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setInMemoryAuthToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        needsSuperadminClaim,
        refreshUser,
        login,
        register,
        claimSuperadmin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider.');
  }
  return ctx;
}
