import React, { Suspense, lazy } from 'react';
import { Loader2, X } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { EmailLoginPage } from './pages/auth/EmailLoginPage';
import { SOSPage } from './pages/app/SOSPage';
import { LandingPage } from './pages/public/LandingPage';

const HomeHubPage = lazy(() => import('./pages/app/HomeHubPage').then((m) => ({ default: m.HomeHubPage })));
const ReportChatPage = lazy(() => import('./pages/app/ReportChatPage').then((m) => ({ default: m.ReportChatPage })));
const CasesListPage = lazy(() => import('./pages/app/CasesListPage').then((m) => ({ default: m.CasesListPage })));
const CaseWorkspacePage = lazy(() => import('./pages/app/CaseWorkspacePage').then((m) => ({ default: m.CaseWorkspacePage })));
const DocumentScannerPage = lazy(() => import('./pages/app/DocumentScannerPage').then((m) => ({ default: m.DocumentScannerPage })));
const PolicyRadarPage = lazy(() => import('./pages/app/PolicyRadarPage').then((m) => ({ default: m.PolicyRadarPage })));
const CollectiveRadarPage = lazy(() => import('./pages/app/CollectiveRadarPage').then((m) => ({ default: m.CollectiveRadarPage })));
const PayoutAuditorPage = lazy(() => import('./pages/app/PayoutAuditorPage').then((m) => ({ default: m.PayoutAuditorPage })));
const ReportGeneratorPage = lazy(() => import('./pages/app/ReportGeneratorPage').then((m) => ({ default: m.ReportGeneratorPage })));
const RiderCamPage = lazy(() => import('./pages/app/RiderCamPage').then((m) => ({ default: m.RiderCamPage })));
const VerifyDossierPage = lazy(() => import('./pages/public/VerifyDossierPage').then((m) => ({ default: m.VerifyDossierPage })));

const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="no-print fixed bottom-20 lg:bottom-5 right-4 z-[80] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-start justify-between gap-3 bg-[var(--card)] shadow-lg ${
            t.tone === 'error'
              ? 'border-[var(--sos)] text-[var(--sos)]'
              : t.tone === 'success'
                ? 'border-[var(--verified)] text-[var(--ink)]'
                : 'border-[var(--border-strong)] text-[var(--ink)]'
          }`}
        >
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};

const RouterView: React.FC = () => {
  const { path, token, authReady } = useApp();

  // Always-public routes (work signed out and offline for SOS)
  if (path === '/sos') {
    return (
      <ErrorBoundary scope="sos">
        <SOSPage />
      </ErrorBoundary>
    );
  }

  if (path === '/verify') {
    return (
      <ErrorBoundary scope="verify">
        <Suspense
          fallback={
            <div className="min-h-screen bg-[var(--surface)] text-[var(--ink)] flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading verifier…</span>
            </div>
          }
        >
          <VerifyDossierPage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (path === '/landing') {
    return (
      <ErrorBoundary scope="landing">
        <LandingPage />
      </ErrorBoundary>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--surface)] text-[var(--ink)] flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading workspace…</span>
      </div>
    );
  }

  if (!token) {
    if (path === '/') {
      return (
        <ErrorBoundary scope="landing">
          <LandingPage />
        </ErrorBoundary>
      );
    }
    const allowedRedirect =
      path === '/home' ||
      path === '/cases' ||
      path.startsWith('/cases/') ||
      path === '/report' ||
      path === '/scanner' ||
      path === '/policy-radar' ||
      path === '/collective-radar' ||
      path === '/payout-auditor' ||
      path === '/report-generator' ||
      path === '/ridercam';
    return <EmailLoginPage redirectTo={allowedRedirect ? path : '/home'} />;
  }

  const wrap = (scope: string, node: React.ReactNode) => (
    <AppShell>
      <ErrorBoundary scope={scope}>
        <Suspense
          fallback={
            <div className="min-h-[50vh] flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading page…</span>
            </div>
          }
        >
          {node}
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );

  if (path === '/' || path === '/home') return wrap('home', <HomeHubPage />);
  if (path === '/report') return wrap('report', <ReportChatPage />);
  if (path === '/cases') return wrap('cases', <CasesListPage />);
  if (path.startsWith('/cases/')) {
    const id = decodeURIComponent(path.slice('/cases/'.length).split('/')[0] || '');
    return wrap('case-workspace', <CaseWorkspacePage caseId={id} />);
  }
  if (path === '/payout-auditor') return wrap('payout-auditor', <PayoutAuditorPage />);
  if (path === '/scanner') return wrap('scanner', <DocumentScannerPage />);
  if (path === '/policy-radar') return wrap('policy-radar', <PolicyRadarPage />);
  if (path === '/collective-radar') return wrap('collective-radar', <CollectiveRadarPage />);
  if (path === '/report-generator') return wrap('report-generator', <ReportGeneratorPage />);
  if (path === '/ridercam') return wrap('ridercam', <RiderCamPage />);

  return wrap('home', <HomeHubPage />);
};

export default function App() {
  return (
    <ErrorBoundary scope="root">
      <AppProvider>
        <RouterView />
        <ToastStack />
      </AppProvider>
    </ErrorBoundary>
  );
}
