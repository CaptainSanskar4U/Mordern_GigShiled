import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Play, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const LandingPage: React.FC = () => {
  const { navigate, setAuth, pushToast, token } = useApp();
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState('');
  const demoBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; path?: string } | null;
      if (data?.type === 'gigshield:navigate' && typeof data.path === 'string' && data.path.startsWith('/')) {
        navigate(data.path);
      } else if (data?.type === 'gigshield:open-login') {
        setError('');
        setShowLoginModal(true);
      } else if (data?.type === 'gigshield:enter-dashboard') {
        if (token) {
          navigate('/home');
        } else {
          void handleDemoLogin();
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [navigate, token]);

  useEffect(() => {
    if (!showLoginModal) return;
    demoBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowLoginModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLoginModal]);

  const handleDemoLogin = async () => {
    setError('');
    setDemoLoading(true);
    try {
      const res = await fetch('/api/v1/auth/judge-demo', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'GigShield' },
      });
      const rawText = await res.text();
      let data: Record<string, any> = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data?.user) {
        setError(data?.error?.message || 'Could not start demo login. Please try again.');
        return;
      }
      setAuth(data.token, data.user);
      setShowLoginModal(false);
      pushToast('Demo Login successful — entering GigShield dashboard.', 'success');
      navigate('/home');
    } catch {
      setError('Could not reach the server. Please retry in a moment.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="relative w-full h-dvh overflow-hidden bg-[#f4f2ec]">
      <iframe
        src="/landing/index.html"
        title="GigShield — Proof for Every Rupee"
        className="w-full h-full border-0 block"
      />

      {showLoginModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-login-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setShowLoginModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--card)] text-[var(--ink)] p-6 sm:p-7 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF8500]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Instant Demo Access</span>
                </div>
                <h2 id="demo-login-title" className="font-display font-bold text-2xl">
                  Demo Login
                </h2>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  Sign in as <span className="font-semibold text-[var(--ink)]">Rohan Patil</span> (Judge Demo Sandbox) with a pre-loaded Swiggy payout audit &amp; Ed25519 dossier.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLoginModal(false)}
                aria-label="Close demo login"
                className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Demo Account</span>
                <span className="font-mono-data font-semibold">judge-demo@gigshield.local</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Role</span>
                <span className="font-semibold">Gig Delivery Partner (Swiggy)</span>
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs text-[var(--sos)] font-medium">
                {error}
              </p>
            )}

            <div className="space-y-2.5">
              <button
                ref={demoBtnRef}
                type="button"
                disabled={demoLoading}
                onClick={() => void handleDemoLogin()}
                className="w-full h-11 rounded-xl bg-[#FF8500] hover:bg-[#e57700] text-[#0B0E14] font-display font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
              >
                {demoLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in…</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    <span>Demo Login &amp; Enter App</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowLoginModal(false);
                  navigate('/login');
                }}
                className="w-full h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-subtle)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Use Email / Password instead</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
