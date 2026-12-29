import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FlaskConical,
  Loader2,
  Mail,
  Play,
  Radar,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { t } from '../../lib/i18n';
import type {
  PlatformCatalogEntry,
  PolicyAlert,
  PolicySnapshot,
} from '../../lib/policy-radar-data';
import {
  buildSideBySideClauseDiff,
  type PolicySchedulerState,
} from '../../lib/policy-diff-logic';

function categoryLabel(cat: PlatformCatalogEntry['category']): string {
  if (cat === 'food_delivery') return 'Food delivery';
  if (cat === 'quick_commerce') return 'Quick commerce';
  return 'Mobility & rides';
}

export const PolicyRadarPage: React.FC = () => {
  const { authFetch, pushToast, navigate, lang } = useApp();

  const [platforms, setPlatforms] = useState<PlatformCatalogEntry[]>([]);
  const [snapshotsByPlatform, setSnapshotsByPlatform] = useState<Record<string, PolicySnapshot[]>>({});
  const [alerts, setAlerts] = useState<PolicyAlert[]>([]);
  const [scheduler, setScheduler] = useState<PolicySchedulerState | null>(null);
  const [selectedPlatformId, setSelectedPlatformId] = useState<string>('swiggy');
  const [loading, setLoading] = useState(true);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [runningCycle, setRunningCycle] = useState(false);
  const [simulatingDiff, setSimulatingDiff] = useState(false);
  const [savingScheduler, setSavingScheduler] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const loadRadar = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [radarRes, schedRes] = await Promise.all([
        authFetch('/api/v1/policy-radar'),
        authFetch('/api/v1/policy-radar/scheduler'),
      ]);
      const data = await radarRes.json();
      if (!radarRes.ok) throw new Error(data?.error?.message || 'Could not load Policy Radar.');
      setPlatforms(data.platforms || []);
      setSnapshotsByPlatform(data.snapshotsByPlatform || {});
      setAlerts(data.alerts || []);
      if (schedRes.ok) {
        const sData = await schedRes.json();
        setScheduler(sData.scheduler || null);
      }
      if (data.platforms?.length && !data.platforms.some((p: PlatformCatalogEntry) => p.id === selectedPlatformId)) {
        setSelectedPlatformId(data.platforms[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load policy data.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, selectedPlatformId]);

  useEffect(() => {
    void loadRadar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedPlatform = platforms.find((p) => p.id === selectedPlatformId) || platforms[0] || null;
  const platformSnapshots = selectedPlatform ? snapshotsByPlatform[selectedPlatform.id] || [] : [];
  const latestSnapshot = platformSnapshots[0] || null;
  const previousSnapshot = platformSnapshots[1] || null;
  const unreadCount = alerts.filter((a) => !a.read).length;

  const sideBySide = useMemo(() => {
    if (!selectedPlatform || !latestSnapshot || !previousSnapshot) return null;
    return buildSideBySideClauseDiff(previousSnapshot, latestSnapshot, selectedPlatform.name);
  }, [selectedPlatform, latestSnapshot, previousSnapshot]);

  const handleLiveCheck = async (platformId: string) => {
    setCheckingId(platformId);
    setErrorMsg('');
    try {
      const res = await authFetch(`/api/v1/policy-radar/${encodeURIComponent(platformId)}/check`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Live policy check failed.');
      setSnapshotsByPlatform((prev) => ({
        ...prev,
        [platformId]: data.snapshots || [],
      }));
      setAlerts(data.alerts || []);
      if (data.alert) {
        pushToast(`Confirmed policy update alert created for ${data.platform?.name || platformId}.`, 'info');
      } else {
        pushToast(
          `Snapshot captured for ${data.platform?.name || platformId}. No unverified alert generated.`,
          'success'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live check failed.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
    } finally {
      setCheckingId(null);
    }
  };

  const handleUpdateScheduler = async (patch: { enabled?: boolean; intervalMinutes?: number }) => {
    setSavingScheduler(true);
    try {
      const res = await authFetch('/api/v1/policy-radar/scheduler', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not update watcher settings.');
      setScheduler(data.scheduler);
      pushToast('Autonomous policy watcher updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSavingScheduler(false);
    }
  };

  const handleRunScheduledNow = async () => {
    setRunningCycle(true);
    setErrorMsg('');
    try {
      const res = await authFetch('/api/v1/policy-radar/scheduler/run', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Scheduled cycle failed.');
      setScheduler(data.scheduler);
      if (data.snapshotsByPlatform) setSnapshotsByPlatform(data.snapshotsByPlatform);
      pushToast(`Cycle complete for ${data.cycle?.platformName || 'platform'}: ${data.cycle?.status}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cycle run failed.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
    } finally {
      setRunningCycle(false);
    }
  };

  const handleSimulateDemoDiff = async (platformId: string) => {
    setSimulatingDiff(true);
    setErrorMsg('');
    try {
      const res = await authFetch(`/api/v1/policy-radar/${encodeURIComponent(platformId)}/demo-diff`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not run sample comparison.');
      setSnapshotsByPlatform((prev) => ({
        ...prev,
        [platformId]: data.snapshots || [],
      }));
      if (data.scheduler) setScheduler(data.scheduler);
      setShowAdvanced(true);
      pushToast(
        `[Sample Comparison] Side-by-side diff logged at Transparency Log #${data.logEntry?.index}.`,
        'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sample comparison failed.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
    } finally {
      setSimulatingDiff(false);
    }
  };

  const handleMarkAlertRead = async (alertId: string) => {
    try {
      const res = await authFetch(`/api/v1/policy-radar/alerts/${encodeURIComponent(alertId)}/read`, {
        method: 'PATCH',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not update alert.');
      setAlerts(data.alerts || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to mark alert read.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">{t(lang, 'nav.policyRadar')}</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Stay updated when Swiggy, Zomato, Uber, or other apps change their rules, with links to official pages.
          </p>
        </div>
        {selectedPlatform && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={checkingId !== null}
              onClick={() => void handleLiveCheck(selectedPlatform.id)}
              className="gs-btn-primary h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {checkingId === selectedPlatform.id ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {checkingId === selectedPlatform.id
                  ? `Checking ${selectedPlatform.name}…`
                  : 'Check for updates'}
              </span>
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--sos)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--sos)]"
        >
          {errorMsg}
        </div>
      )}

      {/* Verified Alerts Panel */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-semibold text-base flex items-center gap-2">
            <Bell className="w-4 h-4 text-[var(--amber)]" />
            <span>Verified Alerts</span>
          </h2>
          <span className="text-xs font-mono-data text-[var(--muted)]">
            {unreadCount} unread · {alerts.length} total
          </span>
        </div>

        {alerts.length === 0 ? (
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            No confirmed harmful policy alerts have been triggered yet. Policy Radar only creates alerts when a live check confirms a material change on an official platform or government domain.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {alerts.map((alert) => (
              <li key={alert.id} className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold uppercase tracking-wide ${
                        alert.severity === 'high' ? 'text-[var(--sos)]' : 'text-[var(--amber)]'
                      }`}
                    >
                      {alert.severity} impact
                    </span>
                    <span className="text-[var(--muted)]">·</span>
                    <span className="font-mono-data text-[var(--muted)]">{alert.publishedDate}</span>
                    <span className="text-[var(--muted)]">·</span>
                    <span className="text-[var(--verified)] font-medium">Confirmed official source</span>
                  </div>
                  <p className={`text-sm font-semibold ${alert.read ? 'text-[var(--muted)]' : 'text-[var(--ink)]'}`}>
                    {alert.title}
                  </p>
                  <p className="text-xs text-[var(--muted)] leading-relaxed">{alert.summary}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
                    <span className="text-[var(--muted)]">
                      Affects: {alert.affectedWorkerTypes.join(', ')}
                    </span>
                    <a
                      href={alert.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--ink)] underline inline-flex items-center gap-1"
                    >
                      Official source <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                {!alert.read && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAlertRead(alert.id)}
                    className="h-8 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 hover:bg-[var(--card-subtle)]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {loading ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading platform policy catalog…</span>
        </div>
      ) : (
        <>
          {/* Platform Selector */}
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select platform">
            {platforms.map((plat) => {
              const active = plat.id === selectedPlatform?.id;
              return (
                <button
                  key={plat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedPlatformId(plat.id)}
                  className={`h-9 px-3.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--navy)] text-white border-[var(--navy)] dark:bg-[#FF8500] dark:text-[#0B0E14] dark:border-[#FF8500]'
                      : 'bg-[var(--card)] text-[var(--ink)] border-[var(--border)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {plat.name}
                </button>
              );
            })}
          </div>

          {selectedPlatform && latestSnapshot && (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-5 items-start">
              {/* Main Policy Brief & Side-by-Side Diff */}
              <div className="space-y-5 min-w-0">
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div>
                      <h2 className="font-display font-bold text-xl">{selectedPlatform.name}</h2>
                      <p className="text-xs text-[var(--muted)] mt-0.5">
                        {categoryLabel(selectedPlatform.category)} · Published: {latestSnapshot.publishedDate}
                      </p>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        latestSnapshot.verificationStatus === 'confirmed'
                          ? 'text-[var(--verified)]'
                          : 'text-[var(--amber)]'
                      }`}
                    >
                      {latestSnapshot.verificationStatus === 'confirmed' ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                      <span>
                        {latestSnapshot.sourceTitle.includes('[Sample Comparison]')
                          ? '[Sample Comparison] Simulated Revision'
                          : latestSnapshot.verificationStatus === 'confirmed'
                            ? 'Confirmed official source'
                            : 'Unverified — verify directly'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                      Plain-language summary
                    </h3>
                    <p className="text-sm leading-relaxed text-[var(--ink)]">{latestSnapshot.summaryPlain}</p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                      Key clauses & references
                    </h3>
                    <ul className="list-disc pl-5 space-y-1.5 text-sm text-[var(--ink)]">
                      {latestSnapshot.keyClauses.map((clause, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {clause}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-[var(--muted)]">
                    <a
                      href={latestSnapshot.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--ink)] underline inline-flex items-center gap-1"
                    >
                      Open {latestSnapshot.sourceTitle} <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <span className="font-mono-data">
                      Captured {new Date(latestSnapshot.fetchedAt).toLocaleString()}
                    </span>
                  </div>
                </section>

                {/* Progressive Disclosure: Clause Comparison Summary + Expandable Diff */}
                {sideBySide && (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--card-subtle)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--ink)] font-medium">
                      Latest comparison:{' '}
                      <span className="text-[var(--verified)] font-semibold">{sideBySide.counts.added} added</span>,{' '}
                      <span className="text-[var(--sos)] font-semibold">{sideBySide.counts.removed} removed</span>,{' '}
                      <span className="text-[var(--amber)] font-semibold">{sideBySide.counts.modified} changed</span>.
                      {latestSnapshot.sourceTitle.includes('[Sample Comparison]') && (
                        <span className="ml-1.5 font-mono-data text-[var(--amber)]">[Sample Comparison]</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAdvanced(true)}
                      className="font-semibold text-[var(--ink)] underline cursor-pointer"
                    >
                      View full comparison
                    </button>
                  </div>
                )}
              </div>

              {/* Right Column: Official Links & Snapshot History */}
              <aside className="space-y-4">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Official Sources
                  </h3>
                  <ul className="space-y-2 text-sm">
                    {selectedPlatform.officialSources.map((src) => (
                      <li key={src.url}>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[var(--ink)] hover:underline font-medium"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                          <span>{src.label}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                  {selectedPlatform.grievanceEmail && (
                    <div className="pt-2 border-t border-[var(--border)]">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)] mb-1">
                        Public grievance desk
                      </p>
                      <a
                        href={`mailto:${selectedPlatform.grievanceEmail}`}
                        className="text-xs font-mono-data inline-flex items-center gap-1.5 text-[var(--ink)] hover:underline break-all"
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0 text-[var(--muted)]" />
                        <span>{selectedPlatform.grievanceEmail}</span>
                      </a>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Recorded Snapshots ({platformSnapshots.length})
                  </h3>
                  <ul className="divide-y divide-[var(--border)]">
                    {platformSnapshots.map((snap, idx) => (
                      <li key={snap.id} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                        <p className="text-xs font-semibold">
                          {idx === 0 ? 'Latest' : `Snapshot ${platformSnapshots.length - idx}`} ·{' '}
                          {snap.sourceTitle.includes('[Sample Comparison]')
                            ? 'Sample Diff'
                            : snap.verificationStatus === 'confirmed'
                              ? 'Verified'
                              : 'Unverified'}
                        </p>
                        <p className="text-[11px] font-mono-data text-[var(--muted)]">
                          {new Date(snap.fetchedAt).toLocaleString()}
                        </p>
                        <p className="text-[11px] text-[var(--muted)] truncate">{snap.publishedDate}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </aside>
            </div>
          )}
          {/* Progressive Disclosure Toggle: Auto-Check Settings & Compare Demo */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              aria-controls="policy-advanced-panel"
              className="h-10 px-4 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] hover:bg-[var(--card-subtle)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 text-[#FF8500]" />
              <span>{showAdvanced ? 'Hide Auto-Check Settings & Compare Demo' : 'Auto-Check Settings & Compare Demo'}</span>
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {showAdvanced && (
            <div id="policy-advanced-panel" className="space-y-5">
              {/* Autonomous Policy Watcher Strip */}
              {scheduler && (
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Clock className="w-4 h-4 text-[#FF8500]" />
                        <h2 className="font-display font-semibold text-base">{t(lang, 'policy.watcherTitle')}</h2>
                        <span
                          className={`font-mono-data text-[11px] font-bold uppercase ${
                            scheduler.enabled ? 'text-[var(--verified)]' : 'text-[var(--muted)]'
                          }`}
                        >
                          {scheduler.enabled ? 'Scheduled' : 'Paused'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--muted)] font-mono-data">
                        Last run: {scheduler.lastRunAt ? new Date(scheduler.lastRunAt).toLocaleString() : 'Never yet'}
                        {' · '}
                        Next run: {scheduler.nextRunAt ? new Date(scheduler.nextRunAt).toLocaleString() : 'Paused'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer pr-1">
                        <input
                          type="checkbox"
                          checked={scheduler.enabled}
                          disabled={savingScheduler}
                          onChange={(e) => void handleUpdateScheduler({ enabled: e.target.checked })}
                          className="w-4 h-4 accent-[#FF8500] cursor-pointer"
                        />
                        <span>Auto-watch</span>
                      </label>

                      <select
                        aria-label="Watcher interval"
                        value={scheduler.intervalMinutes}
                        disabled={savingScheduler}
                        onChange={(e) => void handleUpdateScheduler({ intervalMinutes: Number(e.target.value) })}
                        className="h-9 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-mono-data font-semibold"
                      >
                        <option value={15}>Every 15m</option>
                        <option value={60}>Every 60m</option>
                        <option value={360}>Every 6h</option>
                      </select>

                      <button
                        type="button"
                        disabled={runningCycle}
                        onClick={() => void handleRunScheduledNow()}
                        className="h-9 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)] disabled:opacity-60"
                      >
                        {runningCycle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                        <span>Run Scheduled Cycle Now</span>
                      </button>

                      {selectedPlatform && (
                        <button
                          type="button"
                          disabled={simulatingDiff}
                          onClick={() => void handleSimulateDemoDiff(selectedPlatform.id)}
                          className="h-9 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--card)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)] disabled:opacity-60"
                        >
                          {simulatingDiff ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FlaskConical className="w-3.5 h-3.5 text-[var(--amber)]" />
                          )}
                          <span>Simulate Policy Shift Compare</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {scheduler.cycles.length > 0 && (
                    <div className="pt-3 border-t border-[var(--border)] space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Recent Auto-Check History ({scheduler.cycles.length})
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-[var(--border)] text-left text-[var(--muted)]">
                              <th className="py-1.5 pr-3 font-semibold">Platform</th>
                              <th className="py-1.5 pr-3 font-semibold">Trigger</th>
                              <th className="py-1.5 pr-3 font-semibold">Diff</th>
                              <th className="py-1.5 pr-3 font-semibold">Log</th>
                              <th className="py-1.5 text-right font-semibold">Time</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border)]">
                            {scheduler.cycles.slice(0, 5).map((cyc) => (
                              <tr key={cyc.id} className="h-9">
                                <td className="py-1.5 pr-3 font-semibold whitespace-nowrap">{cyc.platformName}</td>
                                <td className="py-1.5 pr-3 font-mono-data text-[11px] whitespace-nowrap">
                                  {cyc.trigger === 'demo_diff' ? (
                                    <span className="text-[var(--amber)]">[Sample Comparison]</span>
                                  ) : (
                                    cyc.trigger
                                  )}
                                </td>
                                <td className="py-1.5 pr-3 font-mono-data text-[11px] whitespace-nowrap">
                                  +{cyc.diffCounts.added} / -{cyc.diffCounts.removed} / ~{cyc.diffCounts.modified}
                                </td>
                                <td className="py-1.5 pr-3 font-mono-data text-[11px] whitespace-nowrap">
                                  {typeof cyc.logIndex === 'number' ? (
                                    <button
                                      type="button"
                                      onClick={() => navigate('/verify')}
                                      className="text-[var(--verified)] underline cursor-pointer"
                                    >
                                      Log #{cyc.logIndex}
                                    </button>
                                  ) : (
                                    <span className="text-[var(--muted)]">—</span>
                                  )}
                                </td>
                                <td className="py-1.5 text-right font-mono-data text-[10px] text-[var(--muted)] whitespace-nowrap">
                                  {new Date(cyc.at).toLocaleString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Side-by-Side Clause Diff Viewer */}
              {selectedPlatform && latestSnapshot && (
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Radar className="w-4 h-4 text-[var(--amber)]" />
                      <h3 className="font-display font-semibold text-base">Side-by-Side Clause Diff</h3>
                    </div>
                    {sideBySide && (
                      <span className="font-mono-data text-[11px] text-[var(--muted)]">
                        <span className="text-[var(--verified)] font-semibold">+{sideBySide.counts.added} added</span>
                        {' · '}
                        <span className="text-[var(--sos)] font-semibold">-{sideBySide.counts.removed} removed</span>
                        {' · '}
                        <span className="text-[var(--amber)] font-semibold">~{sideBySide.counts.modified} modified</span>
                      </span>
                    )}
                  </div>

                  {!sideBySide ? (
                    <div className="space-y-2 text-sm text-[var(--muted)] leading-relaxed">
                      <p>
                        {latestSnapshot.comparisonLimitation ||
                          'Only one snapshot exists for this platform so far.'}
                      </p>
                      <p className="text-xs">
                        Click <strong className="text-[var(--ink)]">Simulate Policy Shift Compare</strong> above to test a labeled <span className="font-mono-data">[Sample Comparison]</span> diff and see it sealed into the transparency log.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {latestSnapshot.diff?.whyItMatters && (
                        <p className="text-xs leading-relaxed text-[var(--ink)] bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3">
                          {latestSnapshot.diff.whyItMatters}
                        </p>
                      )}

                      <div className="space-y-2.5">
                        {sideBySide.rows.map((row, idx) => (
                          <div
                            key={idx}
                            className={`rounded-xl border p-3 text-xs space-y-2 ${
                              row.status === 'removed'
                                ? 'border-[var(--sos)]/40 bg-[var(--sos)]/5'
                                : row.status === 'added'
                                  ? 'border-[var(--verified)]/40 bg-[var(--verified)]/5'
                                  : row.status === 'modified'
                                    ? 'border-[var(--amber)]/50 bg-[var(--amber)]/5'
                                    : 'border-[var(--border)] bg-[var(--surface)]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`font-mono-data text-[10px] font-bold uppercase ${
                                  row.status === 'removed'
                                    ? 'text-[var(--sos)]'
                                    : row.status === 'added'
                                      ? 'text-[var(--verified)]'
                                      : row.status === 'modified'
                                        ? 'text-[var(--amber)]'
                                        : 'text-[var(--muted)]'
                                }`}
                              >
                                {row.status}
                              </span>
                              {row.impactNote && (
                                <span className="text-[11px] text-[var(--muted)]">{row.impactNote}</span>
                              )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div className="space-y-0.5">
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                                  Previous version
                                </div>
                                <p className="leading-relaxed text-[var(--ink)]">
                                  {row.beforeText || <span className="text-[var(--muted)] italic">— Not in previous snapshot</span>}
                                </p>
                              </div>
                              <div className="space-y-0.5 md:border-l md:border-[var(--border)] md:pl-3">
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                                  Latest version
                                </div>
                                <p className="leading-relaxed text-[var(--ink)]">
                                  {row.afterText || <span className="text-[var(--muted)] italic">— Removed from latest snapshot</span>}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
