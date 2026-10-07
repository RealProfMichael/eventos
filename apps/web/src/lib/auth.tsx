import type { LoginResponse, Role, User } from '@eventos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, tokenStorage } from './api';

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hasRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const initialToken = tokenStorage.get();
    let active = true;
    if (!initialToken) {
      setLoading(false);
      return;
    }
    api
      .get<User>('/auth/me')
      .then((result) => {
        if (active && tokenStorage.get() === initialToken) setUser(result);
      })
      .catch(() => {
        if (active && tokenStorage.get() === initialToken) tokenStorage.clear();
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<LoginResponse>('/auth/login', { email, password });
      await queryClient.cancelQueries();
      queryClient.clear();
      tokenStorage.set(res.accessToken);
      setUser(res.user);
    },
    [queryClient],
  );

  const logout = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
    void queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    const expired = () => logout();
    window.addEventListener('eventos:unauthorized', expired);
    return () => window.removeEventListener('eventos:unauthorized', expired);
  }, [logout]);

  const hasRole = useCallback(
    (...roles: Role[]) => !!user && (user.role === 'ADMIN' || roles.includes(user.role)),
    [user],
  );

  const value = useMemo(
    () => ({ user, loading, login, logout, hasRole }),
    [user, loading, login, logout, hasRole],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth musí být uvnitř <AuthProvider>');
  return ctx;
}
