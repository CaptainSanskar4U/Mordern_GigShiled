import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Language } from '../lib/validators';
import type { LetterType, ReportAnswers } from '../lib/report-generator-logic';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  language: Language;
  isJudgeSandbox?: boolean;
}

export interface PendingReportPrefill extends Partial<ReportAnswers> {
  letterType?: LetterType;
  targetCaseId?: string;
}

interface AppContextValue {
  path: string;
  navigate: (to: string, opts?: { replace?: boolean }) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  lang: Language;
  setLang: (l: Language) => void;
  token: string | null;
  user: AuthUser | null;
  authReady: boolean;
  setAuth: (token: string | null, user: AuthUser | null) => void;
  signOut: () => Promise<void>;
  resetJudgeDemo: () => Promise<void>;
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  isOnline: boolean;
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  offlineNotes: Array<{ id: string; text: string; createdAt: string }>;
  enqueueOfflineNote: (note: { text: string; createdAt: string }) => void;
  pendingReportPrefill: PendingReportPrefill | null;
  setPendingReportPrefill: (prefill: PendingReportPrefill | null) => void;
  pendingScannerDocId: string | null;
  setPendingScannerDocId: (id: string | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);
const OFFLINE_QUEUE_KEY = 'gs-offline-notes';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [path, setPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('gs-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('gs-lang');
      if (saved === 'hi' || saved === 'mr') return saved;
    } catch {}
    return 'en';
  });

  // Token held in JS memory and refreshed seamlessly via HttpOnly session cookie
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Cross-feature workflow handoffs
  const [pendingReportPrefill, setPendingReportPrefill] = useState<PendingReportPrefill | null>(null);
  const [pendingScannerDocId, setPendingScannerDocId] = useState<string | null>(null);

  const [offlineNotes, setOfflineNotes] = useState<Array<{ id: string; text: string; createdAt: string }>>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Hydrate existing session from HttpOnly cookie on browser refresh (no more forced logout on F5!)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/v1/auth/me', { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data.user) {
            setUser(data.user);
            setToken(data.token || 'cookie-session');
          }
        }
      } catch {
        // Offline or unauthenticated
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('gs-theme', theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('gs-lang', lang);
    } catch {}
  }, [lang]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    if (tone !== 'error') {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    }
  }, []);

  const navigate = useCallback((to: string, opts?: { replace?: boolean }) => {
    const nextPathname = to.split('?')[0].split('#')[0] || '/';
    if (opts?.replace) window.history.replaceState({}, '', to);
    else window.history.pushState({}, '', to);
    setPath(nextPathname);
    window.scrollTo({ top: 0, behavior: 'auto' });
    requestAnimationFrame(() => {
      const h1 = document.querySelector('h1');
      if (h1 instanceof HTMLElement) {
        h1.setAttribute('tabindex', '-1');
        h1.classList.add('outline-none');
        h1.focus({ preventScroll: true });
      }
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setAuth = useCallback((nextToken: string | null, nextUser: AuthUser | null) => {
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}`, 'X-Requested-With': 'GigShield' } : { 'X-Requested-With': 'GigShield' },
      });
    } catch {}
    setToken(null);
    setUser(null);
    setPendingReportPrefill(null);
    setPendingScannerDocId(null);
    pushToast('Signed out cleanly.', 'info');
    navigate('/', { replace: true });
  }, [token, pushToast, navigate]);

  const enqueueOfflineNote = useCallback(
    (note: { text: string; createdAt: string }) => {
      const next = [{ id: `note-${Date.now()}`, ...note }, ...offlineNotes];
      setOfflineNotes(next);
      try {
        localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
      } catch {}
    },
    [offlineNotes]
  );

  const authFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers || {});
      if (token && token !== 'cookie-session') {
        headers.set('Authorization', `Bearer ${token}`);
      }
      headers.set('X-Requested-With', 'GigShield');
      if (!headers.has('Content-Type') && init?.body && typeof init.body === 'string') {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, { ...init, headers, credentials: 'include' });
    },
    [token]
  );

  const resetJudgeDemo = useCallback(async () => {
    try {
      const res = await authFetch('/api/v1/auth/judge-demo/reset', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not reset demo data.');
      pushToast('Judge Demo Sandbox reset to clean initial state.', 'success');
      navigate(`/cases/${data.caseId || 'case-judge-swiggy'}?reset=${Date.now()}`, { replace: true });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Demo reset failed.', 'error');
    }
  }, [authFetch, navigate, pushToast]);

  return (
    <AppContext.Provider
      value={{
        path,
        navigate,
        theme,
        toggleTheme,
        lang,
        setLang: setLangState,
        token,
        user,
        authReady,
        setAuth,
        signOut,
        resetJudgeDemo,
        toasts,
        pushToast,
        dismissToast,
        isOnline,
        authFetch,
        offlineNotes,
        enqueueOfflineNote,
        pendingReportPrefill,
        setPendingReportPrefill,
        pendingScannerDocId,
        setPendingScannerDocId,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
