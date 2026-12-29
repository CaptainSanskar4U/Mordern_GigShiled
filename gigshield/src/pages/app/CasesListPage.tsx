import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  MessageSquarePlus,
  Paperclip,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DemoTag, EmptyState, ErrorState } from '../../components/ui/Primitives';
import type { AssignedAgent, CaseAnalysis } from '../../lib/ai-agent-logic';
import { CASE_CATEGORY_LABELS } from '../../lib/case-logic';
import {
  CASE_STATUS_ORDER,
  computeCaseSla,
  matchPolicyAlertsToPlatform,
  type CaseStatus,
} from '../../lib/case-lifecycle';
import type { PolicyAlert } from '../../lib/policy-radar-data';
import { t } from '../../lib/i18n';
import type { CaseCategory } from '../../lib/validators';

interface CaseListItem {
  id: string;
  caseCode: string;
  title: string;
  category: CaseCategory;
  status?: CaseStatus;
  platform?: string;
  incidentDate?: string;
  createdAt: string;
  isDemo: boolean;
  updatedAt: string;
  evidence: Array<{ id: string }>;
  assignedAgent: AssignedAgent;
  agentAnalysis: CaseAnalysis;
  analysisOutdated?: boolean;
}

export const CasesListPage: React.FC = () => {
  const { authFetch, navigate, lang } = useApp();
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [alerts, setAlerts] = useState<PolicyAlert[]>([]);
  const [statusFilter, setStatusFilter] = useState<CaseStatus | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCases = async () => {
    setLoading(true);
    setError('');
    try {
      const [caseRes, radarRes] = await Promise.all([
        authFetch('/api/v1/cases'),
        authFetch('/api/v1/policy-radar'),
      ]);
      const data = await caseRes.json();
      if (!caseRes.ok) {
        setError(data?.error?.message || 'Could not load your cases.');
        return;
      }
      setCases(Array.isArray(data.cases) ? data.cases : []);
      if (radarRes.ok) {
        const rd = await radarRes.json();
        setAlerts(Array.isArray(rd.alerts) ? rd.alerts : []);
      }
    } catch {
      setError('Server unreachable right now. Try again shortly.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCases();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredCases = useMemo(() => {
    if (statusFilter === 'all') return cases;
    return cases.filter((c) => (c.status || 'draft') === statusFilter);
  }, [cases, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">{t(lang, 'cases.title')}</h1>
          <p className="text-sm text-[var(--muted)] mt-0.5">{t(lang, 'cases.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/report')}
          className="gs-btn-primary h-11 px-5 rounded-xl font-display font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4" />
          <span>{t(lang, 'cases.newReport')}</span>
        </button>
      </div>

      {/* Status Filter Pills */}
      {!loading && !error && cases.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter cases by status">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-[var(--navy)] text-white border-[var(--navy)] dark:bg-[#FF8500] dark:text-[#0B0E14] dark:border-[#FF8500]'
                : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            {t(lang, 'cases.allStatuses')} ({cases.length})
          </button>
          {CASE_STATUS_ORDER.map((st) => {
            const count = cases.filter((c) => (c.status || 'draft') === st).length;
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                  active
                    ? 'bg-[var(--navy)] text-white border-[var(--navy)] dark:bg-[#FF8500] dark:text-[#0B0E14] dark:border-[#FF8500]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {t(lang, `status.${st}`)} ({count})
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-28 rounded-2xl border border-[var(--border)] bg-[var(--card)] animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={loadCases} />
      ) : filteredCases.length === 0 ? (
        <EmptyState
          title={cases.length === 0 ? 'No cases yet' : 'No cases match this status'}
          body={
            cases.length === 0
              ? 'Complete the guided incident form to capture what happened, upload evidence, and build a verifiable dossier.'
              : 'Choose another status filter above or start a new incident report.'
          }
          actionLabel={cases.length === 0 ? 'Start New Report' : 'Show all cases'}
          onAction={() => (cases.length === 0 ? navigate('/report') : setStatusFilter('all'))}
        />
      ) : (
        <div className="space-y-3">
          {filteredCases.map((c) => {
            const status = c.status || 'draft';
            const steps = c.agentAnalysis?.actionPlan || [];
            const done = steps.filter((s) => s.done).length;
            const pct = steps.length > 0 ? Math.round((done / steps.length) * 100) : 0;
            const sla = computeCaseSla({
              category: c.category,
              status,
              incidentDate: c.incidentDate,
              createdAt: c.createdAt,
            });
            const matchedAlerts = matchPolicyAlertsToPlatform(c.platform, alerts);

            return (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate(`/cases/${c.id}`)}
                className="w-full text-left rounded-2xl border border-[var(--border)] bg-[var(--card)] hover:border-[#FF8500] p-5 transition-colors cursor-pointer space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--muted)] font-mono-data">
                      <span className="font-semibold text-[var(--ink)]">{c.caseCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold uppercase ${
                        status === 'resolved'
                          ? 'text-[var(--verified)]'
                          : status === 'escalated'
                            ? 'text-[var(--sos)]'
                            : 'text-[var(--amber)]'
                      }`}>
                        {t(lang, `status.${status}`)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{CASE_CATEGORY_LABELS[c.category] || 'Incident'}</span>
                      {c.platform && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{c.platform}</span>
                        </>
                      )}
                      {c.isDemo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <DemoTag />
                        </>
                      )}
                    </div>
                    <h2 className="font-display font-bold text-lg text-[var(--ink)] truncate">{c.title}</h2>
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF8500] shrink-0">
                    <span>Open workspace</span>
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>

                {matchedAlerts.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--sos)]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t(lang, 'cases.policyRiskBadge')} ({matchedAlerts.length})</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)] text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--muted)]">
                    <span className="inline-flex items-center gap-1.5 text-[var(--ink)] font-medium">
                      <Sparkles className="w-3.5 h-3.5 text-[#FF8500]" />
                      {c.assignedAgent?.name || 'Case Specialist'}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Paperclip className="w-3.5 h-3.5" />
                      {c.evidence.length} file{c.evidence.length === 1 ? '' : 's'}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--verified)]" />
                      {done}/{steps.length} steps ({pct}%)
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 font-mono-data text-[11px] font-semibold ${
                      sla.urgency === 'overdue'
                        ? 'text-[var(--sos)]'
                        : sla.urgency === 'warning'
                          ? 'text-[var(--amber)]'
                          : sla.urgency === 'closed'
                            ? 'text-[var(--verified)]'
                            : 'text-[var(--muted)]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {sla.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
