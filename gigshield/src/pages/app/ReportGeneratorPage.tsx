import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FilePlus2,
  FolderPlus,
  Loader2,
  Printer,
  Save,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  LETTER_TYPE_LABELS,
  REPORT_QUESTIONS,
  getMissingReportFields,
  type LetterType,
  type ReportAnswers,
  type ReportDraft,
} from '../../lib/report-generator-logic';

interface CaseLite {
  id: string;
  caseNumber?: string;
  title?: string;
  platform?: string;
  incidentDate?: string;
  summary?: string;
  orderOrTripId?: string;
  impact?: string;
}

const PLATFORM_QUICK_PICKS = ['Swiggy', 'Zomato', 'Uber India', 'Ola', 'Blinkit', 'Rapido', 'Zepto'];

export const ReportGeneratorPage: React.FC = () => {
  const { authFetch, lang, user, pushToast, pendingReportPrefill, setPendingReportPrefill } = useApp();

  const [drafts, setDrafts] = useState<ReportDraft[]>([]);
  const [cases, setCases] = useState<CaseLite[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savingEdits, setSavingEdits] = useState(false);
  const [savingToCase, setSavingToCase] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [targetCaseId, setTargetCaseId] = useState('');

  // Guided Q&A state
  const [answers, setAnswers] = useState<ReportAnswers>({
    letterType: 'platform_grievance',
    platform: '',
    issueSummary: '',
    incidentDate: '',
    requestedAction: '',
    referenceIds: '',
    evidenceDetails: '',
    recipient: '',
    senderName: user?.displayName || '',
    senderEmail: user?.email || '',
    additionalDetails: '',
  });

  // Editable draft fields
  const [editTitle, setEditTitle] = useState('');
  const [editRecipient, setEditRecipient] = useState('');
  const [editBody, setEditBody] = useState('');

  const selectedDraft = drafts.find((d) => d.id === selectedDraftId) || null;

  const syncEditorFromDraft = (draft: ReportDraft | null) => {
    setEditTitle(draft?.title || '');
    setEditRecipient(draft?.recipient || '');
    setEditBody(draft?.body || '');
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [repRes, caseRes] = await Promise.all([
        authFetch('/api/v1/reports'),
        authFetch('/api/v1/cases'),
      ]);
      const repData = await repRes.json();
      const caseData = await caseRes.json();
      if (!repRes.ok) throw new Error(repData?.error?.message || 'Could not load saved drafts.');
      const nextDrafts: ReportDraft[] = repData.drafts || [];
      setDrafts(nextDrafts);
      if (nextDrafts.length > 0) {
        setSelectedDraftId((prev) => prev || nextDrafts[0].id);
        syncEditorFromDraft(nextDrafts[0]);
      }
      if (caseRes.ok) {
        const list: CaseLite[] = caseData.cases || [];
        setCases(list);
        if (list.length > 0) setTargetCaseId((prev) => prev || list[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Report Generator.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pendingReportPrefill) return;
    const { targetCaseId: prefillCaseId, ...rest } = pendingReportPrefill;
    setAnswers((prev) => ({
      ...prev,
      ...rest,
      senderName: prev.senderName || user?.displayName || '',
      senderEmail: prev.senderEmail || user?.email || '',
    }));
    if (prefillCaseId) setTargetCaseId(prefillCaseId);
    setPendingReportPrefill(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingReportPrefill]);

  const handleSelectDraft = (draft: ReportDraft) => {
    setSelectedDraftId(draft.id);
    syncEditorFromDraft(draft);
    setCopied(false);
  };

  const handlePrefillFromCase = (caseId: string) => {
    const found = cases.find((c) => c.id === caseId);
    if (!found) return;
    const plat = found.platform || '';
    setAnswers((prev) => ({
      ...prev,
      platform: plat || prev.platform,
      incidentDate: found.incidentDate || prev.incidentDate,
      issueSummary: found.summary || found.title || prev.issueSummary,
      requestedAction: found.impact ? `Resolve impact: ${found.impact}` : prev.requestedAction,
      referenceIds: found.orderOrTripId || found.caseNumber || prev.referenceIds,
      recipient: plat ? `Grievance Officer, ${plat}` : prev.recipient,
    }));
    setTargetCaseId(caseId);
    pushToast('Prefilled answers from your case. Review before generating.', 'info');
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const missing = getMissingReportFields(answers);
    if (missing.length > 0) {
      const msg = `Please complete: ${missing[0].question}`;
      setErrorMsg(msg);
      pushToast(msg, 'error');
      return;
    }

    setGenerating(true);
    try {
      const res = await authFetch('/api/v1/reports/generate', {
        method: 'POST',
        body: JSON.stringify({ ...answers, language: lang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not generate report.');
      const draft: ReportDraft = data.draft;
      setDrafts((prev) => [draft, ...prev]);
      setSelectedDraftId(draft.id);
      syncEditorFromDraft(draft);
      pushToast('Tailored complaint draft created. Review and edit freely.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation failed.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!selectedDraft) return;
    setSavingEdits(true);
    try {
      const res = await authFetch(`/api/v1/reports/${encodeURIComponent(selectedDraft.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle.trim() || selectedDraft.title,
          recipient: editRecipient.trim() || selectedDraft.recipient,
          body: editBody,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not save edits.');
      const updated: ReportDraft = data.draft;
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      pushToast('Draft edits saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSavingEdits(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await authFetch(`/api/v1/reports/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not delete draft.');
      setDrafts((prev) => {
        const next = prev.filter((d) => d.id !== id);
        if (selectedDraftId === id) {
          setSelectedDraftId(next[0]?.id || null);
          syncEditorFromDraft(next[0] || null);
        }
        return next;
      });
      pushToast('Draft deleted.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(editBody);
      setCopied(true);
      pushToast('Letter copied to clipboard.', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast('Copy failed. Select the text and copy manually.', 'error');
    }
  };

  const handleDownloadTxt = () => {
    const safeName = (editTitle || 'gigshield-complaint')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([editBody], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName || 'gigshield-complaint'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSaveToCase = async () => {
    if (!selectedDraft || !targetCaseId) {
      pushToast('Select a case first.', 'error');
      return;
    }
    setSavingToCase(true);
    try {
      // Save latest editor edits first so the case receives the newest text
      await authFetch(`/api/v1/reports/${encodeURIComponent(selectedDraft.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle.trim() || selectedDraft.title,
          recipient: editRecipient.trim() || selectedDraft.recipient,
          body: editBody,
        }),
      });
      const res = await authFetch(`/api/v1/reports/${encodeURIComponent(selectedDraft.id)}/save-to-case`, {
        method: 'POST',
        body: JSON.stringify({ caseId: targetCaseId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not save letter to case.');
      const updated: ReportDraft = data.draft;
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      pushToast('Saved encrypted letter copy into your case vault.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Save to case failed.', 'error');
    } finally {
      setSavingToCase(false);
    }
  };

  const missingFields = getMissingReportFields(answers);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">Write a Letter</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Answer a few short questions and get a clear complaint letter using only your facts.
          </p>
        </div>
        {cases.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0">
            <label htmlFor="prefill-case" className="text-xs font-semibold text-[var(--muted)] whitespace-nowrap">
              Prefill from case:
            </label>
            <select
              id="prefill-case"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) handlePrefillFromCase(e.target.value);
              }}
              className="h-9 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] text-xs text-[var(--ink)] w-full sm:w-64 max-w-full min-w-0 truncate"
            >
              <option value="">Choose case…</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {(c.caseNumber ? `${c.caseNumber} · ` : '') + (c.title || c.platform || 'Untitled case')}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="no-print rounded-xl border border-[var(--sos)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--sos)] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] gap-5 items-start">
        {/* Left: Guided Questions Form */}
        <form
          onSubmit={handleGenerate}
          className="no-print rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="font-display font-semibold text-base">Guided Questionnaire</h2>
            <span className="text-xs font-mono-data text-[var(--muted)]">
              {missingFields.length === 0 ? 'Ready to draft' : `${missingFields.length} required left`}
            </span>
          </div>

          {REPORT_QUESTIONS.map((q) => {
            if (q.field === 'letterType') {
              return (
                <div key={q.field} className="space-y-1.5">
                  <label htmlFor="rg-letterType" className="text-xs font-semibold block">
                    {q.question} {q.required && <span className="text-[var(--sos)]">*</span>}
                  </label>
                  <select
                    id="rg-letterType"
                    value={answers.letterType || 'platform_grievance'}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, letterType: e.target.value as LetterType }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                  >
                    {(Object.keys(LETTER_TYPE_LABELS) as LetterType[]).map((key) => (
                      <option key={key} value={key}>
                        {LETTER_TYPE_LABELS[key]}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[var(--muted)]">{q.hint}</p>
                </div>
              );
            }

            if (q.field === 'platform') {
              return (
                <div key={q.field} className="space-y-1.5">
                  <label htmlFor="rg-platform" className="text-xs font-semibold block">
                    {q.question} {q.required && <span className="text-[var(--sos)]">*</span>}
                  </label>
                  <input
                    id="rg-platform"
                    type="text"
                    value={answers.platform || ''}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, platform: e.target.value }))}
                    placeholder="e.g. Swiggy"
                    className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {PLATFORM_QUICK_PICKS.map((plat) => (
                      <button
                        key={plat}
                        type="button"
                        onClick={() =>
                          setAnswers((prev) => ({
                            ...prev,
                            platform: plat,
                            recipient: prev.recipient || `Grievance Officer, ${plat}`,
                          }))
                        }
                        className="text-[11px] px-2 py-0.5 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                      >
                        {plat}
                      </button>
                    ))}
                  </div>
                </div>
              );
            }

            const isLong =
              q.field === 'issueSummary' || q.field === 'requestedAction' || q.field === 'evidenceDetails';
            return (
              <div key={q.field} className="space-y-1.5">
                <label htmlFor={`rg-${q.field}`} className="text-xs font-semibold block">
                  {q.question} {q.required && <span className="text-[var(--sos)]">*</span>}
                </label>
                {isLong ? (
                  <textarea
                    id={`rg-${q.field}`}
                    rows={q.field === 'issueSummary' ? 3 : 2}
                    value={String(answers[q.field] || '')}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q.field]: e.target.value }))}
                    placeholder={q.hint}
                    className="w-full p-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                  />
                ) : (
                  <input
                    id={`rg-${q.field}`}
                    type="text"
                    value={String(answers[q.field] || '')}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q.field]: e.target.value }))}
                    placeholder={q.hint}
                    className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                  />
                )}
                {!isLong && <p className="text-[11px] text-[var(--muted)]">{q.hint}</p>}
              </div>
            );
          })}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label htmlFor="rg-senderName" className="text-xs font-semibold block">
                Your name (optional)
              </label>
              <input
                id="rg-senderName"
                type="text"
                value={answers.senderName || ''}
                onChange={(e) => setAnswers((prev) => ({ ...prev, senderName: e.target.value }))}
                className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rg-senderEmail" className="text-xs font-semibold block">
                Your email (optional)
              </label>
              <input
                id="rg-senderEmail"
                type="email"
                value={answers.senderEmail || ''}
                onChange={(e) => setAnswers((prev) => ({ ...prev, senderEmail: e.target.value }))}
                className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={generating}
            className="w-full gs-btn-primary h-11 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FilePlus2 className="w-4 h-4" />}
            <span>{generating ? 'Drafting formal letter…' : 'Generate tailored complaint / letter'}</span>
          </button>
        </form>

        {/* Right: Editable Draft Workspace & Saved Drafts */}
        <section className="space-y-4 min-w-0">
          {drafts.length > 0 && (
            <div className="no-print rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-wrap gap-2">
              {drafts.map((d) => {
                const active = d.id === selectedDraftId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => handleSelectDraft(d)}
                    className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer truncate max-w-[240px] ${
                      active
                        ? 'border-[var(--amber)] bg-[var(--card-subtle)] text-[var(--ink)]'
                        : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {d.title}
                  </button>
                );
              })}
            </div>
          )}

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
            {loading ? (
              <div className="py-16 flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading drafts…</span>
              </div>
            ) : !selectedDraft ? (
              <div className="py-16 text-center space-y-2">
                <p className="font-display font-bold text-lg">No draft generated yet</p>
                <p className="text-sm text-[var(--muted)] max-w-sm mx-auto">
                  Complete the guided questions on the left to produce an editable formal complaint or appeal letter.
                </p>
              </div>
            ) : (
              <>
                <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                  <div className="text-xs font-mono-data text-[var(--muted)]">
                    {LETTER_TYPE_LABELS[selectedDraft.letterType]} · Updated{' '}
                    {new Date(selectedDraft.updatedAt).toLocaleString()}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveEdits()}
                      disabled={savingEdits}
                      className="h-8 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)] disabled:opacity-50"
                    >
                      {savingEdits ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      Save edits
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="h-8 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)]"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-[var(--verified)]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadTxt}
                      className="h-8 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .txt
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="h-8 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print / PDF
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === selectedDraft.id}
                      onClick={() => void handleDelete(selectedDraft.id)}
                      aria-label="Delete draft"
                      className="h-8 px-2.5 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--sos)] cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="rg-edit-title" className="no-print text-[11px] font-semibold text-[var(--muted)] block mb-1">
                        Document title
                      </label>
                      <input
                        id="rg-edit-title"
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm font-semibold text-[var(--ink)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="rg-edit-recipient" className="no-print text-[11px] font-semibold text-[var(--muted)] block mb-1">
                        Recipient
                      </label>
                      <input
                        id="rg-edit-recipient"
                        type="text"
                        value={editRecipient}
                        onChange={(e) => setEditRecipient(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="rg-edit-body" className="no-print text-[11px] font-semibold text-[var(--muted)] block mb-1">
                      Editable letter content (review dates, amounts, and names before sending)
                    </label>
                    <textarea
                      id="rg-edit-body"
                      rows={18}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full p-4 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm leading-relaxed font-mono-data text-[var(--ink)]"
                    />
                  </div>
                </div>

                {cases.length > 0 && (
                  <div className="no-print pt-3 border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-center gap-2">
                    <select
                      aria-label="Target case for saving letter"
                      value={targetCaseId}
                      onChange={(e) => setTargetCaseId(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs text-[var(--ink)]"
                    >
                      {cases.map((c) => (
                        <option key={c.id} value={c.id}>
                          {(c.caseNumber ? `${c.caseNumber} · ` : '') + (c.title || c.platform || 'Untitled case')}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={savingToCase || !targetCaseId}
                      onClick={() => void handleSaveToCase()}
                      className="gs-btn-primary h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {savingToCase ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FolderPlus className="w-3.5 h-3.5" />
                      )}
                      Save to case vault
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
