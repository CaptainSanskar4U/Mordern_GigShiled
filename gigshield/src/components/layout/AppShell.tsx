import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  FilePenLine,
  FileSearch,
  FolderOpen,
  Home,
  LayoutGrid,
  LogOut,
  MessageSquarePlus,
  Moon,
  Radar,
  ReceiptIndianRupee,
  RotateCcw,
  ShieldCheck,
  Sun,
  Video,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GigShieldLogo, OfflineNotice } from '../ui/Primitives';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { t } from '../../lib/i18n';
import type { Language } from '../../lib/validators';

const MORE_TOOLS_STORAGE_KEY = 'gs-more-tools-open';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { path, navigate, user, signOut, resetJudgeDemo, theme, toggleTheme, lang, setLang, isOnline } = useApp();
  const { canInstall, installApp } = usePWAInstall();
  const [toolsOpen, setToolsOpen] = useState(false);

  const primaryNav = [
    { path: '/home', label: t(lang, 'nav.home'), icon: Home },
    { path: '/report', label: t(lang, 'nav.newReport'), icon: MessageSquarePlus },
    { path: '/cases', label: t(lang, 'nav.myCases'), icon: FolderOpen },
    { path: '/payout-auditor', label: t(lang, 'nav.payoutAuditor'), icon: ReceiptIndianRupee },
  ];

  const moreToolsNav = [
    { path: '/policy-radar', label: t(lang, 'nav.policyRadar'), icon: Radar, desc: 'Platform rule changes & alerts' },
    { path: '/collective-radar', label: t(lang, 'nav.collectiveRadar'), icon: Activity, desc: 'Shared rider issues near you' },
    { path: '/scanner', label: t(lang, 'nav.docScanner'), icon: FileSearch, desc: 'Ask questions about your PDFs' },
    { path: '/report-generator', label: t(lang, 'nav.reportGenerator'), icon: FilePenLine, desc: 'Create a formal complaint letter' },
    { path: '/ridercam', label: t(lang, 'nav.riderCam'), icon: Video, desc: 'Record private video proof' },
    { path: '/verify', label: t(lang, 'nav.verifyDossier'), icon: ShieldCheck, desc: 'Check if a PDF was altered' },
  ];

  const isNavActive = (itemPath: string) => {
    if (itemPath === '/home') return path === '/home';
    if (itemPath === '/cases') return path === '/cases' || path.startsWith('/cases/');
    return path === itemPath;
  };

  const isAnyMoreToolActive = moreToolsNav.some((tItem) => isNavActive(tItem.path));
  const isMobileToolsActive = isNavActive('/payout-auditor') || isAnyMoreToolActive;

  const [moreToolsExpanded, setMoreToolsExpanded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(MORE_TOOLS_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (isAnyMoreToolActive) {
      setMoreToolsExpanded(true);
    }
  }, [isAnyMoreToolActive]);

  const toggleMoreTools = () => {
    setMoreToolsExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(MORE_TOOLS_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleNavigate = (to: string) => {
    setToolsOpen(false);
    navigate(to);
  };

  const mobileSheetItems = [
    { path: '/payout-auditor', label: t(lang, 'nav.payoutAuditor'), icon: ReceiptIndianRupee, desc: 'Find missing pay in ₹' },
    ...moreToolsNav,
  ];

  return (
    <div className="min-h-screen bg-[var(--surface)] text-[var(--ink)] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[var(--border)] bg-[var(--card)] h-screen sticky top-0 p-4 gap-5 overflow-y-auto">
        <button
          type="button"
          onClick={() => handleNavigate('/')}
          aria-label="Go to GigShield landing page"
          className="text-left cursor-pointer px-1"
        >
          <GigShieldLogo />
        </button>

        <nav className="flex-1 flex flex-col gap-1" aria-label="Workspace">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNavigate(item.path)}
                aria-current={active ? 'page' : undefined}
                className={`h-10 px-3 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--navy)] text-white dark:bg-[#FF8500] dark:text-[#0B0E14]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--card-subtle)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {/* Collapsible More Tools Group */}
          <div className="pt-3">
            <button
              type="button"
              onClick={toggleMoreTools}
              aria-expanded={moreToolsExpanded}
              aria-controls="sidebar-more-tools"
              className="w-full h-9 px-3 rounded-xl flex items-center justify-between text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--card-subtle)] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>{t(lang, 'nav.moreTools')}</span>
              </span>
              {moreToolsExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>

            {moreToolsExpanded && (
              <div id="sidebar-more-tools" className="mt-1 pl-2 flex flex-col gap-0.5">
                {moreToolsNav.map((item) => {
                  const Icon = item.icon;
                  const active = isNavActive(item.path);
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => handleNavigate(item.path)}
                      aria-current={active ? 'page' : undefined}
                      className={`h-9 px-3 rounded-xl flex items-center gap-3 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[var(--navy)] text-white dark:bg-[#FF8500] dark:text-[#0B0E14] font-semibold'
                          : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--card-subtle)]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleNavigate('/sos')}
            className="mt-auto pt-4 cursor-pointer"
          >
            <span className="h-11 px-3 rounded-xl bg-[var(--sos)] text-[var(--sos-ink)] flex items-center gap-3 text-sm font-bold whitespace-nowrap">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'nav.sos')}</span>
            </span>
          </button>

          {canInstall && (
            <button
              type="button"
              onClick={() => void installApp()}
              className="mt-2 h-9 px-3 rounded-xl border border-[var(--border-strong)] text-xs font-semibold text-[var(--ink)] flex items-center gap-2 cursor-pointer hover:bg-[var(--card-subtle)]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t(lang, 'nav.installApp')}</span>
            </button>
          )}
        </nav>

        <div className="pt-4 border-t border-[var(--border)] space-y-3">
          {user && (
            <div className="px-1">
              <div className="text-xs font-semibold truncate">{user.displayName}</div>
              <div className="text-[11px] text-[var(--muted)] truncate">{user.email}</div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] font-semibold">
              {(['en', 'hi', 'mr'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 h-7 rounded-md uppercase cursor-pointer ${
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
              className="w-8 h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => signOut()}
            className="w-full h-10 px-3 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'nav.signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Content area */}
      <div className="flex-1 flex flex-col min-w-0">
        {!isOnline && <OfflineNotice />}

        {/* Judge Demo Sandbox Banner */}
        {user?.isJudgeSandbox && (
          <div className="no-print bg-[#FFB84D]/15 border-b border-[#FFB84D]/40 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--ink)]">{t(lang, 'sandbox.banner')}</span>
            <button
              type="button"
              onClick={() => void resetJudgeDemo()}
              className="h-7 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--card)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--card-subtle)]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t(lang, 'sandbox.reset')}</span>
            </button>
          </div>
        )}

        {/* Compact mobile top header (includes 1-tap SOS button) */}
        <header className="no-print lg:hidden sticky top-0 z-30 h-14 px-3 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur flex items-center justify-between gap-2">
          <button type="button" onClick={() => handleNavigate('/')} aria-label="Go to GigShield landing page" className="cursor-pointer shrink-0">
            <GigShieldLogo />
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[10px] font-semibold">
              {(['en', 'hi', 'mr'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-1.5 h-6 rounded uppercase cursor-pointer ${
                    lang === code ? 'bg-[var(--navy)] text-white' : 'text-[var(--muted)]'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('/sos')}
              aria-label={t(lang, 'nav.sos')}
              className="h-8 px-2.5 rounded-lg bg-[var(--sos)] text-[var(--sos-ink)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>SOS</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 lg:pb-10 max-w-6xl w-full mx-auto">
          {children}
        </main>

        {/* Compact mobile bottom nav: Home, Report, Cases, Tools */}
        <nav
          aria-label="Mobile workspace"
          className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 h-15 border-t border-[var(--border)] bg-[var(--card)]/95 backdrop-blur grid grid-cols-4 px-1.5 py-1"
        >
          <button
            type="button"
            onClick={() => handleNavigate('/home')}
            aria-current={isNavActive('/home') ? 'page' : undefined}
            className={`rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              isNavActive('/home') ? 'text-[#FF8500]' : 'text-[var(--muted)]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>{t(lang, 'nav.home')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('/report')}
            aria-current={isNavActive('/report') ? 'page' : undefined}
            className={`rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              isNavActive('/report') ? 'text-[#FF8500]' : 'text-[var(--muted)]'
            }`}
          >
            <MessageSquarePlus className="w-5 h-5" />
            <span>Report</span>
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('/cases')}
            aria-current={isNavActive('/cases') ? 'page' : undefined}
            className={`rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              isNavActive('/cases') ? 'text-[#FF8500]' : 'text-[var(--muted)]'
            }`}
          >
            <FolderOpen className="w-5 h-5" />
            <span>{t(lang, 'nav.myCases')}</span>
          </button>
          <button
            type="button"
            onClick={() => setToolsOpen(true)}
            aria-expanded={toolsOpen}
            className={`rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              isMobileToolsActive || toolsOpen ? 'text-[#FF8500]' : 'text-[var(--muted)]'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
            <span>{t(lang, 'nav.tools')}</span>
          </button>
        </nav>

        {/* Mobile Tools Bottom Sheet */}
        {toolsOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t(lang, 'nav.moreTools')}
            className="no-print lg:hidden fixed inset-0 z-50 bg-black/50 flex items-end"
            onClick={() => setToolsOpen(false)}
          >
            <div
              className="w-full bg-[var(--card)] border-t border-[var(--border-strong)] rounded-t-2xl p-4 pb-6 space-y-3 max-h-[82vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base">{t(lang, 'nav.moreTools')}</h2>
                <button
                  type="button"
                  onClick={() => setToolsOpen(false)}
                  aria-label="Close tools menu"
                  className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {mobileSheetItems.map((item) => {
                  const Icon = item.icon;
                  const active = isNavActive(item.path);
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => handleNavigate(item.path)}
                      className={`p-3 rounded-xl border text-left flex items-center gap-3 cursor-pointer ${
                        active ? 'border-[var(--amber)] bg-[var(--card-subtle)]' : 'border-[var(--border)] hover:bg-[var(--surface)]'
                      }`}
                    >
                      <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#FF8500]' : 'text-[var(--muted)]'}`} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold">{item.label}</div>
                        <div className="text-xs text-[var(--muted)]">{item.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[var(--border)] flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleNavigate('/sos')}
                  className="flex-1 h-10 px-3 rounded-xl bg-[var(--sos)] text-[var(--sos-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span>{t(lang, 'nav.sos')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="h-10 px-4 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t(lang, 'nav.signOut')}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
