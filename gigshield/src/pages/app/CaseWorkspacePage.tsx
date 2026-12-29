import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Download,
  Eye,
  FileSearch,
  MessageSquare,
  Paperclip,
  ReceiptIndianRupee,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CaseAgentTab } from '../../components/case/CaseAgentTab';
import { DossierExportModal } from '../../components/case/DossierExportModal';
import {
  EvidenceUploader,
  revokeStagedItem,
  type StagedEvidenceItem,
} from '../../components/evidence/EvidenceUploader';
import {
  EvidencePreviewModal,
  type PreviewableEvidence,
} from '../../components/evidence/EvidencePreviewModal';
import { DemoTag, ErrorState } from '../../components/ui/Primitives';
import type {
  AgentChatMessage,
  AssignedAgent,
  CaseAnalysis,
  IntakeMessage,
} from '../../lib/ai-agent-logic';
import { CASE_CATEGORY_LABELS } from '../../lib/case-logic';
import {
  CASE_STATUS_ORDER,
  computeCaseSla,
  matchPolicyAlertsToPlatform,
  type CaseStatus,
} from '../../lib/case-lifecycle';
import type { PolicyAlert } from '../../lib/policy-radar-data';
import {
  matchCaseToClusters,
  type CollectiveCluster,
} from '../../lib/collective-radar-logic';
import { t } from '../../lib/i18n';
import {
  EVIDENCE_CATEGORY_LABELS,
  formatFileSize,
  type EvidenceCategory,
} from '../../lib/evidence-logic';
import { uploadEvidenceBlobWithProgress } from '../../lib/evidence-upload';
import type { CaseCategory } from '../../lib/validators';

interface CaseDetail {
  id: string;
  caseCode: string;
  category: CaseCategory;
  status: CaseStatus;
  title: string;
  summary: string;
  incidentDate?: string;
  incidentTime?: string;
  location?: string;
  platform?: string;
  orderOrTripId?: string;
  impact?: string;
  urgentDanger: boolean;
  isDemo: boolean;
  latestDossierId?: string;
  linkedPayoutAuditId?: string;
  intakeTranscript: IntakeMessage[];
  assignedAgent: AssignedAgent;
  agentAnalysis: CaseAnalysis;
  agentChat: AgentChatMessage[];
  analysisOutdated?: boolean;
  activityLog: Array<{ id: string; title: string; detail?: string; at: string }>;
  evidence: Array<{
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    evidenceCategory: EvidenceCategory;
    notes?: string;
    extractedText?: string;
    storageKey?: string;
    uploadedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

type WorkspaceView = 'agent' | 'evidence' | 'history';

export const CaseWorkspacePage: React.FC<{ caseId: string }> = ({ caseId }) => {
  const { authFetch, token, navigate, pushToast, lang, setPendingScannerDocId } = useApp();
  const [record, setRecord] = useState<CaseDetail | null>(null);
  const [policyAlerts, setPolicyAlerts] = useState<PolicyAlert[]>([]);
  const [collectiveClusters, setCollectiveClusters] = useState<CollectiveCluster[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeView, setActiveView] = useState<WorkspaceView>('agent');
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [dossierOpen, setDossierOpen] = useState(false);
  const [scanningEvId, setScanningEvId] = useState<string | null>(null);

  const [stagedFiles, setStagedFiles] = useState<StagedEvidenceItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [previewItem, setPreviewItem] = useState<PreviewableEvidence | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const stagedRef = useRef<StagedEvidenceItem[]>([]);
  useEffect(() => {
    stagedRef.current = stagedFiles;
  }, [stagedFiles]);
  useEffect(() => () => stagedRef.current.forEach(revokeStagedItem), []);

  const loadCase = async () => {
    setLoading(true);
    setError('');
    try {
      const [res, radarRes, collectiveRes] = await Promise.all([
        authFetch(`/api/v1/cases/${encodeURIComponent(caseId)}`),
        authFetch('/api/v1/policy-radar'),
        authFetch('/api/v1/collective-radar'),
      ]);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message || 'Could not load this case.');
        return;
      }
      setRecord({ ...data.case, status: data.case.status || 'draft' });
      if (radarRes.ok) {
        const rd = await radarRes.json();
        setPolicyAlerts(Array.isArray(rd.alerts) ? rd.alerts : []);
      }
      if (collectiveRes.ok) {
        const cd = await collectiveRes.json();
        setCollectiveClusters(Array.isArray(cd.clusters) ? cd.clusters : []);
      }
    } catch {
      setError('Server unreachable right now. Try again shortly.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  const handleStatusChange = async (nextStatus: CaseStatus) => {
    if (!record || statusUpdating || record.status === nextStatus) return;
    setStatusUpdating(true);
    try {
      const res = await authFetch(`/api/v1/cases/${encodeURIComponent(record.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not update status.');
      setRecord(data.case);
      pushToast(`Case moved to ${t(lang, `status.${nextStatus}`)}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleScanVaultFile = async (evId: string) => {
    if (!record) return;
    setScanningEvId(evId);
    try {
      const res = await authFetch('/api/v1/documents/from-vault', {
        method: 'POST',
        body: JSON.stringify({ caseId: record.id, evidenceId: evId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not index this file for scanning.');
      setPendingScannerDocId(data.document.id);
      pushToast('Opened inside Document Scanner for grounded Q&A.', 'success');
      navigate('/scanner');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Scan link failed.', 'error');
    } finally {
      setScanningEvId(null);
    }
  };

  const handleUploadStaged = async () => {
    if (!record || stagedFiles.length === 0 || uploading) return;
    setUploading(true);
    let updatedCase: CaseDetail | null = null;
    let uploadedCount = 0;

    for (const item of stagedFiles) {
      if (item.status === 'done') continue;
      setStagedFiles((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, status: 'uploading', progress: 5, error: undefined } : it))
      );
      try {
        const res = await uploadEvidenceBlobWithProgress<CaseDetail>({
          caseId: record.id,
          file: item.file,
          category: item.category,
          notes: item.notes,
          sha256: item.sha256,
          token: token || '',
          onProgress: (pct) => {
            setStagedFiles((prev) =>
              prev.map((it) => (it.id === item.id ? { ...it, progress: pct } : it))
            );
          },
        });
        updatedCase = res.case;
        uploadedCount += 1;
        revokeStagedItem(item);
        setStagedFiles((prev) => prev.filter((it) => it.id !== item.id));
      } catch (err: any) {
        setStagedFiles((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? { ...it, status: 'error', error: err?.message || 'Upload failed.' }
              : it
          )
        );
      }
    }

    if (updatedCase) {
      setRecord(updatedCase);
      pushToast(
        `${uploadedCount} file${uploadedCount === 1 ? '' : 's'} added to Evidence Vault.`,
        'success'
      );
    }
    setUploading(false);
  };

  const handleDeleteEvidence = async (evId: string) => {
    if (!record) return;
    setDeletingId(evId);
    try {
      const res = await authFetch(
        `/api/v1/cases/${encodeURIComponent(record.id)}/evidence/${encodeURIComponent(evId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        pushToast(data?.error?.message || 'Could not remove file.', 'error');
        return;
      }
      setRecord(data.case);
      setConfirmDeleteId(null);
      pushToast('Evidence removed from vault.', 'info');
    } catch {
      pushToast('Could not remove file right now.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = async (ev: CaseDetail['evidence'][number]) => {
    if (!record) return;
    try {
      const res = await authFetch(
        `/api/v1/cases/${encodeURIComponent(record.id)}/evidence/${encodeURIComponent(ev.id)}/file?download=1`
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        pushToast(d?.error?.message || 'Download unavailable.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = ev.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      pushToast('Download failed. Retry shortly.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-3xl border border-[var(--border)] bg-[var(--card)] animate-pulse" />
        <div className="h-64 rounded-3xl border border-[var(--border)] bg-[var(--card)] animate-pulse" />
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('/cases')}
          className="h-10 px-3.5 rounded-xl border border-[var(--border)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to My Cases
        </button>
        <ErrorState message={error || 'Case not found.'} onRetry={loadCase} />
      </div>
    );
  }

  const sla = computeCaseSla({
    category: record.category,
    status: record.status || 'draft',
    incidentDate: record.incidentDate,
    createdAt: record.createdAt,
  });
  const matchedAlerts = matchPolicyAlertsToPlatform(record.platform, policyAlerts);
  const matchedCollective = matchCaseToClusters(record.platform, record.category, collectiveClusters);

  const views: Array<{ id: WorkspaceView; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'agent', label: 'Guidance & Plan', icon: Sparkles },
    { id: 'evidence', label: `Evidence Vault (${record.evidence.length})`, icon: Paperclip },
    { id: 'history', label: 'Submitted Details & Log', icon: MessageSquare },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/cases')}
            className="h-9 px-3 rounded-lg border border-[var(--border)] text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t(lang, 'nav.myCases')}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/payout-auditor')}
              className="h-9 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)]"
            >
              <ReceiptIndianRupee className="w-3.5 h-3.5 text-[#FF8500]" />
              <span>Audit Payout</span>
            </button>
            <button
              type="button"
              onClick={() => setDossierOpen(true)}
              className="gs-btn-primary h-9 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t(lang, 'cases.exportDossier')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-mono-data text-[var(--muted)]">
              <span className="font-semibold text-[var(--ink)]">{record.caseCode}</span>
              <span aria-hidden="true">·</span>
              <span>{CASE_CATEGORY_LABELS[record.category] || 'Incident'}</span>
              {record.platform && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{record.platform}</span>
                </>
              )}
              {record.latestDossierId && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/verify?dossier=${encodeURIComponent(record.latestDossierId!)}`)}
                    className="text-[var(--verified)] underline font-semibold cursor-pointer"
                  >
                    Seal {record.latestDossierId}
                  </button>
                </>
              )}
              {record.isDemo && (
                <>
                  <span aria-hidden="true">·</span>
                  <DemoTag />
                </>
              )}
            </div>
            <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">{record.title}</h1>
          </div>

          {record.urgentDanger && (
            <button
              type="button"
              onClick={() => navigate('/sos')}
              className="h-10 px-4 rounded-xl bg-[var(--sos)] text-[var(--sos-ink)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Emergency SOS (112)</span>
            </button>
          )}
        </div>

        {/* Status Pipeline + SLA Appeal Window */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Case status pipeline">
            {CASE_STATUS_ORDER.map((st, idx) => {
              const active = (record.status || 'draft') === st;
              return (
                <React.Fragment key={st}>
                  <button
                    type="button"
                    disabled={statusUpdating}
                    onClick={() => void handleStatusChange(st)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--navy)] text-white dark:bg-[#FF8500] dark:text-[#0B0E14]'
                        : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                    }`}
                  >
                    {t(lang, `status.${st}`)}
                  </button>
                  {idx < CASE_STATUS_ORDER.length - 1 && (
                    <span className="text-[var(--muted)] text-xs" aria-hidden="true">→</span>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <span
            className={`inline-flex items-center gap-1.5 text-xs font-mono-data font-semibold ${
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
            <span>{sla.label}</span>
          </span>
        </div>

        {/* Policy Radar Cross-Flag Alert Banner */}
        {matchedAlerts.length > 0 && (
          <div className="rounded-2xl border border-[var(--sos)]/40 bg-[var(--sos)]/5 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[var(--sos)] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[var(--sos)]">{matchedAlerts[0].title}:</strong> {matchedAlerts[0].summary}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/policy-radar')}
              className="font-semibold underline text-[var(--ink)] cursor-pointer shrink-0"
            >
              Open Policy Radar
            </button>
          </div>
        )}

        {/* Collective Anomaly Radar Cross-Match Banner */}
        {matchedCollective.length > 0 && (
          <div className="rounded-2xl border border-[var(--amber)]/50 bg-[var(--amber)]/8 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[var(--amber)] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[var(--ink)]">You are not alone:</strong> {matchedCollective[0].summary}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/collective-radar')}
              className="font-semibold underline text-[var(--ink)] cursor-pointer shrink-0"
            >
              View Collective Radar
            </button>
          </div>
        )}

        {/* Focused 3-view switcher */}
        <div
          role="tablist"
          aria-label="Case workspace views"
          className="inline-flex flex-wrap gap-1.5 p-1 rounded-2xl border border-[var(--border)] bg-[var(--card)]"
        >
          {views.map((v) => {
            const Icon = v.icon;
            const active = activeView === v.id;
            return (
              <button
                key={v.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveView(v.id)}
                className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--navy)] text-white dark:bg-[#FF8500] dark:text-[#0B0E14]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* View 1: Dedicated AI Agent Guidance & Plan */}
      {activeView === 'agent' && (
        <CaseAgentTab
          record={record}
          onCaseUpdated={(updated) => setRecord(updated)}
          onOpenEvidenceTab={() => setActiveView('evidence')}
        />
      )}

      {/* View 2: Evidence Vault */}
      {activeView === 'evidence' && (
        <div className="space-y-6">
          {record.analysisOutdated && (
            <div className="rounded-2xl border border-[#C87D0E]/40 bg-[#C87D0E]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="font-medium">
                Evidence changed since the last analysis. Switch back to Guidance & Plan to re-analyse.
              </span>
              <button
                type="button"
                onClick={() => setActiveView('agent')}
                className="font-semibold text-[#FF8500] inline-flex items-center gap-1 cursor-pointer hover:underline"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Go to Guidance & Plan</span>
              </button>
            </div>
          )}

          <div className="space-y-3">
            <EvidenceUploader
              items={stagedFiles}
              onChange={setStagedFiles}
              disabled={uploading}
              existingCount={record.evidence.length}
              heading="Add More Evidence"
              compact={true}
            />
            {stagedFiles.length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleUploadStaged}
                  className="gs-btn-primary h-11 px-6 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {uploading
                      ? 'Encrypting & uploading…'
                      : `Upload ${stagedFiles.length} file${stagedFiles.length === 1 ? '' : 's'} to vault`}
                  </span>
                </button>
              </div>
            )}
          </div>

          <section className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-xl">Saved evidence ({record.evidence.length})</h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--verified)] font-medium">
                <ShieldCheck className="w-4 h-4" />
                AES-256 encrypted & hashed
              </span>
            </div>

            {record.evidence.length === 0 ? (
              <p className="text-sm text-[var(--muted)] py-4">
                No files saved yet. Add videos, audio clips, photos, screenshots, PDFs, or written records above.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {record.evidence.map((ev) => {
                  const canScan =
                    /\.(pdf|txt|md|csv|log|png|jpg|jpeg|webp)$/i.test(ev.fileName) ||
                    ev.mimeType.startsWith('text/') ||
                    ev.mimeType.startsWith('image/') ||
                    ev.mimeType === 'application/pdf';
                  return (
                    <div
                      key={ev.id}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="text-[11px] font-mono-data text-[var(--muted)] flex flex-wrap items-center gap-x-2">
                          <span className="uppercase">{EVIDENCE_CATEGORY_LABELS[ev.evidenceCategory] || 'File'}</span>
                          <span>·</span>
                          <span>{formatFileSize(ev.sizeBytes)}</span>
                          {ev.extractedText && (
                            <>
                              <span>·</span>
                              <span className="text-[var(--verified)] font-semibold">Text indexed</span>
                            </>
                          )}
                        </div>
                        <div className="font-semibold text-sm break-all">{ev.fileName}</div>
                        {ev.notes && <p className="text-xs text-[var(--muted)] leading-snug">{ev.notes}</p>}
                        <div className="text-[10px] font-mono-data text-[var(--muted)] break-all pt-1">
                          SHA-256: {ev.sha256.slice(0, 20)}…
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
                        <button
                          type="button"
                          onClick={() => setPreviewItem(ev)}
                          className="h-9 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--card)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--ink)]"
                        >
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                        {canScan && (
                          <button
                            type="button"
                            disabled={scanningEvId === ev.id}
                            onClick={() => void handleScanVaultFile(ev.id)}
                            className="h-9 px-3 rounded-lg border border-[var(--amber)]/50 bg-[var(--card)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)] disabled:opacity-50"
                          >
                            <FileSearch className="w-3.5 h-3.5 text-[#FF8500]" />
                            {scanningEvId === ev.id ? 'Indexing…' : 'Scan'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDownload(ev)}
                          className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--ink)]"
                        >
                          <Download className="w-3.5 h-3.5" /> Download
                        </button>
                        {confirmDeleteId === ev.id ? (
                          <div className="ml-auto inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === ev.id}
                              onClick={() => handleDeleteEvidence(ev.id)}
                              className="h-9 px-3 rounded-lg bg-[var(--sos)] text-white text-xs font-bold cursor-pointer"
                            >
                              {deletingId === ev.id ? 'Removing…' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-9 px-2.5 rounded-lg border border-[var(--border)] text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(ev.id)}
                            aria-label={`Remove ${ev.fileName}`}
                            className="ml-auto h-9 px-2.5 rounded-lg border border-[var(--sos)]/30 text-[var(--sos)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--sos)]/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* View 3: Submitted Details & Activity Log */}
      {activeView === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-4">
            <h2 className="font-display font-bold text-xl">Submitted incident details</h2>
            {record.intakeTranscript.length === 0 ? (
              <p className="text-sm text-[var(--muted)] whitespace-pre-line">{record.summary}</p>
            ) : (
              <div className="space-y-3">
                {record.intakeTranscript.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm leading-relaxed whitespace-pre-line"
                  >
                    <div className="text-[10px] font-mono-data uppercase text-[var(--muted)] mb-1">
                      {m.role === 'user' ? 'Your report' : 'Assistant note'}
                    </div>
                    {m.text}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-5 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-4">
            <h2 className="font-display font-bold text-xl flex items-center gap-2">
              <Clock className="w-5 h-5 text-[#FF8500]" />
              <span>Case activity</span>
            </h2>
            <ol className="space-y-3 text-xs">
              {record.activityLog.map((ev) => (
                <li key={ev.id} className="pb-3 border-b border-[var(--border)] last:border-0 last:pb-0 space-y-0.5">
                  <div className="font-semibold text-sm text-[var(--ink)]">{ev.title}</div>
                  {ev.detail && <p className="text-[var(--muted)] leading-snug">{ev.detail}</p>}
                  <div className="font-mono-data text-[10px] text-[var(--muted)] pt-0.5">
                    {new Date(ev.at).toLocaleString()}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}

      {previewItem && (
        <EvidencePreviewModal
          caseId={record.id}
          evidence={previewItem}
          onClose={() => setPreviewItem(null)}
        />
      )}

      {dossierOpen && (
        <DossierExportModal
          caseData={record}
          onClose={() => setDossierOpen(false)}
          onDossierSealed={(dossierId) =>
            setRecord((prev) => (prev ? { ...prev, latestDossierId: dossierId } : prev))
          }
        />
      )}
    </div>
  );
};
