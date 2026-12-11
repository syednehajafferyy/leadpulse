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
import { authApi } from '../api/auth.api';
import { apiClient } from '../api/client';
import type { ApiClientError } from '../api/errors';
import type {
  AuthSessionDto,
  LoginInput,
  PublicUserDto,
  RegisterInput,
  WorkspaceDto,
} from '../types/api';

export interface AuthContextValue {
  readonly user: PublicUserDto | null;
  readonly workspace: WorkspaceDto | null;
  readonly isAuthenticated: boolean;
  readonly isBootstrapping: boolean;
  readonly sessionExpiredReason: string | null;
  login(input: LoginInput): Promise<AuthSessionDto>;
  register(input: RegisterInput): Promise<AuthSessionDto>;
  logout(): Promise<void>;
  refreshProfile(): Promise<void>;
  syncWorkspace(workspace: WorkspaceDto): void;
  updateCredits(remainingCredits: number): void;
  clearSessionExpiredReason(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  readonly children: ReactNode;
  readonly initialUser?: PublicUserDto | null;
  readonly initialWorkspace?: WorkspaceDto | null;
  readonly skipBootstrap?: boolean;
}

export function AuthProvider({
  children,
  initialUser = null,
  initialWorkspace = null,
  skipBootstrap = false,
}: AuthProviderProps): React.JSX.Element {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<PublicUserDto | null>(initialUser);
  const [workspace, setWorkspace] = useState<WorkspaceDto | null>(initialWorkspace);
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(!skipBootstrap);
  const [sessionExpiredReason, setSessionExpiredReason] = useState<string | null>(null);

  const hasAuthenticatedOnceRef = useRef<boolean>(initialUser !== null);
  const bootstrapPromiseRef = useRef<Promise<AuthSessionDto> | null>(null);

  const applySession = useCallback((session: AuthSessionDto) => {
    hasAuthenticatedOnceRef.current = true;
    setUser(session.user);
    setWorkspace(session.workspace);
    setSessionExpiredReason(null);
  }, []);

  const clearLocalSession = useCallback(
    (reason?: string) => {
      apiClient.clearAccessToken();
      setUser(null);
      setWorkspace(null);
      queryClient.clear();
      if (reason) {
        setSessionExpiredReason(reason);
      }
    },
    [queryClient],
  );

  useEffect(() => {
    apiClient.setCallbacks({
      onSessionRefreshed: (session: AuthSessionDto) => {
        applySession(session);
      },
      onSessionExpired: (error: ApiClientError) => {
        const shouldNotify = hasAuthenticatedOnceRef.current;
        hasAuthenticatedOnceRef.current = false;
        const message =
          error.code === 'TOKEN_REUSE_DETECTED'
            ? 'Your session was revoked for security reasons. Please sign in again.'
            : 'Your session has expired. Please sign in again.';
        clearLocalSession(shouldNotify ? message : undefined);
      },
    });

    return () => {
      apiClient.setCallbacks({});
    };
  }, [applySession, clearLocalSession]);

  useEffect(() => {
    if (skipBootstrap) {
      return;
    }

    if (bootstrapPromiseRef.current === null) {
      bootstrapPromiseRef.current = authApi.refresh();
    }

    let active = true;
    void bootstrapPromiseRef.current
      .then((session) => {
        if (!active) return;
        applySession(session);
      })
      .catch(() => {
        if (!active) return;
        // Normal unauthenticated visitor on initial page load — stay logged out quietly.
        apiClient.clearAccessToken();
        setUser(null);
        setWorkspace(null);
      })
      .finally(() => {
        if (active) {
          setIsBootstrapping(false);
        }
      });

    return () => {
      active = false;
    };
  }, [applySession, skipBootstrap]);

  const login = useCallback(
    async (input: LoginInput): Promise<AuthSessionDto> => {
      const session = await authApi.login(input);
      queryClient.clear();
      applySession(session);
      return session;
    },
    [applySession, queryClient],
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<AuthSessionDto> => {
      const session = await authApi.register(input);
      queryClient.clear();
      applySession(session);
      return session;
    },
    [applySession, queryClient],
  );

  const logout = useCallback(async (): Promise<void> => {
    hasAuthenticatedOnceRef.current = false;
    try {
      await authApi.logout();
    } finally {
      clearLocalSession();
      setSessionExpiredReason(null);
    }
  }, [clearLocalSession]);

  const refreshProfile = useCallback(async (): Promise<void> => {
    const me = await authApi.getMe();
    setUser(me.user);
    setWorkspace(me.workspace);
  }, []);

  const syncWorkspace = useCallback((nextWorkspace: WorkspaceDto) => {
    setWorkspace(nextWorkspace);
  }, []);

  const updateCredits = useCallback((remainingCredits: number) => {
    setWorkspace((prev) => (prev ? { ...prev, auditCredits: remainingCredits } : prev));
  }, []);

  const clearSessionExpiredReason = useCallback(() => {
    setSessionExpiredReason(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      workspace,
      isAuthenticated: user !== null && workspace !== null,
      isBootstrapping,
      sessionExpiredReason,
      login,
      register,
      logout,
      refreshProfile,
      syncWorkspace,
      updateCredits,
      clearSessionExpiredReason,
    }),
    [
      user,
      workspace,
      isBootstrapping,
      sessionExpiredReason,
      login,
      register,
      logout,
      refreshProfile,
      syncWorkspace,
      updateCredits,
      clearSessionExpiredReason,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
