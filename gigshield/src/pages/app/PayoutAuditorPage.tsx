import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calculator,
  FilePenLine,
  FolderPlus,
  Loader2,
  ReceiptIndianRupee,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  buildDisputeSummaryFromAudit,
  calculatePayoutShortfall,
  formatInr,
  getAssumptionsForPlatform,
  type PayoutRateAssumptions,
  type PayoutTripRow,
} from '../../lib/payout-auditor-logic';
import { t } from '../../lib/i18n';

interface CaseLite {
  id: string;
  caseCode: string;
  title: string;
  platform?: string;
}

interface SavedAudit {
  id: string;
  title: string;
  platform: string;
  rows: PayoutTripRow[];
  assumptions: PayoutRateAssumptions;
  audit: ReturnType<typeof calculatePayoutShortfall>;
  updatedAt: string;
}

const PLATFORMS = ['Swiggy', 'Zomato', 'Uber India', 'Ola', 'Blinkit', 'Rapido', 'Zepto'];

export const PayoutAuditorPage: React.FC = () => {
  const { authFetch, lang, navigate, pushToast, setPendingReportPrefill } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [platform, setPlatform] = useState('Swiggy');
  const [title, setTitle] = useState('Weekly Payout Audit');
  const [rawPaste, setRawPaste] = useState('');
  const [rows, setRows] = useState<PayoutTripRow[]>([]);
  const [assumptions, setAssumptions] = useState<PayoutRateAssumptions>(() => getAssumptionsForPlatform('Swiggy'));
  const [showFlaggedOnly, setShowFlaggedOnly] = useState(false);

  const [cases, setCases] = useState<CaseLite[]>([]);
  const [targetCaseId, setTargetCaseId] = useState('');
  const [savedAudits, setSavedAudits] = useState<SavedAudit[]>([]);
  const [loading, setLoading] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sourceFileName, setSourceFileName] = useState('');
  const [warningMsg, setWarningMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [audRes, caseRes] = await Promise.all([
        authFetch('/api/v1/payout-audits'),
        authFetch('/api/v1/cases'),
      ]);
      if (audRes.ok) {
        const d = await audRes.json();
        const list: SavedAudit[] = d.audits || [];
        setSavedAudits(list);
        if (list.length > 0 && rows.length === 0) {
          setTitle(list[0].title);
          setPlatform(list[0].platform);
          setRows(list[0].rows);
          setAssumptions(list[0].assumptions);
        }
      }
      if (caseRes.ok) {
        const c = await caseRes.json();
        const list: CaseLite[] = c.cases || [];
        setCases(list);
        if (list.length > 0) setTargetCaseId(list[0].id);
      }
    } catch {
      setErrorMsg('Could not load saved payout audits.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authFetch]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // Pure deterministic recalculation on every rate adjustment (zero LLM math!)
  const audit = useMemo(() => calculatePayoutShortfall(rows, assumptions), [rows, assumptions]);
  const visibleRows = useMemo(
    () => (showFlaggedOnly ? audit.rows.filter((r) => r.anomalies.length > 0 || r.shortfall > 0.01) : audit.rows),
    [audit.rows, showFlaggedOnly]
  );

  const handleLoadSample = async () => {
    setErrorMsg('');
    setWarningMsg('');
    try {
      const res = await authFetch('/api/v1/payout-audits/sample');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not load sample.');
      setPlatform(data.platform || 'Swiggy');
      setTitle(data.title || 'Swiggy Weekly Sample');
      setRows(data.rows || []);
      setAssumptions(data.assumptions || getAssumptionsForPlatform('Swiggy'));
      setSourceFileName('swiggy-sample-10-trips.csv');
      pushToast('Loaded 10-trip Swiggy sample with underpaid fares & missing incentive.', 'info');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sample load failed.');
    }
  };

  const handleExtractPaste = async () => {
    if (!rawPaste.trim()) return;
    setExtracting(true);
    setErrorMsg('');
    setWarningMsg('');
    try {
      const res = await authFetch('/api/v1/payout-audits/extract-text', {
        method: 'POST',
        body: JSON.stringify({ rawText: rawPaste, platform }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not parse rows.');
      setRows(data.rows || []);
      setAssumptions(data.assumptions || getAssumptionsForPlatform(platform));
      setSourceFileName('pasted-statement.csv');
      pushToast(`Extracted ${data.rows.length} trip rows.`, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Parsing failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    setExtracting(true);
    setErrorMsg('');
    setWarningMsg('');
    try {
      const res = await authFetch('/api/v1/payout-audits/extract-file', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
          'X-File-Type': encodeURIComponent(file.type || 'application/octet-stream'),
          'X-Platform': encodeURIComponent(platform),
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'File extraction failed.');
      if (data.warning) setWarningMsg(data.warning);
      if (Array.isArray(data.rows) && data.rows.length > 0) {
        setRows(data.rows);
        setAssumptions(data.assumptions || getAssumptionsForPlatform(platform));
        setSourceFileName(file.name);
        pushToast(`Extracted ${data.rows.length} rows from ${file.name}.`, 'success');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not extract rows.');
    } finally {
      setExtracting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSaveToCase = async () => {
    if (rows.length === 0) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await authFetch('/api/v1/payout-audits', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || `${platform} Payout Audit`,
          platform,
          caseId: targetCaseId || undefined,
          sourceFileName: sourceFileName || undefined,
          rows,
          assumptions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not save audit.');
      setSavedAudits((prev) => [data.audit, ...prev.filter((a) => a.id !== data.audit.id)]);
      pushToast(
        targetCaseId
          ? `Saved & SHA-256 hashed into your Case Vault (${formatInr(data.audit.audit.summary.totalRecoverableShortfall)} shortfall).`
          : 'Payout audit saved.',
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDraftDispute = () => {
    if (rows.length === 0) return;
    const itemizedTable = buildDisputeSummaryFromAudit(platform, audit);
    setPendingReportPrefill({
      letterType: 'payout_dispute',
      platform,
      recipient: `Grievance Officer, ${platform}`,
      issueSummary: `My weekly ${platform} payout statement shows an estimated recoverable shortfall of ${formatInr(audit.summary.totalRecoverableShortfall)} across ${audit.summary.tripCount} audited trips.`,
      requestedAction: `Please verify the attached trip-level calculation and release the remaining balance of ${formatInr(audit.summary.totalRecoverableShortfall)} to my registered bank account.`,
      referenceIds: rows.slice(0, 5).map((r) => r.tripId).join(', '),
      evidenceDetails: `${sourceFileName || 'Payout statement'} (${audit.summary.tripCount} trips, ${audit.summary.totalDistanceKm} km)`,
      additionalDetails: itemizedTable,
      targetCaseId: targetCaseId || undefined,
    });
    pushToast('Dispute table sent to Report Generator.', 'success');
    navigate('/report-generator');
  };

  const handleDeleteAudit = async (id: string) => {
    try {
      const res = await authFetch(`/api/v1/payout-audits/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) setSavedAudits((prev) => prev.filter((a) => a.id !== id));
    } catch {}
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            {t(lang, 'payout.title')}
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1 max-w-2xl">
            {t(lang, 'payout.subtitle')} Every rupee difference is checked with exact math, not guesses.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleLoadSample()}
            className="h-10 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)]"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#FF8500]" />
            <span>Load Swiggy Sample</span>
          </button>
          <button
            type="button"
            disabled={extracting}
            onClick={() => fileRef.current?.click()}
            className="gs-btn-primary h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{extracting ? 'Extracting…' : 'Upload CSV / PDF / Image'}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,.txt,.pdf,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadFile(f);
            }}
          />
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-[var(--sos)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--sos)] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {warningMsg && (
        <div className="rounded-xl border border-[var(--amber)] bg-[var(--card)] px-4 py-3 text-xs text-[var(--ink)] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[var(--amber)] shrink-0" />
          <span>{warningMsg}</span>
        </div>
      )}

      {/* Top Input + Saved Audits */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold">Audit Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Platform</span>
              <select
                value={platform}
                onChange={(e) => {
                  const next = e.target.value;
                  setPlatform(next);
                  setAssumptions(getAssumptionsForPlatform(next));
                }}
                className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold">Or paste CSV / TSV rows directly</span>
            <textarea
              rows={3}
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              placeholder={'trip_id,date,distance_km,base_fare,surge,incentive,deduction,net_paid\nSWG-101,2026-12-20,6.5,30,0,0,40,-10'}
              className="w-full p-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-mono-data"
            />
          </label>
          <button
            type="button"
            disabled={extracting || !rawPaste.trim()}
            onClick={() => void handleExtractPaste()}
            className="h-9 px-4 rounded-xl border border-[var(--border-strong)] text-xs font-semibold cursor-pointer hover:bg-[var(--card-subtle)] disabled:opacity-50"
          >
            Parse Pasted Rows
          </button>
        </section>

        {/* Editable Rate Assumptions */}
        <section className="lg:col-span-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <div className="flex items-center gap-2 border-b border-[var(--border)] pb-2">
            <Calculator className="w-4 h-4 text-[#FF8500]" />
            <h2 className="font-display font-semibold text-sm">Expected Rate Terms ({platform})</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--muted)]">Min Base Fare (₹)</span>
              <input
                type="number"
                step="0.5"
                value={assumptions.minBaseFare}
                onChange={(e) => setAssumptions((p) => ({ ...p, minBaseFare: Number(e.target.value) || 0 }))}
                className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] font-mono-data"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--muted)]">Per-km Rate (₹)</span>
              <input
                type="number"
                step="0.5"
                value={assumptions.perKmRate}
                onChange={(e) => setAssumptions((p) => ({ ...p, perKmRate: Number(e.target.value) || 0 }))}
                className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] font-mono-data"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--muted)]">Max Deduction / Trip (₹)</span>
              <input
                type="number"
                step="1"
                value={assumptions.maxDeductionPerTrip}
                onChange={(e) => setAssumptions((p) => ({ ...p, maxDeductionPerTrip: Number(e.target.value) || 0 }))}
                className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] font-mono-data"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--muted)]">Incentive Target (trips)</span>
              <input
                type="number"
                step="1"
                value={assumptions.incentiveTargetTrips}
                onChange={(e) => setAssumptions((p) => ({ ...p, incentiveTargetTrips: Number(e.target.value) || 0 }))}
                className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] font-mono-data"
              />
            </label>
            <label className="space-y-1 col-span-2">
              <span className="text-[var(--muted)]">Expected Incentive Bonus (₹)</span>
              <input
                type="number"
                step="10"
                value={assumptions.incentiveBonusAmount}
                onChange={(e) => setAssumptions((p) => ({ ...p, incentiveBonusAmount: Number(e.target.value) || 0 }))}
                className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] font-mono-data"
              />
            </label>
          </div>
        </section>
      </div>

      {/* Results & High-Density Ledger Grid */}
      {loading ? (
        <div className="h-44 rounded-2xl border border-[var(--border)] bg-[var(--card)] animate-pulse" />
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--card)] p-10 text-center space-y-2">
          <ReceiptIndianRupee className="w-9 h-9 mx-auto text-[var(--muted)]" />
          <h2 className="font-display font-bold text-lg">No payout statement loaded yet</h2>
          <p className="text-sm text-[var(--muted)] max-w-md mx-auto">
            Upload a CSV, PDF, or screenshot of your weekly earnings, paste trip rows, or click “Load Swiggy Sample” to see exact shortfall auditing in action.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* KPI Strip (Tabular Numerals, Single-Elevation 1px Border) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Trips / Distance</div>
              <div className="font-mono-data font-bold text-xl mt-1 tabular-nums">
                {audit.summary.tripCount} <span className="text-xs font-normal text-[var(--muted)]">· {audit.summary.totalDistanceKm} km</span>
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Net Paid</div>
              <div className="font-mono-data font-bold text-xl mt-1 tabular-nums">
                {formatInr(audit.summary.totalNetPaid)}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Expected Net</div>
              <div className="font-mono-data font-bold text-xl mt-1 tabular-nums">
                {formatInr(audit.summary.expectedTotalNet)}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--sos)]/60 bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--sos)]">Recoverable Shortfall</div>
              <div className="font-mono-data font-bold text-xl mt-1 text-[var(--sos)] tabular-nums">
                {formatInr(audit.summary.totalRecoverableShortfall)}
              </div>
            </div>
          </div>

          {audit.tierAnomaly && (
            <div className="rounded-xl border border-[var(--amber)] bg-[var(--card)] px-4 py-3 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[var(--amber)] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[var(--amber)]">Missing Incentive Bonus ({formatInr(audit.tierAnomaly.amount)}): </span>
                <span>{audit.tierAnomaly.reason}</span>
              </div>
            </div>
          )}

          {/* Action Handoff Bar */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {cases.length > 0 && (
                <select
                  aria-label="Target case for saving payout audit"
                  value={targetCaseId}
                  onChange={(e) => setTargetCaseId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs"
                >
                  <option value="">Standalone audit (no case)</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>{c.caseCode} · {c.title}</option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => setShowFlaggedOnly((p) => !p)}
                className={`h-9 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                  showFlaggedOnly
                    ? 'border-[var(--sos)] text-[var(--sos)] bg-[var(--sos)]/5'
                    : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {showFlaggedOnly ? `Showing flagged (${audit.summary.flaggedCount})` : `Filter flagged (${audit.summary.flaggedCount})`}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveToCase()}
                className="h-9 px-3.5 rounded-xl border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)] disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderPlus className="w-3.5 h-3.5" />}
                <span>{t(lang, 'payout.saveToCase')}</span>
              </button>
              <button
                type="button"
                onClick={handleDraftDispute}
                className="gs-btn-primary h-9 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FilePenLine className="w-3.5 h-3.5" />
                <span>{t(lang, 'payout.draftDispute')}</span>
              </button>
            </div>
          </div>

          {/* Trip-by-trip High-Density Table */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]">
                    <th className="py-2.5 px-3 text-left font-semibold">Trip / Order</th>
                    <th className="py-2.5 px-2 text-left font-semibold">Date</th>
                    <th className="py-2.5 px-2 text-right font-semibold">km</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Base</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Surge</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Deduct.</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Net Paid</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Expected</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Shortfall</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {visibleRows.map((item) => {
                    const hasIssue = item.anomalies.length > 0 || item.shortfall > 0.01;
                    return (
                      <React.Fragment key={item.row.id}>
                        <tr className={`h-10 ${hasIssue ? 'bg-[var(--sos)]/[0.03]' : 'hover:bg-[var(--surface)]'}`}>
                          <td className="px-3 font-mono-data font-semibold whitespace-nowrap">{item.row.tripId}</td>
                          <td className="px-2 font-mono-data text-[var(--muted)] whitespace-nowrap">{item.row.date}</td>
                          <td className="px-2 text-right font-mono-data tabular-nums">{item.row.distanceKm.toFixed(1)}</td>
                          <td className="px-2 text-right font-mono-data tabular-nums">{formatInr(item.row.baseFarePaid)}</td>
                          <td className="px-2 text-right font-mono-data tabular-nums">{formatInr(item.row.surgePaid)}</td>
                          <td className="px-2 text-right font-mono-data tabular-nums text-[var(--muted)]">
                            {item.row.deductionAmount > 0 ? `-${formatInr(item.row.deductionAmount)}` : '—'}
                          </td>
                          <td className="px-2 text-right font-mono-data tabular-nums font-medium">{formatInr(item.row.netPaid)}</td>
                          <td className="px-2 text-right font-mono-data tabular-nums">{formatInr(item.expectedNet)}</td>
                          <td className={`px-3 text-right font-mono-data tabular-nums font-bold ${item.shortfall > 0.01 ? 'text-[var(--sos)]' : 'text-[var(--verified)]'}`}>
                            {item.shortfall > 0.01 ? formatInr(item.shortfall) : 'OK'}
                          </td>
                        </tr>
                        {item.anomalies.length > 0 && (
                          <tr className="bg-[var(--surface)]/70">
                            <td colSpan={9} className="px-3 py-1.5 text-[11px] text-[var(--muted)]">
                              {item.anomalies.map((a, idx) => (
                                <span key={idx} className="mr-3">
                                  <strong className="text-[var(--sos)]">Flag:</strong> {a.reason}
                                </span>
                              ))}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Saved Audits History */}
      {savedAudits.length > 0 && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Saved Audits ({savedAudits.length})</h2>
          <div className="divide-y divide-[var(--border)]">
            {savedAudits.map((a) => (
              <div key={a.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setTitle(a.title);
                    setPlatform(a.platform);
                    setRows(a.rows);
                    setAssumptions(a.assumptions);
                  }}
                  className="text-left hover:underline font-semibold cursor-pointer"
                >
                  {a.title} <span className="font-mono-data font-normal text-[var(--muted)]">· {a.platform} · Shortfall {formatInr(a.audit.summary.totalRecoverableShortfall)}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${a.title}`}
                  onClick={() => void handleDeleteAudit(a.id)}
                  className="p-1.5 text-[var(--muted)] hover:text-[var(--sos)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
