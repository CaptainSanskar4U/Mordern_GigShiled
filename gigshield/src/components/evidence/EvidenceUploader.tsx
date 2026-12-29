import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  FileSignature,
  FileText,
  Film,
  FolderPlus,
  Lock,
  MessageSquareText,
  Mic,
  Paperclip,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  detectEvidenceCategory,
  EVIDENCE_CATEGORIES,
  formatBytesSummary,
  formatFileSize,
  getEvidencePreviewKind,
  MAX_EVIDENCE_FILE_BYTES,
  MAX_EVIDENCE_FILES_PER_SUBMISSION,
  sanitizeFileName,
  validateEvidenceFileCandidate,
  type EvidenceCategory,
} from '../../lib/evidence-logic';
import { computeFileSha256Hex } from '../../lib/evidence-upload';

export type StagedUploadStatus = 'ready' | 'uploading' | 'done' | 'error';

export interface StagedEvidenceItem {
  id: string;
  file: File;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: EvidenceCategory;
  notes: string;
  previewUrl: string | null;
  previewKind: 'image' | 'video' | 'audio' | 'pdf' | 'file';
  sha256?: string;
  status: StagedUploadStatus;
  progress: number;
  error?: string;
}

const CATEGORY_ICONS: Record<EvidenceCategory, React.FC<{ className?: string }>> = {
  photo: Camera,
  video: Film,
  audio: Mic,
  screenshot: MessageSquareText,
  document: FileText,
  contract: FileSignature,
  other: FolderPlus,
};

export function createStagedItem(file: File): StagedEvidenceItem {
  const mimeType = file.type || 'application/octet-stream';
  const previewKind = getEvidencePreviewKind(mimeType);
  const previewUrl =
    previewKind === 'image' || previewKind === 'video' || previewKind === 'audio'
      ? URL.createObjectURL(file)
      : null;

  return {
    id: `stg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    fileName: sanitizeFileName(file.name),
    mimeType,
    sizeBytes: file.size,
    category: detectEvidenceCategory(file.name, mimeType),
    notes: '',
    previewUrl,
    previewKind,
    status: 'ready',
    progress: 0,
  };
}

export function revokeStagedItem(item: StagedEvidenceItem) {
  if (item.previewUrl) {
    URL.revokeObjectURL(item.previewUrl);
  }
}

interface EvidenceUploaderProps {
  items: StagedEvidenceItem[];
  onChange: React.Dispatch<React.SetStateAction<StagedEvidenceItem[]>>;
  disabled?: boolean;
  existingCount?: number;
  heading?: string;
  compact?: boolean;
  onRetryItem?: (itemId: string) => void;
}

export const EvidenceUploader: React.FC<EvidenceUploaderProps> = ({
  items,
  onChange,
  disabled = false,
  existingCount = 0,
  heading = 'Upload Evidence',
  compact = false,
  onRetryItem,
}) => {
  const [dragging, setDragging] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const browseInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hydrateSha256 = (itemId: string, file: File) => {
    computeFileSha256Hex(file)
      .then((hash) => {
        if (!mountedRef.current) return;
        onChange((prev) =>
          prev.map((it) => (it.id === itemId && it.file === file ? { ...it, sha256: hash } : it))
        );
      })
      .catch(() => {
        // Server always computes authoritative SHA-256 on upload
      });
  };

  const addFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const errs: string[] = [];
    const added: StagedEvidenceItem[] = [];
    let runningCount = existingCount + items.length;

    for (const file of incoming) {
      const err = validateEvidenceFileCandidate({
        name: file.name,
        size: file.size,
        currentCount: runningCount,
        maxCount: MAX_EVIDENCE_FILES_PER_SUBMISSION,
        maxBytes: MAX_EVIDENCE_FILE_BYTES,
      });
      if (err) {
        errs.push(err);
        continue;
      }
      const staged = createStagedItem(file);
      added.push(staged);
      runningCount += 1;
    }

    setValidationErrors(errs);
    if (added.length > 0) {
      onChange((prev) => [...prev, ...added]);
      added.forEach((it) => hydrateSha256(it.id, it.file));
    }
  };

  const replaceFile = (itemId: string, newFile: File) => {
    const err = validateEvidenceFileCandidate({
      name: newFile.name,
      size: newFile.size,
      currentCount: Math.max(0, existingCount + items.length - 1),
      maxCount: MAX_EVIDENCE_FILES_PER_SUBMISSION,
      maxBytes: MAX_EVIDENCE_FILE_BYTES,
    });
    if (err) {
      setValidationErrors([err]);
      return;
    }
    setValidationErrors([]);

    onChange((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        revokeStagedItem(it);
        const replacement = createStagedItem(newFile);
        return {
          ...replacement,
          id: it.id,
          notes: it.notes,
        };
      })
    );
    hydrateSha256(itemId, newFile);
  };

  const removeItem = (itemId: string) => {
    onChange((prev) => {
      const found = prev.find((it) => it.id === itemId);
      if (found) revokeStagedItem(found);
      return prev.filter((it) => it.id !== itemId);
    });
    setValidationErrors([]);
  };

  const updateCategory = (itemId: string, category: EvidenceCategory) => {
    onChange((prev) => prev.map((it) => (it.id === itemId ? { ...it, category } : it)));
  };

  const updateNotes = (itemId: string, notes: string) => {
    onChange((prev) => prev.map((it) => (it.id === itemId ? { ...it, notes } : it)));
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setDragging(false);
    if (disabled) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFiles(e.dataTransfer.files);
    }
  };

  const totalSize = formatBytesSummary(items.map((it) => it.sizeBytes));
  const remainingSlots = Math.max(0, MAX_EVIDENCE_FILES_PER_SUBMISSION - existingCount - items.length);

  return (
    <section
      aria-labelledby="upload-evidence-heading"
      className="bg-[var(--card)] border border-[var(--border)] rounded-3xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="upload-evidence-heading" className="font-display font-bold text-xl sm:text-2xl flex items-center gap-2">
              <Paperclip className="w-5 h-5 text-[var(--amber)]" />
              {heading}
            </h2>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-[var(--card-subtle)] text-[var(--muted)] border border-[var(--border)]">
              Optional
            </span>
          </div>
          <p className="text-sm text-[var(--muted)] leading-relaxed max-w-2xl">
            Providing evidence is optional, but attaching everything you have can help strengthen your case. You can also add or manage files later in your case’s <strong>Evidence Vault</strong>.
          </p>
        </div>
        {items.length > 0 && (
          <div className="text-xs font-mono-data text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)] rounded-xl px-3 py-2">
            {items.length} file{items.length === 1 ? '' : 's'} · {totalSize}
          </div>
        )}
      </div>

      {/* Supported evidence categories guide */}
      {!compact && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {EVIDENCE_CATEGORIES.map((cat, idx) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const isLastOdd = idx === EVIDENCE_CATEGORIES.length - 1 && EVIDENCE_CATEGORIES.length % 2 === 1;
            return (
              <div
                key={cat.id}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] ${
                  isLastOdd ? 'sm:col-span-2' : ''
                }`}
              >
                <Icon className="w-4 h-4 text-[var(--navy)] dark:text-[var(--amber)] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-[var(--ink)]">{cat.label}</div>
                  <div className="text-[var(--muted)] leading-snug">{cat.description}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Drag-and-drop zone */}
      <div
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        data-testid="evidence-dropzone"
        className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
          dragging
            ? 'border-[var(--amber)] bg-[var(--amber)]/10'
            : 'border-[var(--border-strong)] bg-[var(--surface)] hover:border-[var(--navy)] dark:hover:border-[var(--amber)]'
        } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
      >
        <input
          ref={browseInputRef}
          type="file"
          multiple
          aria-label="Browse evidence files"
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={replaceInputRef}
          type="file"
          aria-label="Replace evidence file"
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && replaceTargetId) replaceFile(replaceTargetId, f);
            setReplaceTargetId(null);
            e.target.value = '';
          }}
        />

        <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--card)] border border-[var(--border)] flex items-center justify-center mb-3">
          <Upload className="w-6 h-6 text-[var(--navy)] dark:text-[var(--amber)]" />
        </div>
        <div className="font-display font-bold text-base sm:text-lg">
          {dragging ? 'Drop files here to attach them' : 'Drag and drop files here'}
        </div>
        <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
          Select one or multiple photos, videos, audio clips, screenshots, receipts, contracts, or any supporting digital files.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={disabled || remainingSlots <= 0}
            onClick={() => browseInputRef.current?.click()}
            className="h-11 px-5 rounded-xl bg-[var(--navy)] text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            Browse files
          </button>
          <span className="text-xs text-[var(--muted)]">
            Up to {MAX_EVIDENCE_FILE_BYTES / (1024 * 1024)} MB per file · {remainingSlots} slot{remainingSlots === 1 ? '' : 's'} left
          </span>
        </div>

        <div className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
          <Lock className="w-3.5 h-3.5 text-[var(--verified)]" />
          <span>Encrypted on upload with a SHA-256 integrity hash and linked privately to your case.</span>
        </div>
      </div>

      {/* Validation warnings */}
      {validationErrors.length > 0 && (
        <div role="alert" className="rounded-xl border border-[var(--sos)]/40 bg-[var(--sos)]/5 p-3.5 space-y-1 text-xs text-[var(--sos)]">
          {validationErrors.map((err, idx) => (
            <div key={idx} className="flex items-start gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* Staged file previews & controls */}
      {items.length > 0 && (
        <div className="space-y-3" aria-label="Attached evidence files" data-testid="staged-evidence-list">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span>Attached files ({items.length}) — review, replace, or remove before submitting</span>
            {!disabled && (
              <button
                type="button"
                onClick={() => {
                  items.forEach(revokeStagedItem);
                  onChange([]);
                  setValidationErrors([]);
                }}
                className="underline hover:text-[var(--sos)] cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          <div className="space-y-3">
            {items.map((item) => {
              const Icon = CATEGORY_ICONS[item.category];
              return (
                <div
                  key={item.id}
                  data-testid="staged-evidence-item"
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row gap-3.5">
                    {/* Thumbnail / Preview */}
                    <div className="w-full sm:w-24 h-36 sm:h-24 rounded-xl border border-[var(--border)] bg-[var(--card)] overflow-hidden shrink-0 flex items-center justify-center">
                      {item.previewKind === 'image' && item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={`Preview of ${item.fileName}`}
                          className="w-full h-full object-cover"
                        />
                      ) : item.previewKind === 'video' && item.previewUrl ? (
                        <video
                          src={item.previewUrl}
                          controls
                          preload="metadata"
                          aria-label={`Video preview of ${item.fileName}`}
                          className="w-full h-full object-cover"
                        />
                      ) : item.previewKind === 'audio' && item.previewUrl ? (
                        <div className="p-2 flex flex-col items-center gap-1.5 w-full">
                          <Mic className="w-6 h-6 text-[var(--amber)]" />
                          <span className="text-[10px] text-[var(--muted)] font-semibold">Audio</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-[var(--muted)]">
                          <Icon className="w-7 h-7" />
                          <span className="text-[10px] font-mono-data uppercase">
                            {item.fileName.includes('.') ? item.fileName.split('.').pop()?.slice(0, 5) : 'FILE'}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Metadata, category & notes */}
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[var(--ink)] break-all">
                            {item.fileName}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--muted)] mt-0.5 font-mono-data">
                            <span>{formatFileSize(item.sizeBytes)}</span>
                            <span>{item.mimeType}</span>
                            {item.sha256 ? (
                              <span className="inline-flex items-center gap-1 text-[var(--verified)]">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                SHA-256: {item.sha256.slice(0, 10)}…
                              </span>
                            ) : (
                              <span>Checking integrity…</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.status !== 'uploading' && item.status !== 'done' && !disabled && (
                            <button
                              type="button"
                              onClick={() => {
                                setReplaceTargetId(item.id);
                                replaceInputRef.current?.click();
                              }}
                              aria-label={`Replace ${item.fileName}`}
                              className="h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--card)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-[var(--ink)]"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Replace
                            </button>
                          )}
                          {item.status !== 'uploading' && !disabled && (
                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              aria-label={`Remove ${item.fileName}`}
                              className="h-8 px-2.5 rounded-lg border border-[var(--sos)]/30 text-[var(--sos)] bg-[var(--card)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--sos)]/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          )}
                        </div>
                      </div>

                      {item.previewKind === 'audio' && item.previewUrl && (
                        <audio src={item.previewUrl} controls preload="metadata" className="w-full h-9" />
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <label className="block">
                          <span className="text-[11px] text-[var(--muted)] block mb-1">Evidence type</span>
                          <div className="relative">
                            <select
                              value={item.category}
                              disabled={disabled || item.status === 'uploading' || item.status === 'done'}
                              onChange={(e) => updateCategory(item.id, e.target.value as EvidenceCategory)}
                              aria-label={`Evidence type for ${item.fileName}`}
                              className="w-full h-9 pl-2.5 pr-8 appearance-none rounded-lg border border-[var(--border)] bg-[var(--card)] font-medium cursor-pointer"
                            >
                              {EVIDENCE_CATEGORIES.map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-[var(--muted)] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                          </div>
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-[var(--muted)] block mb-1">Short note (optional)</span>
                          <input
                            value={item.notes}
                            disabled={disabled || item.status === 'uploading' || item.status === 'done'}
                            onChange={(e) => updateNotes(item.id, e.target.value)}
                            maxLength={400}
                            placeholder="e.g. Order handoff chat screenshot"
                            aria-label={`Note for ${item.fileName}`}
                            className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)]"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Upload progress bar */}
                  {(item.status === 'uploading' || item.status === 'done' || item.status === 'error') && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
                      <div className="flex items-center justify-between text-xs font-medium">
                        {item.status === 'uploading' && (
                          <span className="text-[var(--navy)] dark:text-[var(--amber)]">
                            Encrypting & uploading… {item.progress}%
                          </span>
                        )}
                        {item.status === 'done' && (
                          <span className="text-[var(--verified)] inline-flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" /> Uploaded & secured
                          </span>
                        )}
                        {item.status === 'error' && (
                          <span className="text-[var(--sos)] inline-flex items-center gap-1">
                            <AlertCircle className="w-4 h-4" /> {item.error || 'Upload failed'}
                          </span>
                        )}
                        {item.status === 'error' && onRetryItem && (
                          <button
                            type="button"
                            onClick={() => onRetryItem(item.id)}
                            className="text-xs font-semibold underline cursor-pointer text-[var(--ink)]"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                      <div
                        role="progressbar"
                        aria-valuenow={item.progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Upload progress for ${item.fileName}`}
                        className="w-full h-2 rounded-full bg-[var(--border)] overflow-hidden"
                      >
                        <div
                          className={`h-full transition-all duration-150 ${
                            item.status === 'done'
                              ? 'bg-[var(--verified)]'
                              : item.status === 'error'
                                ? 'bg-[var(--sos)]'
                                : 'bg-[var(--amber)]'
                          }`}
                          style={{ width: `${item.status === 'done' ? 100 : item.progress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
