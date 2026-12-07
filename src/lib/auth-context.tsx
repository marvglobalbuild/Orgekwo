import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { AuthSession, UserRole } from "@/services/contracts";

const DEMO_SESSION_STORAGE_KEY = "orgekwo_presentation_demo_session";
const PUBLIC_STATIC_PATHS = new Set(["/", "/start", "/contact", "/privacy", "/terms"]);

let authDepsPromise: Promise<{
  isSupabaseConfigured: typeof import("@/lib/supabase")["isSupabaseConfigured"];
  authService: typeof import("@/services")["authService"];
}> | null = null;

function loadAuthDependencies() {
  if (!authDepsPromise) {
    authDepsPromise = Promise.all([
      import("@/lib/supabase"),
      import("@/services"),
    ]).then(([supabaseMod, servicesMod]) => ({
      isSupabaseConfigured: supabaseMod.isSupabaseConfigured,
      authService: servicesMod.authService,
    }));
  }
  return authDepsPromise;
}

function hasPotentialBrowserAuthState(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const hash = window.location.hash || "";
    const search = window.location.search || "";
    if (
      hash.includes("access_token=") ||
      hash.includes("type=recovery") ||
      search.includes("code=")
    ) {
      return true;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith("sb-") && k.endsWith("-auth-token")) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export interface AuthContextValue {
  /** False until initial browser session check completes (guarantees identical SSR + first client paint). */
  initialized: boolean;
  loading: boolean;
  configured: boolean;
  session: AuthSession | null;
  error: string | null;
  recoveryMode: boolean;
  hasRole: (role: UserRole) => boolean;
  refreshSession: () => Promise<AuthSession | null>;
  signOut: () => Promise<void>;
  setSessionDirect: (session: AuthSession | null) => void;
  enterPresentationDemo: () => AuthSession;
  clearRecoveryMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  pathname,
}: {
  children: ReactNode;
  pathname?: string;
}) {
  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const seqRef = useRef(0);

  const shouldDeferSupabaseRuntime = Boolean(
    pathname && PUBLIC_STATIC_PATHS.has(pathname) && !hasPotentialBrowserAuthState(),
  );

  const refreshSession = useCallback(async (): Promise<AuthSession | null> => {
    const seq = ++seqRef.current;

    if (typeof window !== "undefined") {
      try {
        const demoRaw = window.sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
        if (demoRaw) {
          const parsed = JSON.parse(demoRaw) as AuthSession;
          if (parsed && parsed.userId && seq === seqRef.current) {
            setConfigured(true);
            setSession(parsed);
            setError(null);
            setLoading(false);
            setInitialized(true);
            return parsed;
          }
        }
      } catch {
        // Ignore JSON/sessionStorage access errors
      }
    }

    const { isSupabaseConfigured, authService } = await loadAuthDependencies();
    if (seq !== seqRef.current) return null;

    const isConfigured = isSupabaseConfigured();
    setConfigured(isConfigured);

    if (!isConfigured) {
      if (seq === seqRef.current) {
        setSession(null);
        setError(null);
        setLoading(false);
        setInitialized(true);
      }
      return null;
    }

    const res = await authService.getSession();
    if (seq !== seqRef.current) return null;

    if (res.status === "unavailable") {
      setConfigured(isConfigured);
      setSession(null);
      setError(null);
    } else if (res.status === "error") {
      setConfigured(true);
      setSession(null);
      setError(res.message);
    } else {
      setConfigured(true);
      setSession(res.data);
      setError(null);
    }

    setLoading(false);
    setInitialized(true);
    return res.status === "ok" ? res.data : null;
  }, []);

  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | undefined;

    if (shouldDeferSupabaseRuntime) {
      try {
        const demoRaw = window.sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
        if (demoRaw) {
          const parsed = JSON.parse(demoRaw) as AuthSession;
          if (parsed && parsed.userId) {
            setConfigured(true);
            setSession(parsed);
            setError(null);
            setLoading(false);
            setInitialized(true);
            return;
          }
        }
      } catch {
        // Ignore sessionStorage errors
      }
      setSession(null);
      setError(null);
      setLoading(false);
      setInitialized(true);
      return;
    }

    // Register auth state change listener BEFORE resolving initial session so no
    // auth transitions or test event triggers can race past subscription.
    void loadAuthDependencies().then(({ isSupabaseConfigured, authService }) => {
      if (!mounted) return;
      unsubscribe = authService.onAuthStateChange((event, nextSession) => {
        if (!mounted) return;
        seqRef.current += 1;
        setConfigured(isSupabaseConfigured());
        setSession(nextSession);
        setError(null);
        setLoading(false);
        setInitialized(true);
        if (event === "PASSWORD_RECOVERY") {
          setRecoveryMode(true);
        } else if (event === "SIGNED_OUT") {
          setRecoveryMode(false);
        }
      });
      if (mounted) {
        void refreshSession();
      }
    });

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [refreshSession, shouldDeferSupabaseRuntime]);

  const signOut = useCallback(async () => {
    seqRef.current += 1;
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
      } catch {
        // Ignore errors
      }
    }
    const { authService } = await loadAuthDependencies();
    await authService.signOut();
    setSession(null);
    setError(null);
    setRecoveryMode(false);
    setLoading(false);
    setInitialized(true);
  }, []);

  const setSessionDirect = useCallback((nextSession: AuthSession | null) => {
    seqRef.current += 1;
    setSession(nextSession);
    setError(null);
    setLoading(false);
    setInitialized(true);
  }, []);

  const enterPresentationDemo = useCallback((): AuthSession => {
    seqRef.current += 1;
    const demoSession: AuthSession = {
      userId: "demo-presenter-guest",
      email: "presenter-demo@orgekwo.internal",
      role: "independent_learner",
      roles: ["independent_learner"],
      displayName: "Guest Presenter (Demo)",
      preferredLevel: "intermediate",
      accountStatus: "active",
      emailVerified: true,
      profileComplete: true,
    };
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(demoSession));
      } catch {
        // Ignore quota/private mode errors
      }
    }
    setSession(demoSession);
    setConfigured(true);
    setError(null);
    setLoading(false);
    setInitialized(true);
    return demoSession;
  }, []);

  const clearRecoveryMode = useCallback(() => {
    setRecoveryMode(false);
  }, []);

  const hasRole = useCallback(
    (role: UserRole) => Boolean(session && (session.roles.includes(role) || session.role === role)),
    [session],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      initialized,
      loading,
      configured,
      session,
      error,
      recoveryMode,
      hasRole,
      refreshSession,
      signOut,
      setSessionDirect,
      enterPresentationDemo,
      clearRecoveryMode,
    }),
    [
      initialized,
      loading,
      configured,
      session,
      error,
      recoveryMode,
      hasRole,
      refreshSession,
      signOut,
      setSessionDirect,
      enterPresentationDemo,
      clearRecoveryMode,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const DEFAULT_AUTH_CONTEXT: AuthContextValue = {
  initialized: false,
  loading: true,
  configured: true,
  session: null,
  error: null,
  recoveryMode: false,
  hasRole: () => false,
  refreshSession: async () => null,
  signOut: async () => {},
  setSessionDirect: () => {},
  enterPresentationDemo: () => ({
    userId: "presenter-demo-guest",
    email: "demo@orgekwo.internal",
    role: "independent_learner",
    roles: ["independent_learner"],
    displayName: "Guest Presenter (Demo)",
    preferredLevel: "intermediate",
    accountStatus: "active",
    emailVerified: true,
    profileComplete: true,
  }),
  clearRecoveryMode: () => {},
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return DEFAULT_AUTH_CONTEXT;
  }
  return ctx;
}
