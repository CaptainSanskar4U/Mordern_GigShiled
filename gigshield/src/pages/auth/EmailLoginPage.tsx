import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Lock,
  Mail,
  Moon,
  Paperclip,
  Play,
  ReceiptIndianRupee,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GigShieldLogo } from '../../components/ui/Primitives';
import { t } from '../../lib/i18n';
import type { Language } from '../../lib/validators';

export const EmailLoginPage: React.FC<{ redirectTo?: string }> = ({
  redirectTo = '/home',
}) => {
  const { setAuth, navigate, lang, setLang, theme, toggleTheme, pushToast } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState('');

  const postAuthJson = async (endpoint: string, payload?: unknown) => {
    const attempt = async () =>
      fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: payload
          ? { 'Content-Type': 'application/json', 'X-Requested-With': 'GigShield' }
          : { 'X-Requested-With': 'GigShield' },
        body: payload ? JSON.stringify(payload) : undefined,
      });

    let res: Response;
    try {
      res = await attempt();
      if (res.status === 502 || res.status === 503 || res.status === 504) {
        await new Promise((r) => setTimeout(r, 800));
        res = await attempt();
      }
    } catch {
      await new Promise((r) => setTimeout(r, 800));
      res = await attempt();
    }

    const rawText = await res.text();
    let data: Record<string, any> = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = {};
    }
    return { res, data };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Enter a valid email address.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'register' ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const { res, data } = await postAuthJson(
        endpoint,
        mode === 'register'
          ? { email: trimmed, password, displayName: displayName.trim() || undefined, language: lang }
          : { email: trimmed, password }
      );
      if (!res.ok) {
        setError(
          data?.error?.message ||
            (res.status >= 500
              ? `Server is temporarily busy (HTTP ${res.status}). Please retry in a moment.`
              : 'Could not sign in.')
        );
        return;
      }
      if (!data?.user) {
        setError('Server returned an unexpected response. Please try again.');
        return;
      }
      setAuth(data.token, data.user);
      pushToast(
        mode === 'register' ? `Account created for ${data.user.email}.` : `Signed in as ${data.user.email}.`,
        'success'
      );
      navigate(redirectTo);
    } catch {
      setError('Could not reach the server. Please wait a few seconds and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleJudgeDemo = async () => {
    setError('');
    setDemoLoading(true);
    try {
      const { res, data } = await postAuthJson('/api/v1/auth/judge-demo');
      if (!res.ok) {
        setError(
          data?.error?.message ||
            (res.status >= 500
              ? `Server is temporarily busy (HTTP ${res.status}). Please retry in a moment.`
              : 'Could not open Judge Demo Sandbox.')
        );
        return;
      }
      if (!data?.user) {
        setError('Server returned an unexpected response. Please try again.');
        return;
      }
      setAuth(data.token, data.user);
      pushToast('Judge Demo Sandbox ready — Swiggy case, payout audit & dossier loaded.', 'success');
      navigate(data.redirectTo || '/cases');
    } catch {
      setError('Could not reach the server right now. Please wait a few seconds and retry.');
    } finally {
      setDemoLoading(false);
    }
  };

  const highlights = [
    { icon: ReceiptIndianRupee, title: 'Find missing pay in ₹', desc: 'Upload a payout slip or paste trips to check exact amounts owed.' },
    { icon: ShieldCheck, title: 'Tamper-proof complaint PDFs', desc: 'Share printable reports with a QR code anyone can verify.' },
    { icon: Paperclip, title: 'Private evidence vault', desc: 'Keep photos, voice clips, chats, and PDFs locked inside your case.' },
    { icon: Sparkles, title: 'Ask in EN, HI, or MR', desc: 'Get clear answers from your notices and contracts in your language.' },
  ];

  return (
    <div className="min-h-screen bg-[var(--surface)] text-[var(--ink)] flex flex-col">
      <header className="h-16 px-3 sm:px-8 border-b border-[var(--border)] bg-[var(--card)]/90 backdrop-blur flex items-center justify-between gap-2 overflow-hidden">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="Back to GigShield landing page"
          className="shrink-0 cursor-pointer text-left"
        >
          <GigShieldLogo />
        </button>
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/verify')}
            className="hidden md:inline-flex h-8 px-3 rounded-lg border border-[var(--border)] text-xs font-semibold items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)]"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--verified)]" />
            <span>{t(lang, 'auth.verifyLink')}</span>
          </button>
          <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] sm:text-xs font-semibold">
            {(['en', 'hi', 'mr'] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-1.5 sm:px-2.5 h-7 rounded-md cursor-pointer uppercase transition-colors ${
                  lang === code ? 'bg-[var(--navy)] text-white' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => navigate('/sos')}
            className="h-8 sm:h-9 px-2.5 sm:px-4 rounded-lg bg-[var(--sos)] text-[var(--sos-ink)] text-xs font-bold inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>
              <span className="hidden sm:inline">Emergency </span>SOS
            </span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-7 order-2 lg:order-1 space-y-6">
            <div className="flex items-center gap-3 text-xs font-mono-data uppercase tracking-[0.18em] text-[var(--muted)]">
              <span className="h-px w-8 bg-[var(--border-strong)]" />
              <span>{t(lang, 'auth.heroTag')}</span>
            </div>

            <h1 className="font-display font-bold text-4xl sm:text-5xl lg:text-[52px] leading-[1.06] tracking-tight">
              {t(lang, 'auth.heroTitle1')}{' '}
              <span className="text-[#FF8500]">{t(lang, 'auth.heroTitle2')}</span>
            </h1>

            <p className="text-base sm:text-lg text-[var(--muted)] max-w-xl leading-relaxed">
              {t(lang, 'auth.heroBody')}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {highlights.map((s) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.title}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 flex items-start gap-3"
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#FF8500]/12 text-[#FF8500] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm">{s.title}</div>
                      <p className="text-xs text-[var(--muted)] mt-0.5 leading-snug">{s.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 order-1 lg:order-2 space-y-3">
            {/* One-Click Judge Demo Card */}
            <div className="rounded-2xl border border-[#FF8500]/60 bg-[#FF8500]/8 p-4 space-y-2.5">
              <button
                type="button"
                disabled={demoLoading}
                onClick={() => void handleJudgeDemo()}
                className="w-full h-11 rounded-xl bg-[#0F172A] dark:bg-[#FF8500] text-white dark:text-[#0B0E14] font-display font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Play className="w-4 h-4" />
                <span>{demoLoading ? 'Launching sandbox…' : t(lang, 'auth.judgeDemoBtn')}</span>
              </button>
              <p className="text-[11px] text-[var(--muted)] leading-snug">
                {t(lang, 'auth.judgeDemoHint')}
              </p>
            </div>

            <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 sm:p-7 space-y-5">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF8500]">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{t(lang, 'auth.stepLabel')}</span>
                </div>
                <h2 className="font-display font-bold text-2xl">{t(lang, 'auth.heading')}</h2>
                <p className="text-xs text-[var(--muted)]">{t(lang, 'auth.subheading')}</p>
              </div>

              <div className="grid grid-cols-2 p-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className={`h-8 rounded-lg cursor-pointer transition-colors ${
                    mode === 'login' ? 'bg-[var(--card)] text-[var(--ink)] shadow-xs' : 'text-[var(--muted)]'
                  }`}
                >
                  {t(lang, 'auth.signInTab')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className={`h-8 rounded-lg cursor-pointer transition-colors ${
                    mode === 'register' ? 'bg-[var(--card)] text-[var(--ink)] shadow-xs' : 'text-[var(--muted)]'
                  }`}
                >
                  {t(lang, 'auth.createAccountTab')}
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">{t(lang, 'auth.emailLabel')}</span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500]"
                    />
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">{t(lang, 'auth.passwordLabel')}</span>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500]"
                    />
                  </div>
                </label>

                {mode === 'register' && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">
                      {t(lang, 'auth.nameLabel')}{' '}
                      <span className="text-[var(--muted)] font-normal">(optional)</span>
                    </span>
                    <input
                      id="login-name"
                      type="text"
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Rohan Patil"
                      className="w-full h-11 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500]"
                    />
                  </label>
                )}

                {error && (
                  <p role="alert" className="text-xs text-[var(--sos)] font-medium">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="gs-btn-primary w-full h-11 rounded-xl font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {loading
                      ? 'Please wait…'
                      : mode === 'register'
                        ? t(lang, 'auth.createBtn')
                        : t(lang, 'auth.signInBtn')}
                  </span>
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>

              <div className="pt-3 border-t border-[var(--border)] space-y-1.5 text-[11px] text-[var(--muted)] leading-relaxed">
                <p>{t(lang, 'auth.noOtpNote')}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => navigate('/verify')}
                    className="font-semibold text-[var(--verified)] underline cursor-pointer"
                  >
                    {t(lang, 'auth.verifyLink')}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/sos')}
                    className="font-semibold text-[var(--sos)] underline cursor-pointer"
                  >
                    SOS 112 (offline)
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
