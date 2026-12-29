import React, { useEffect, useState } from 'react';
import { Download, FileText, Lock, ShieldCheck, X } from 'lucide-react';
import {
  EVIDENCE_CATEGORY_LABELS,
  formatFileSize,
  getEvidencePreviewKind,
  type EvidenceCategory,
} from '../../lib/evidence-logic';
import { useApp } from '../../context/AppContext';

export interface PreviewableEvidence {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  evidenceCategory?: EvidenceCategory;
  notes?: string;
  uploadedAt: string;
  storageKey?: string;
  hasStoredBlob?: boolean;
  isRedactedCopy?: boolean;
  accessLogs?: Array<{ action: string; at: string }>;
}

interface EvidencePreviewModalProps {
  caseId: string;
  evidence: PreviewableEvidence;
  onClose: () => void;
}

export const EvidencePreviewModal: React.FC<EvidencePreviewModalProps> = ({
  caseId,
  evidence,
  onClose,
}) => {
  const { authFetch, pushToast } = useApp();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const previewKind = getEvidencePreviewKind(evidence.mimeType);
  const categoryLabel =
    EVIDENCE_CATEGORY_LABELS[evidence.evidenceCategory || 'other'] || 'Supporting file';

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setError('');

    authFetch(`/api/v1/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidence.id)}/file`)
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d?.error?.message || 'File preview is unavailable.');
        }
        const blob = await res.blob();
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [caseId, evidence.id, authFetch, onClose]);

  const handleDownload = async () => {
    try {
      const res = await authFetch(
        `/api/v1/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidence.id)}/file?download=1`
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        pushToast(d?.error?.message || 'Could not download file.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = evidence.fileName;
      a.click();
      URL.revokeObjectURL(url);
      pushToast(`Downloaded ${evidence.fileName}.`, 'success');
    } catch {
      pushToast('Download failed. Check your connection and retry.', 'error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-preview-title"
      className="fixed inset-0 z-[90] bg-[#0E1726]/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] bg-[var(--card)] border border-[var(--border)] rounded-3xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 border-b border-[var(--border)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-mono-data text-[var(--muted)]">
              {categoryLabel} · {formatFileSize(evidence.sizeBytes)} · {new Date(evidence.uploadedAt).toLocaleString()}
            </div>
            <h2 id="evidence-preview-title" className="font-display font-bold text-lg break-all mt-0.5">
              {evidence.fileName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="w-10 h-10 rounded-xl border border-[var(--border)] flex items-center justify-center shrink-0 cursor-pointer hover:bg-[var(--surface)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-[var(--surface)] flex flex-col items-center justify-center min-h-[260px]">
          {loading ? (
            <div className="w-full h-56 rounded-2xl gs-skeleton" />
          ) : error ? (
            <div className="text-center max-w-md space-y-2 py-8">
              <Lock className="w-8 h-8 text-[var(--muted)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--ink)]">{error}</p>
            </div>
          ) : blobUrl && previewKind === 'image' ? (
            <img src={blobUrl} alt={evidence.fileName} className="max-h-[55vh] rounded-xl object-contain" />
          ) : blobUrl && previewKind === 'video' ? (
            <video src={blobUrl} controls className="max-h-[55vh] w-full rounded-xl bg-black" />
          ) : blobUrl && previewKind === 'audio' ? (
            <div className="w-full max-w-md space-y-4 py-8 text-center">
              <FileText className="w-10 h-10 text-[var(--amber)] mx-auto" />
              <audio src={blobUrl} controls className="w-full" />
            </div>
          ) : previewKind === 'pdf' ? (
            <div className="text-center max-w-md space-y-3 py-8">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[var(--card)] border border-[var(--border)] flex items-center justify-center">
                <FileText className="w-8 h-8 text-[var(--navy)] dark:text-[var(--amber)]" />
              </div>
              <div className="font-display font-bold text-base text-[var(--ink)] break-all">
                {evidence.fileName}
              </div>
              <p className="text-sm text-[var(--muted)]">
                Download this PDF to view it clearly in your device’s document reader, even offline.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="gs-btn-primary h-11 px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" /> Download PDF
              </button>
            </div>
          ) : (
            <div className="text-center max-w-md space-y-3 py-8">
              <FileText className="w-10 h-10 text-[var(--muted)] mx-auto" />
              <p className="text-sm text-[var(--muted)]">
                Inline preview is disabled for this file type to keep your device safe. Download it to inspect locally.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="gs-btn-primary h-11 px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" /> Download file
              </button>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 border-t border-[var(--border)] space-y-2.5 text-xs">
          {evidence.notes && (
            <p className="text-sm text-[var(--ink)]">
              <span className="text-[var(--muted)] font-semibold">Note: </span>
              {evidence.notes}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono-data text-[var(--muted)] break-all flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[var(--verified)] shrink-0" />
              <span>SHA-256: {evidence.sha256}</span>
            </div>
            {!error && (
              <button
                type="button"
                onClick={handleDownload}
                className="h-10 px-4 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--ink)]"
              >
                <Download className="w-4 h-4" /> Download
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
