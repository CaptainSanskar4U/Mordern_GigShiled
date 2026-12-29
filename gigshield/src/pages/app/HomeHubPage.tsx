import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Clock,
  FilePenLine,
  FileSearch,
  FolderOpen,
  MessageSquarePlus,
  Radar,
  ReceiptIndianRupee,
  ShieldCheck,
  Video,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { computeCaseSla, matchPolicyAlertsToPlatform, type CaseStatus } from '../../lib/case-lifecycle';
import type { PolicyAlert } from '../../lib/policy-radar-data';
import { t } from '../../lib/i18n';
import type { CaseCategory } from '../../lib/validators';

interface HomeCaseSummary {
  id: string;
  caseCode: string;
  title: string;
  category: CaseCategory;
  status?: CaseStatus;
  platform?: string;
  incidentDate?: string;
  createdAt: string;
}

export const HomeHubPage: React.FC = () => {
  const { authFetch, navigate, user, lang } = useApp();
  const [cases, setCases] = useState<HomeCaseSummary[]>([]);
  const [alerts, setAlerts] = useState<PolicyAlert[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [caseRes, radarRes] = await Promise.all([
          authFetch('/api/v1/cases'),
          authFetch('/api/v1/policy-radar'),
        ]);
        if (!cancelled && caseRes.ok) {
          const data = await caseRes.json();
          setCases(Array.isArray(data.cases) ? data.cases : []);
        }
        if (!cancelled && radarRes.ok) {
          const rd = await radarRes.json();
          setAlerts(Array.isArray(rd.alerts) ? rd.alerts : []);
        }
      } catch {
        // Keep the calm hub usable even if background stats fail to load
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authFetch]);

  const openCases = useMemo(
    () => cases.filter((c) => (c.status || 'draft') !== 'resolved'),
    [cases]
  );

  const quietNotice = useMemo(() => {
    for (const c of openCases) {
      const sla = computeCaseSla({
        category: c.category || 'other',
        status: c.status || 'draft',
        incidentDate: c.incidentDate,
        createdAt: c.createdAt,
      });
      if (sla.urgency === 'warning' || sla.urgency === 'overdue') {
        return {
          kind: 'deadline' as const,
          text: `${c.title} — ${sla.label}.`,
          actionLabel: 'Open case',
          to: `/cases/${encodeURIComponent(c.id)}`,
        };
      }
      const matched = matchPolicyAlertsToPlatform(c.platform, alerts).filter((a) => !a.read);
      if (matched.length > 0) {
        return {
          kind: 'alert' as const,
          text: `Policy update for ${c.platform}: ${matched[0].title}`,
          actionLabel: 'Read alert',
          to: '/policy-radar',
        };
      }
    }
    const unreadGeneral = alerts.find((a) => !a.read);
    if (unreadGeneral) {
      return {
        kind: 'alert' as const,
        text: `New policy alert: ${unreadGeneral.title}`,
        actionLabel: 'Read alert',
        to: '/policy-radar',
      };
    }
    return null;
  }, [openCases, alerts]);

  const firstName = user?.displayName?.trim().split(/\s+/)[0] || '';
  const openCountLabel = loading
    ? 'Checking your cases…'
    : openCases.length === 0
      ? t(lang, 'home.noOpenCases')
      : `${openCases.length} ${t(lang, 'home.openCasesCount')}${openCases.length === 1 ? '' : 's'}`;

  const quickTools = [
    { path: '/report-generator', label: t(lang, 'nav.reportGenerator'), icon: FilePenLine },
    { path: '/scanner', label: t(lang, 'nav.docScanner'), icon: FileSearch },
    { path: '/ridercam', label: t(lang, 'nav.riderCam'), icon: Video },
    { path: '/collective-radar', label: t(lang, 'nav.collectiveRadar'), icon: Activity },
    { path: '/policy-radar', label: t(lang, 'nav.policyRadar'), icon: Radar },
    { path: '/verify', label: t(lang, 'nav.verifyDossier'), icon: ShieldCheck },
  ];

  return (
    <div className="max-w-4xl mx-auto py-4 sm:py-8 space-y-10">
      {/* Calm Greeting */}
      <header className="space-y-2">
        {firstName && (
          <p className="text-sm font-medium text-[var(--muted)]">
            Hi {firstName}
          </p>
        )}
        <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight text-[var(--ink)]">
          {t(lang, 'home.title')}
        </h1>
        <p className="text-sm sm:text-base text-[var(--muted)] max-w-xl leading-relaxed">
          {t(lang, 'home.subtitle')}
        </p>
      </header>

      {/* Quiet Contextual Notice (shown only when relevant) */}
      {quietNotice && (
        <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--card-subtle)] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            {quietNotice.kind === 'deadline' ? (
              <Clock className="w-4 h-4 text-[var(--amber)] shrink-0 mt-0.5" />
            ) : (
              <Bell className="w-4 h-4 text-[var(--amber)] shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 space-y-0.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                {t(lang, 'home.noticeHeading')}
              </div>
              <p className="text-sm text-[var(--ink)] leading-snug">{quietNotice.text}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(quietNotice.to)}
            className="h-9 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--surface)] shrink-0 whitespace-nowrap"
          >
            <span>{quietNotice.actionLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3 Big Primary Action Cards */}
      <section aria-label="Main actions" className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        <button
          type="button"
          onClick={() => navigate('/report')}
          className="group rounded-3xl border border-[var(--amber)] bg-[var(--card)] p-6 text-left flex flex-col justify-between gap-6 transition-colors hover:bg-[var(--card-subtle)] cursor-pointer min-h-[210px]"
        >
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FF8500]/15 text-[#FF8500] flex items-center justify-center">
              <MessageSquarePlus className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display font-bold text-xl tracking-tight text-[var(--ink)]">
                {t(lang, 'home.actionReportTitle')}
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                {t(lang, 'home.actionReportDesc')}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#FF8500]">
            <span>Start now</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/payout-auditor')}
          className="group rounded-3xl border border-[var(--border-strong)] bg-[var(--card)] p-6 text-left flex flex-col justify-between gap-6 transition-colors hover:bg-[var(--card-subtle)] cursor-pointer min-h-[210px]"
        >
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--navy)]/10 dark:bg-white/10 text-[var(--navy)] dark:text-[var(--ink)] flex items-center justify-center">
              <ReceiptIndianRupee className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display font-bold text-xl tracking-tight text-[var(--ink)]">
                {t(lang, 'home.actionPayoutTitle')}
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                {t(lang, 'home.actionPayoutDesc')}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
            <span>Open checker</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/cases')}
          className="group rounded-3xl border border-[var(--border-strong)] bg-[var(--card)] p-6 text-left flex flex-col justify-between gap-6 transition-colors hover:bg-[var(--card-subtle)] cursor-pointer min-h-[210px]"
        >
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--verified)]/12 text-[var(--verified)] flex items-center justify-center">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display font-bold text-xl tracking-tight text-[var(--ink)]">
                {t(lang, 'home.actionCasesTitle')}
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                {t(lang, 'home.actionCasesDesc')}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-mono-data font-semibold text-[var(--muted)] tabular-nums">
              {openCountLabel}
            </span>
            <ArrowRight className="w-4 h-4 text-[var(--ink)] transition-transform group-hover:translate-x-0.5 shrink-0" />
          </div>
        </button>
      </section>

      {/* Quiet Quick Links Strip */}
      <section className="pt-4 border-t border-[var(--border)] space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          {t(lang, 'home.moreTitle')}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {quickTools.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className="h-12 px-3.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-subtle)] hover:border-[var(--border-strong)] flex items-center gap-2.5 text-left text-sm font-semibold text-[var(--ink)] transition-colors cursor-pointer"
              >
                <Icon className="w-4 h-4 text-[var(--muted)] shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
