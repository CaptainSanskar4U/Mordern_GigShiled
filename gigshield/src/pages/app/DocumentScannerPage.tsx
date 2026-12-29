import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileSearch,
  FileText,
  Loader2,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { DocumentCitation } from '../../lib/rag-logic';

interface DocumentQaItem {
  id: string;
  question: string;
  answer: string;
  foundInDocument: boolean;
  citations: DocumentCitation[];
  provider: 'gemini' | 'local-rag';
  retrievalMode?: 'hybrid' | 'lexical';
  at: string;
}

interface ScannedDocSummary {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  extractionMethod: 'direct-text' | 'gemini-pdf' | 'gemini-ocr';
  chunkCount: number;
  qaHistory: DocumentQaItem[];
  uploadedAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extractionLabel(method: ScannedDocSummary['extractionMethod']): string {
  if (method === 'gemini-pdf') return 'PDF layout extraction';
  if (method === 'gemini-ocr') return 'Scanned image OCR';
  return 'Direct text index';
}

const ACCEPTED_TYPES = '.pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp';

export const DocumentScannerPage: React.FC = () => {
  const { authFetch, lang, pushToast, pendingScannerDocId, setPendingScannerDocId } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const qaEndRef = useRef<HTMLDivElement | null>(null);

  const [docs, setDocs] = useState<ScannedDocSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeCitation, setActiveCitation] = useState<DocumentCitation | null>(null);

  const selectedDoc = docs.find((d) => d.id === selectedId) || null;

  const loadDocuments = useCallback(async () => {
    setLoadingList(true);
    setErrorMsg('');
    try {
      const res = await authFetch('/api/v1/documents');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not load uploaded documents.');
      const list: ScannedDocSummary[] = data.documents || [];
      setDocs(list);
      if (pendingScannerDocId && list.some((d) => d.id === pendingScannerDocId)) {
        setSelectedId(pendingScannerDocId);
        setPendingScannerDocId(null);
      } else {
        setSelectedId((prev) => (prev && list.some((d) => d.id === prev) ? prev : list[0]?.id || null));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load documents.');
    } finally {
      setLoadingList(false);
    }
  }, [authFetch, pendingScannerDocId, setPendingScannerDocId]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    setActiveCitation(null);
  }, [selectedId]);

  useEffect(() => {
    qaEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [selectedDoc?.qaHistory.length, asking]);

  const handleUploadFile = async (file: File) => {
    if (file.size === 0) {
      pushToast('This file appears empty. Choose another document.', 'error');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      pushToast('Maximum document size is 15 MB.', 'error');
      return;
    }
    setUploading(true);
    setErrorMsg('');
    try {
      const res = await authFetch('/api/v1/documents/upload', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
          'X-File-Type': encodeURIComponent(file.type || 'application/octet-stream'),
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || 'Upload failed.');
      }
      const doc: ScannedDocSummary = data.document;
      setDocs((prev) => [doc, ...prev]);
      setSelectedId(doc.id);
      pushToast(`Indexed ${doc.fileName} (${doc.chunkCount} passages).`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not analyze document.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (id: string, name: string) => {
    setDeletingId(id);
    try {
      const res = await authFetch(`/api/v1/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not remove document.');
      setDocs((prev) => {
        const next = prev.filter((d) => d.id !== id);
        if (selectedId === id) setSelectedId(next[0]?.id || null);
        return next;
      });
      pushToast(`Removed ${name}.`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc) return;
    const trimmed = question.trim();
    if (trimmed.length < 2) return;
    setAsking(true);
    setErrorMsg('');
    try {
      const res = await authFetch(`/api/v1/documents/${encodeURIComponent(selectedDoc.id)}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: trimmed, language: lang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not answer from document.');
      const updatedDoc: ScannedDocSummary = data.document;
      setDocs((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)));
      setQuestion('');
      const latestCitations: DocumentCitation[] = data.entry?.citations || [];
      if (latestCitations.length > 0) setActiveCitation(latestCitations[0]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Query failed.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">Document Q&amp;A</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Upload a notice, contract, or payout sheet and ask simple questions in English, Hindi, or Marathi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="gs-btn-primary h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
        >
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          <span>{uploading ? 'Indexing file…' : 'Upload document'}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleUploadFile(file);
          }}
        />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--sos)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--sos)] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] gap-5 items-start">
        {/* Left: Upload Zone + Separate Document List */}
        <section className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleUploadFile(file);
            }}
            className={`rounded-2xl border border-dashed p-4 text-center transition-colors ${
              dragging
                ? 'border-[var(--amber)] bg-[var(--card-subtle)]'
                : 'border-[var(--border-strong)] bg-[var(--card)]'
            }`}
          >
            <FileSearch className="w-6 h-6 mx-auto text-[var(--muted)] mb-2" />
            <p className="text-xs font-semibold">Drop a file here to analyze separately</p>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              PDF, TXT, MD, CSV · PNG, JPG, WEBP (OCR) · Max 15 MB
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="mt-3 h-8 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold hover:bg-[var(--card-subtle)] cursor-pointer disabled:opacity-50"
            >
              Choose file
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Uploaded Documents
              </h2>
              <span className="text-xs font-mono-data text-[var(--muted)]">{docs.length}</span>
            </div>

            {loadingList ? (
              <div className="p-5 flex items-center gap-2 text-sm text-[var(--muted)]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading files…</span>
              </div>
            ) : docs.length === 0 ? (
              <p className="p-4 text-xs text-[var(--muted)] leading-relaxed">
                No documents uploaded yet. Each file gets its own isolated search index and question history.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {docs.map((doc) => {
                  const isActive = doc.id === selectedId;
                  return (
                    <li
                      key={doc.id}
                      className={`px-3 py-2.5 flex items-start gap-2 transition-colors ${
                        isActive ? 'bg-[var(--card-subtle)]' : 'hover:bg-[var(--surface)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(doc.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <FileText
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[var(--amber)]' : 'text-[var(--muted)]'
                            }`}
                          />
                          <span className="text-xs font-semibold truncate">{doc.fileName}</span>
                        </div>
                        <p className="text-[11px] font-mono-data text-[var(--muted)] mt-1 pl-6">
                          {doc.pageCount}p · {doc.chunkCount} passages · {formatBytes(doc.sizeBytes)}
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${doc.fileName}`}
                        disabled={deletingId === doc.id}
                        onClick={() => void handleDelete(doc.id, doc.fileName)}
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--sos)] cursor-pointer disabled:opacity-50"
                      >
                        {deletingId === doc.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Right: Document-Only Q&A Workspace */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] flex flex-col min-h-[560px]">
          {!selectedDoc ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <BookOpen className="w-10 h-10 text-[var(--muted)] mb-3" />
              <h2 className="font-display font-bold text-lg">Strict Document-Only Assistant</h2>
              <p className="text-sm text-[var(--muted)] max-w-md mt-2 leading-relaxed">
                Upload a contract, deactivation notice, policy PDF, payout CSV, or photo of a letter. Answers use only passages retrieved from that file—with exact page, section, and paragraph citations.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 gs-btn-primary h-10 px-5 rounded-xl text-sm font-semibold cursor-pointer inline-flex items-center gap-2"
              >
                <Upload className="w-4 h-4" />
                Upload your first document
              </button>
            </div>
          ) : (
            <>
              {/* Document Header */}
              <div className="px-5 py-4 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-lg truncate">{selectedDoc.fileName}</h2>
                  <p className="text-xs font-mono-data text-[var(--muted)] mt-0.5">
                    {selectedDoc.pageCount} {selectedDoc.pageCount === 1 ? 'page' : 'pages'} · {selectedDoc.chunkCount} indexed passages · {extractionLabel(selectedDoc.extractionMethod)}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--verified)] shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Grounded strictly in this file</span>
                </div>
              </div>

              {/* Conversation History */}
              <div className="flex-1 p-5 space-y-5 overflow-y-auto max-h-[540px]">
                {selectedDoc.qaHistory.length === 0 ? (
                  <div className="space-y-4">
                    <p className="text-sm text-[var(--muted)] leading-relaxed">
                      Ask a question about <strong className="text-[var(--ink)]">{selectedDoc.fileName}</strong>. Outside knowledge is blocked—if a detail is missing from the file, the scanner will tell you directly.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        'Summarize the main rules or terms in this document.',
                        'Are there any deadlines, penalties, or appeal steps listed?',
                        'What payment amounts or dates appear in this file?',
                      ].map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => setQuestion(prompt)}
                          className="text-left text-xs px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  selectedDoc.qaHistory.map((item) => (
                    <div key={item.id} className="space-y-2.5">
                      <div className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[var(--navy)] text-white dark:bg-[#FF8500] dark:text-[#0B0E14] px-4 py-2.5 text-sm font-medium">
                          {item.question}
                        </div>
                      </div>

                      <div className="max-w-[92%] space-y-2">
                        <div
                          className={`rounded-2xl rounded-tl-sm border px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                            item.foundInDocument
                              ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]'
                              : 'border-[var(--amber)] bg-[var(--surface)] text-[var(--ink)]'
                          }`}
                        >
                          {!item.foundInDocument && (
                            <p className="text-xs font-semibold text-[var(--amber)] mb-1 flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Not found in uploaded document
                            </p>
                          )}
                          <p>{item.answer}</p>
                        </div>

                        {item.citations.length > 0 && (
                          <div className="space-y-1.5 pl-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                                Retrieved sources
                              </p>
                              {item.retrievalMode && (
                                <span className="text-[10px] font-mono-data text-[var(--muted)]">
                                  {item.retrievalMode === 'hybrid'
                                    ? 'Hybrid · BM25 + semantic'
                                    : 'Lexical · BM25'}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {item.citations.map((cit, idx) => {
                                const selected = activeCitation?.chunkId === cit.chunkId;
                                return (
                                  <button
                                    key={`${item.id}-${cit.chunkId}-${idx}`}
                                    type="button"
                                    onClick={() => setActiveCitation(selected ? null : cit)}
                                    className={`text-[11px] font-mono-data px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                                      selected
                                        ? 'border-[var(--amber)] bg-[var(--card-subtle)] text-[var(--ink)] font-semibold'
                                        : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)] hover:border-[var(--border-strong)]'
                                    }`}
                                  >
                                    Page {cit.page} · {cit.section} · ¶{cit.paragraph}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}

                {asking && (
                  <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Searching passages strictly inside this document…</span>
                  </div>
                )}
                <div ref={qaEndRef} />
              </div>

              {/* Active Citation Excerpt Strip */}
              {activeCitation && (
                <div className="mx-5 mb-3 rounded-xl border border-[var(--border-strong)] bg-[var(--card-subtle)] px-4 py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-data font-semibold">
                      Source excerpt · Page {activeCitation.page} · {activeCitation.section} · Paragraph {activeCitation.paragraph}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveCitation(null)}
                      className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer font-semibold"
                    >
                      Close
                    </button>
                  </div>
                  <blockquote className="text-[var(--ink)] leading-relaxed italic">
                    “{activeCitation.quote}”
                  </blockquote>
                </div>
              )}

              {/* Question Form */}
              <form
                onSubmit={handleAsk}
                className="p-4 border-t border-[var(--border)] flex items-end gap-2"
              >
                <div className="flex-1">
                  <label htmlFor="scanner-question" className="sr-only">
                    Ask a question about this document
                  </label>
                  <input
                    id="scanner-question"
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    disabled={asking}
                    placeholder={`Ask strictly about ${selectedDoc.fileName}…`}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--amber)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={asking || question.trim().length < 2}
                  className="gs-btn-primary h-11 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Ask</span>
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
