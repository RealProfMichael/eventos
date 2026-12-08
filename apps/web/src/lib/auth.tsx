import {
  LoginResponseSchema,
  type BootstrapAdminRequest,
  type RegisterRequest,
  type Role,
  type User,
} from '@eventos/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, tokenStorage } from './api';

/** Důvod, proč uživatel skončil na přihlášení. Ruční odhlášení důvod nenastavuje. */
export type AuthNotice = 'expired';

interface AuthState {
  user: User | null;
  loading: boolean;
  notice: AuthNotice | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterRequest) => Promise<void>;
  createFirstAdmin: (input: BootstrapAdminRequest) => Promise<void>;
  logout: () => void;
  hasRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

function sameUser(a: User, b: User) {
  return a.id === b.id && a.role === b.role && a.email === b.email && a.name === b.name;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState<AuthNotice | null>(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef(user);
  userRef.current = user;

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

  const signIn = useCallback(
    async (
      path: '/auth/login' | '/auth/register',
      input: { email: string; password: string; name?: string },
    ) => {
      const res = LoginResponseSchema.parse(await api.post(path, input));
      await queryClient.cancelQueries();
      queryClient.clear();
      tokenStorage.set(res.accessToken);
      setNotice(null);
      setUser(res.user);
    },
    [queryClient],
  );
  const login = useCallback(
    (email: string, password: string) => signIn('/auth/login', { email, password }),
    [signIn],
  );
  const register = useCallback((input: RegisterRequest) => signIn('/auth/register', input), [signIn]);
  const createFirstAdmin = useCallback(
    async (input: RegisterRequest) => {
      const res = LoginResponseSchema.parse(await api.post('/auth/bootstrap-admin', input));
      await queryClient.cancelQueries();
      queryClient.clear();
      tokenStorage.set(res.accessToken);
      setNotice(null);
      setUser(res.user);
    },
    [queryClient],
  );

  const endSession = useCallback(
    (reason: AuthNotice | null) => {
      tokenStorage.clear();
      setUser(null);
      setNotice(reason);
      void queryClient.cancelQueries();
      queryClient.clear();
    },
    [queryClient],
  );

  const logout = useCallback(() => endSession(null), [endSession]);

  useEffect(() => {
    const onUnauthorized = () => endSession('expired');
    window.addEventListener('eventos:unauthorized', onUnauthorized);
    return () => window.removeEventListener('eventos:unauthorized', onUnauthorized);
  }, [endSession]);

  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) return;
    let active = true;

    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      const token = tokenStorage.get();
      const current = userRef.current;
      if (!token || !current) return;

      void api
        .get<User>('/auth/me')
        .then(async (next) => {
          if (!active || tokenStorage.get() !== token || !userRef.current) return;
          if (userRef.current.id !== next.id || userRef.current.role !== next.role) {
            await queryClient.cancelQueries();
            queryClient.clear();
          }
          if (!active || tokenStorage.get() !== token) return;
          setUser((latest) => (latest && !sameUser(latest, next) ? next : latest));
        })
        .catch(() => {
          // 401 obslouží posluchač eventos:unauthorized (odhlášení s důvodem expired).
        });
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [signedIn, queryClient]);

  const hasRole = useCallback(
    (...roles: Role[]) => !!user && (user.role === 'ADMIN' || roles.includes(user.role)),
    [user],
  );

  const value = useMemo(
    () => ({ user, loading, notice, login, register, createFirstAdmin, logout, hasRole }),
    [user, loading, notice, login, register, createFirstAdmin, logout, hasRole],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth musí být uvnitř <AuthProvider>');
  return ctx;
}
