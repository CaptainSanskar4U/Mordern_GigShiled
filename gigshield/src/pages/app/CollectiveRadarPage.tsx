import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { t } from '../../lib/i18n';
import type { CollectiveInsightsResult } from '../../lib/collective-radar-logic';
import { formatInr } from '../../lib/payout-auditor-logic';

export const CollectiveRadarPage: React.FC = () => {
  const { authFetch, lang, navigate } = useApp();

  const [platform, setPlatform] = useState('all');
  const [city, setCity] = useState('all');
  const [includeBenchmark, setIncludeBenchmark] = useState(true);
  const [data, setData] = useState<CollectiveInsightsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const qs = new URLSearchParams({
        platform,
        city,
        includeBenchmark: String(includeBenchmark),
      });
      const res = await authFetch(`/api/v1/collective-radar?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Could not load Collective Anomaly Radar.');
      setData(json as CollectiveInsightsResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to fetch anonymized insights.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, platform, city, includeBenchmark]);

  useEffect(() => {
    void loadInsights();
  }, [loadInsights]);

  const maxWeeklyCount = data ? Math.max(1, ...data.weeklyTrend.map((w) => w.count)) : 1;
  const maxShortfall = data
    ? Math.max(0, ...data.clusters.map((c) => c.medianShortfallInr))
    : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--verified)]">
            <Lock className="w-3.5 h-3.5" />
            <span>100% anonymous · No names or phone numbers shown</span>
          </div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            {t(lang, 'collective.title')}
          </h1>
          <p className="text-sm text-[var(--muted)] max-w-2xl leading-relaxed">
            {t(lang, 'collective.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadInsights()}
          disabled={loading}
          className="h-10 px-4 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-[var(--card-subtle)] shrink-0 disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          <span>Refresh</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--sos)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--sos)]"
        >
          {errorMsg}
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Checking shared patterns…</span>
        </div>
      ) : data ? (
        <>
          {/* Plain-English Pattern Cards */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[#FF8500]" />
                <span>What riders are reporting</span>
              </h2>
              <span className="text-xs text-[var(--muted)]">
                Includes labeled sample data alongside live cases
              </span>
            </div>

            {data.clusters.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 text-sm text-[var(--muted)]">
                Not enough reports yet to show a group pattern safely. We only show trends when at least {data.kAnonymityMin} riders report the same issue.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.clusters.map((cluster) => (
                  <article
                    key={cluster.key}
                    className={`rounded-2xl border bg-[var(--card)] p-5 space-y-3 ${
                      cluster.severity === 'spike'
                        ? 'border-[var(--sos)]'
                        : cluster.severity === 'elevated'
                          ? 'border-[var(--amber)]'
                          : 'border-[var(--border)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span
                            className={
                              cluster.severity === 'spike'
                                ? 'text-[var(--sos)]'
                                : cluster.severity === 'elevated'
                                  ? 'text-[var(--amber)]'
                                  : 'text-[var(--muted)]'
                            }
                          >
                            {cluster.severity === 'spike'
                              ? 'Sudden spike'
                              : cluster.severity === 'elevated'
                                ? 'Rising reports'
                                : 'Normal level'}
                          </span>
                          <span className="text-[var(--muted)]">·</span>
                          <span className="text-[var(--muted)]">{cluster.cityBucket}</span>
                        </div>
                        <h3 className="font-display font-bold text-lg leading-snug">
                          {cluster.reportCount} {cluster.platform} riders in {cluster.cityBucket}
                        </h3>
                      </div>

                      {cluster.medianShortfallInr > 0 && (
                        <div className="text-right shrink-0">
                          <div className="font-mono-data font-bold text-lg">{formatInr(cluster.medianShortfallInr)}</div>
                          <div className="text-[10px] text-[var(--muted)]">typical loss</div>
                        </div>
                      )}
                    </div>

                    <p className="text-sm text-[var(--ink)] leading-relaxed">{cluster.summary}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)] text-xs">
                      <span className="text-[var(--muted)] font-mono-data">
                        {cluster.liveCount} live · {cluster.benchmarkCount} sample
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate('/report')}
                        className="font-semibold text-[var(--ink)] underline cursor-pointer"
                      >
                        Report a similar issue
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Privacy One-Liner + Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[var(--muted)] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[var(--verified)] shrink-0" />
              <span>Small groups (fewer than {data.kAnonymityMin} riders) are automatically hidden to protect privacy.</span>
            </p>
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-expanded={showDetails}
              aria-controls="collective-details-panel"
              className="h-10 px-4 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] hover:bg-[var(--card-subtle)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Activity className="w-3.5 h-3.5 text-[#FF8500]" />
              <span>{showDetails ? 'Hide Details & Privacy Math' : 'Details & Privacy Math'}</span>
              {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {showDetails && (
            <div id="collective-details-panel" className="space-y-5">
              {/* Filters & Provenance Toggle */}
              <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs font-semibold flex items-center gap-2">
                    <span className="text-[var(--muted)]">Platform</span>
                    <select
                      value={platform}
                      onChange={(e) => setPlatform(e.target.value)}
                      className="h-9 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-semibold"
                    >
                      <option value="all">All platforms</option>
                      {(data?.availablePlatforms || []).map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs font-semibold flex items-center gap-2">
                    <span className="text-[var(--muted)]">City</span>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="h-9 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-semibold"
                    >
                      <option value="all">All cities</option>
                      {(data?.availableCities || []).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeBenchmark}
                    onChange={(e) => setIncludeBenchmark(e.target.checked)}
                    className="w-4 h-4 accent-[#FF8500] cursor-pointer"
                  />
                  <span>Include labeled benchmark cohort</span>
                </label>
              </section>

              {/* KPI Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Total Signals
                  </div>
                  <div className="font-display font-bold text-2xl font-mono-data">{data.totalSignals}</div>
                  <div className="text-[11px] text-[var(--muted)] font-mono-data">
                    {data.liveSignalsCount} live · {data.benchmarkSignalsCount} benchmark
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Active Spikes (≥ 2×)
                  </div>
                  <div
                    className={`font-display font-bold text-2xl font-mono-data ${
                      data.spikes.length > 0 ? 'text-[var(--sos)]' : 'text-[var(--verified)]'
                    }`}
                  >
                    {data.spikes.length}
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    {data.clusters.length} published cohort{data.clusters.length === 1 ? '' : 's'}
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Suppressed (k &lt; 3)
                  </div>
                  <div className="font-display font-bold text-2xl font-mono-data text-[var(--verified)]">
                    {data.suppressedMicroClusters}
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">Hidden to prevent re-identification</div>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Peak Median Shortfall
                  </div>
                  <div className="font-display font-bold text-2xl font-mono-data">
                    {maxShortfall > 0 ? formatInr(maxShortfall) : '—'}
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">Per affected cohort</div>
                </div>
              </div>

              {/* Provenance Disclaimer */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--card-subtle)] px-4 py-2.5 text-xs text-[var(--muted)] flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-[var(--ink)]">Honest provenance:</strong> Live cases from this workspace are tagged{' '}
                  <span className="font-mono-data text-[var(--verified)]">LIVE</span>. Pre-seeded regional rows are explicitly tagged{' '}
                  <span className="font-mono-data text-[var(--amber)]">BENCHMARK</span> so systemic spike detection is inspectable immediately.
                </span>
                <span className="font-mono-data text-[11px]">Uncheck benchmark above for live-only view</span>
              </div>

              {/* Weekly Trend Bars & Breakdown Tables */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <section className="lg:col-span-7 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-semibold text-base flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#FF8500]" />
                      <span>Weekly Signal Volume</span>
                    </h2>
                    <span className="text-[11px] font-mono-data text-[var(--muted)]">ISO weeks</span>
                  </div>

                  {data.weeklyTrend.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">No weekly trend points for current filter.</p>
                  ) : (
                    <div className="space-y-3 pt-1">
                      {data.weeklyTrend.map((point) => {
                        const widthPct = Math.max(6, Math.round((point.count / maxWeeklyCount) * 100));
                        return (
                          <div key={point.weekBucket} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-mono-data">
                              <span className="font-semibold">{point.weekBucket}</span>
                              <span className="text-[var(--muted)]">
                                {point.count} reports
                                {point.totalShortfallInr > 0 ? ` · ${formatInr(point.totalShortfallInr)} total` : ''}
                              </span>
                            </div>
                            <div className="h-3 rounded-full bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
                              <div
                                className="h-full bg-[#FF8500] rounded-full transition-all"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
                  <h2 className="font-display font-semibold text-base">Platform Breakdown</h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border)] text-left text-[var(--muted)]">
                          <th className="py-2 pr-2 font-semibold">Platform</th>
                          <th className="py-2 pr-2 text-right font-semibold">Signals</th>
                          <th className="py-2 text-right font-semibold">Median ₹</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {data.byPlatform.map((row) => (
                          <tr key={row.label} className="h-9">
                            <td className="py-1.5 pr-2 font-semibold">{row.label}</td>
                            <td className="py-1.5 pr-2 text-right font-mono-data">
                              {row.count}
                              {row.liveCount > 0 && (
                                <span className="text-[var(--verified)] text-[10px] ml-1">({row.liveCount}L)</span>
                              )}
                            </td>
                            <td className="py-1.5 text-right font-mono-data">
                              {row.medianShortfallInr > 0 ? formatInr(row.medianShortfallInr) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-3 border-t border-[var(--border)] space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                      Issue Categories
                    </h3>
                    <ul className="space-y-1.5 text-xs">
                      {data.byCategory.map((cat) => (
                        <li key={cat.label} className="flex items-center justify-between gap-2">
                          <span className="truncate">{cat.label}</span>
                          <span className="font-mono-data text-[var(--muted)]">{cat.count}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              </div>

              {/* Privacy Guarantee Footer */}
              <section className="rounded-2xl border border-[var(--verified)]/35 bg-[var(--card)] p-4 flex items-start gap-3 text-xs">
                <ShieldCheck className="w-5 h-5 text-[var(--verified)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-semibold text-[var(--ink)]">How worker privacy is protected (k-anonymity)</div>
                  <p className="text-[var(--muted)] leading-relaxed">
                    Only coarse city buckets, platform names, issue categories, ISO week numbers, and rounded shortfall figures enter aggregation. Worker names, emails, phone numbers, exact addresses, order IDs, and narratives are stripped before aggregation. Any cluster with fewer than {data.kAnonymityMin} reports is suppressed automatically.
                  </p>
                </div>
              </section>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 text-sm text-[var(--muted)] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[var(--amber)]" />
          <span>Collective anomaly data unavailable right now.</span>
        </div>
      )}
    </div>
  );
};
