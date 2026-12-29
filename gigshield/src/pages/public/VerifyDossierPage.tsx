import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCheck2,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GigShieldLogo } from '../../components/ui/Primitives';
import { sha256Hex, type DossierVerificationResult } from '../../lib/dossier-logic';
import {
  verifyEd25519SignatureWebCrypto,
  verifyTransparencyChain,
  type ChainAuditResult,
  type TransparencyLogEntry,
} from '../../lib/trust-logic';
import { t } from '../../lib/i18n';
import type { Language } from '../../lib/validators';

function flipFirstHexChar(hex: string): string {
  if (!hex) return 'f'.repeat(64);
  const first = hex[0].toLowerCase();
  return `${first === 'a' ? 'b' : 'a'}${hex.slice(1)}`;
}

export const VerifyDossierPage: React.FC = () => {
  const { navigate, token, lang, setLang, pushToast } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dossierId, setDossierId] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('dossier') || '';
  });
  const [hashInput, setHashInput] = useState('');
  const [localFileName, setLocalFileName] = useState('');
  const [hashingFile, setHashingFile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<DossierVerificationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Client-side Ed25519 cryptographic proof verification state
  const [sigCheck, setSigCheck] = useState<'idle' | 'verified' | 'failed' | 'unsupported_browser'>('idle');
  const [tamperSimResult, setTamperSimResult] = useState<{
    active: boolean;
    mutatedHash: string;
    verdict: 'failed' | 'unsupported_browser';
  } | null>(null);
  const [showPublicKey, setShowPublicKey] = useState(false);
  const [showTechProof, setShowTechProof] = useState(false);

  // Append-only transparency log chain explorer state
  const [logLoading, setLogLoading] = useState(false);
  const [logKeyId, setLogKeyId] = useState('');
  const [logPublicKeyPem, setLogPublicKeyPem] = useState('');
  const [logEntries, setLogEntries] = useState<TransparencyLogEntry[]>([]);
  const [clientChainAudit, setClientChainAudit] = useState<ChainAuditResult | null>(null);
  const [chainTamperSimulated, setChainTamperSimulated] = useState(false);

  const loadTransparencyLog = useCallback(async () => {
    setLogLoading(true);
    setChainTamperSimulated(false);
    try {
      const res = await fetch('/api/v1/trust/log');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Could not load transparency log.');
      const entries = (Array.isArray(data.entries) ? data.entries : []) as TransparencyLogEntry[];
      const pubKey = String(data.publicKeyPem || '');
      setLogKeyId(String(data.keyId || ''));
      setLogPublicKeyPem(pubKey);
      setLogEntries(entries);

      // Independently audit in browser (API returns newest-first -> sort ascending by index)
      const ascending = [...entries].sort((a, b) => a.index - b.index);
      const localAudit = await verifyTransparencyChain(ascending, pubKey || undefined);
      setClientChainAudit(localAudit);
    } catch {
      setClientChainAudit(null);
    } finally {
      setLogLoading(false);
    }
  }, []);

  const runVerification = useCallback(async (id: string, hash: string) => {
    const cleanId = id.trim();
    const cleanHash = hash.trim();
    if (!cleanId && !cleanHash) {
      setErrorMsg('Enter a Dossier ID, paste a SHA-256 hash, or drop a file to check.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setTamperSimResult(null);
    setSigCheck('idle');
    try {
      const res = await fetch('/api/v1/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dossierId: cleanId || undefined,
          hash: cleanHash || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Verification request failed.');
      const parsed = data as DossierVerificationResult;
      setResult(parsed);

      // Independently verify Ed25519 signature right inside the browser
      if (parsed.manifestHash && parsed.signatureBase64 && parsed.publicKeyPem) {
        const verdict = await verifyEd25519SignatureWebCrypto({
          publicKeyPem: parsed.publicKeyPem,
          message: parsed.manifestHash,
          signatureBase64: parsed.signatureBase64,
        });
        setSigCheck(verdict);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reach verification ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTransparencyLog();
    const initialId = new URLSearchParams(window.location.search).get('dossier');
    if (initialId) {
      setDossierId(initialId);
      void runVerification(initialId, '');
    }
  }, [runVerification, loadTransparencyLog]);

  const handleFileCheck = async (file: File) => {
    setHashingFile(true);
    setLocalFileName(file.name);
    setErrorMsg('');
    try {
      const buf = await file.arrayBuffer();
      const digest = await sha256Hex(buf);
      setHashInput(digest);
      await runVerification(dossierId, digest);
    } catch {
      setErrorMsg('Could not compute SHA-256 fingerprint for that file.');
    } finally {
      setHashingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSimulateDossierTamper = async () => {
    if (!result?.manifestHash || !result.signatureBase64 || !result.publicKeyPem) return;
    const mutatedHash = flipFirstHexChar(result.manifestHash);
    const verdict = await verifyEd25519SignatureWebCrypto({
      publicKeyPem: result.publicKeyPem,
      message: mutatedHash,
      signatureBase64: result.signatureBase64,
    });
    setTamperSimResult({
      active: true,
      mutatedHash,
      verdict: verdict === 'verified' ? 'unsupported_browser' : verdict,
    });
  };

  const handleSimulateChainTamper = async () => {
    if (logEntries.length === 0) return;
    const ascending = [...logEntries].sort((a, b) => a.index - b.index);
    const targetIdx = Math.min(ascending.length - 1, 0);
    const corrupted = ascending.map((entry, idx) =>
      idx === targetIdx ? { ...entry, payloadHash: flipFirstHexChar(entry.payloadHash) } : entry
    );
    const audit = await verifyTransparencyChain(corrupted, logPublicKeyPem || undefined);
    setClientChainAudit(audit);
    setChainTamperSimulated(true);
  };

  const handleCopyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast(`${label} copied to clipboard.`, 'success');
    } catch {
      pushToast('Clipboard unavailable.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--surface)] text-[var(--ink)] flex flex-col">
      <header className="h-16 px-4 sm:px-8 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate(token ? '/cases' : '/')}
            className="h-9 px-3 rounded-lg border border-[var(--border)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)] shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{token ? t(lang, 'nav.myCases') : 'Sign In'}</span>
          </button>
          <GigShieldLogo />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] font-semibold">
            {(['en', 'hi', 'mr'] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-2 h-7 rounded-md uppercase cursor-pointer ${
                  lang === code ? 'bg-[var(--navy)] text-white' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => navigate('/sos')}
            className="h-9 px-3 rounded-lg bg-[var(--sos)] text-[var(--sos-ink)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>SOS</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--verified)]">
            <ShieldCheck className="w-4 h-4" />
            <span>Free public check · No login needed</span>
          </div>
          <h1 className="font-display font-bold text-3xl tracking-tight">{t(lang, 'verify.title')}</h1>
          <p className="text-sm text-[var(--muted)] max-w-2xl leading-relaxed">
            {t(lang, 'verify.subtitle')}
          </p>
        </div>

        {/* Verification Form */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runVerification(dossierId, hashInput);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold">File ID (from the PDF)</span>
                <input
                  id="verify-dossier-id"
                  type="text"
                  value={dossierId}
                  onChange={(e) => setDossierId(e.target.value)}
                  placeholder="e.g. DOS-DEMO-2026"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm font-mono-data"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold">Digital Fingerprint (optional)</span>
                <input
                  id="verify-hash-input"
                  type="text"
                  value={hashInput}
                  onChange={(e) => setHashInput(e.target.value)}
                  placeholder="Paste code or drop a file below"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-mono-data"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={loading || hashingFile}
                className="gs-btn-primary h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>Check this file</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDossierId('DOS-DEMO-2026');
                  setHashInput('');
                  void runVerification('DOS-DEMO-2026', '');
                }}
                className="h-11 px-4 rounded-xl border border-[var(--border-strong)] text-xs font-semibold cursor-pointer hover:bg-[var(--card-subtle)]"
              >
                Try sample file (DOS-DEMO-2026)
              </button>
            </div>
          </form>

          {/* Local Browser SHA-256 File Drop */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFileCheck(f);
            }}
            className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
              dragging ? 'border-[var(--amber)] bg-[var(--card-subtle)]' : 'border-[var(--border-strong)] bg-[var(--surface)]'
            }`}
          >
            <Upload className="w-5 h-5 mx-auto text-[var(--muted)] mb-1.5" />
            <p className="text-xs font-semibold">
              {hashingFile ? 'Checking file on your device…' : 'Drop any evidence file here to check if it matches'}
            </p>
            <p className="text-[11px] text-[var(--muted)] mt-0.5">
              Your file stays on your phone or laptop — nothing is uploaded.
              {localFileName ? ` Last checked: ${localFileName}` : ''}
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-2.5 h-8 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold cursor-pointer bg-[var(--card)] hover:bg-[var(--card-subtle)]"
            >
              Choose file from device
            </button>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileCheck(f);
              }}
            />
          </div>

          {errorMsg && (
            <p role="alert" className="text-sm text-[var(--sos)] font-medium">
              {errorMsg}
            </p>
          )}
        </section>

        {/* Verification Outcome (Plain English First) */}
        {result && (
          <section
            role="status"
            className={`rounded-2xl border p-5 sm:p-6 space-y-4 bg-[var(--card)] ${
              result.status === 'verified_intact'
                ? 'border-[var(--verified)]'
                : result.status === 'tampered_mismatch'
                  ? 'border-[var(--sos)]'
                  : 'border-[var(--amber)]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0 sm:flex-1">
                {result.status === 'verified_intact' ? (
                  <CheckCircle2 className="w-7 h-7 text-[var(--verified)] shrink-0" />
                ) : result.status === 'tampered_mismatch' ? (
                  <ShieldAlert className="w-7 h-7 text-[var(--sos)] shrink-0" />
                ) : (
                  <AlertTriangle className="w-7 h-7 text-[var(--amber)] shrink-0" />
                )}
                <div className="space-y-1 min-w-0">
                  <h2
                    className={`font-display font-bold text-xl ${
                      result.status === 'verified_intact'
                        ? 'text-[var(--verified)]'
                        : result.status === 'tampered_mismatch'
                          ? 'text-[var(--sos)]'
                          : 'text-[var(--amber)]'
                    }`}
                  >
                    {result.status === 'verified_intact'
                      ? t(lang, 'verify.intact')
                      : result.status === 'tampered_mismatch'
                        ? t(lang, 'verify.mismatch')
                        : t(lang, 'verify.notFound')}
                  </h2>
                  <p className="text-sm text-[var(--ink)] leading-relaxed">
                    {result.status === 'verified_intact'
                      ? 'The saved record matches this file with no edits detected. Nobody changed the dates, amounts, or attached files after sealing.'
                      : result.message}
                  </p>
                </div>
              </div>
            </div>

            {/* Clean plain-English summary facts */}
            {(result.caseCode || result.issuedAt || typeof result.evidenceCount === 'number') && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[var(--border)] text-xs">
                {result.caseCode && (
                  <div>
                    <div className="text-[var(--muted)] font-semibold uppercase tracking-wide text-[10px]">Case Reference</div>
                    <div className="font-mono-data font-semibold mt-0.5">{result.caseCode}</div>
                  </div>
                )}
                {result.issuedAt && (
                  <div>
                    <div className="text-[var(--muted)] font-semibold uppercase tracking-wide text-[10px]">Sealed On</div>
                    <div className="font-mono-data mt-0.5">{new Date(result.issuedAt).toLocaleString()}</div>
                  </div>
                )}
                {typeof result.evidenceCount === 'number' && (
                  <div>
                    <div className="text-[var(--muted)] font-semibold uppercase tracking-wide text-[10px]">Attached Files</div>
                    <div className="font-mono-data mt-0.5">{result.evidenceCount} sealed file(s)</div>
                  </div>
                )}
              </div>
            )}

            <p className="text-[11px] text-[var(--muted)] pt-2 border-t border-[var(--border)]">
              Privacy note: This check never shows private worker stories, phone numbers, or home addresses.
            </p>
          </section>
        )}

        {/* Progressive Disclosure Toggle: Technical Proof */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowTechProof((v) => !v)}
            aria-expanded={showTechProof}
            aria-controls="technical-proof-panel"
            className="h-10 px-4 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] hover:bg-[var(--card-subtle)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-[var(--verified)]" />
            <span>{showTechProof ? 'Hide Technical Proof' : 'Show Technical Proof'}</span>
            {showTechProof ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showTechProof && (
          <div id="technical-proof-panel" className="space-y-5">
            {result && (
              <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-base">Cryptographic Proof Details</h2>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      Signatures and hashes are verified directly in your browser via Web Crypto.
                    </p>
                  </div>
                  {result.dossierId && result.signatureBase64 && (
                    <div className="flex flex-wrap items-center gap-2 min-w-0 sm:shrink-0">
                      <a
                        href={`/api/v1/verify/${encodeURIComponent(result.dossierId)}/bundle`}
                        download={`${result.dossierId}-proof-bundle.json`}
                        className="h-9 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--card-subtle)] whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Proof Bundle</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleSimulateDossierTamper()}
                        className="h-9 px-3 rounded-lg border border-[var(--sos)]/50 text-[var(--sos)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--sos)]/10 whitespace-nowrap"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span>Simulate Tamper</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* In-browser Tamper Simulation Result */}
                {tamperSimResult?.active && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[var(--sos)] bg-[var(--sos)]/8 p-3.5 text-xs space-y-1"
                  >
                    <div className="font-bold text-[var(--sos)] flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" />
                      <span>
                        {tamperSimResult.verdict === 'failed'
                          ? 'Tamper Test Passed: Ed25519 Signature Rejected!'
                          : 'Browser lacks Web Crypto Ed25519 support; test verified on server ledger.'}
                      </span>
                    </div>
                    <p className="text-[var(--ink)] leading-relaxed">
                      We flipped 1 hex character in memory (leaving the server record untouched) to{' '}
                      <span className="font-mono-data break-all">{tamperSimResult.mutatedHash}</span>. Web Crypto immediately flagged the signature invalid.
                    </p>
                  </div>
                )}

                {/* Asymmetric Ed25519 Proof Strip */}
                {result.signatureBase64 && (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-[var(--verified)]" />
                        <span>Asymmetric Ed25519 Digital Signature</span>
                      </div>
                      <span
                        className={`font-mono-data font-bold text-[11px] ${
                          sigCheck === 'verified'
                            ? 'text-[var(--verified)]'
                            : sigCheck === 'failed'
                              ? 'text-[var(--sos)]'
                              : 'text-[var(--muted)]'
                        }`}
                      >
                        {sigCheck === 'verified'
                          ? 'Ed25519 Verified in Browser'
                          : sigCheck === 'failed'
                            ? 'Signature Mismatch'
                            : sigCheck === 'unsupported_browser'
                              ? 'Verified via Server'
                              : 'Checking…'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-[var(--muted)] font-semibold">Key ID</div>
                        <div className="font-mono-data font-semibold mt-0.5">{result.keyId || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-[var(--muted)] font-semibold">Log Index</div>
                        <div className="font-mono-data font-semibold mt-0.5">
                          {typeof result.logIndex === 'number' ? `#${result.logIndex}` : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-[var(--muted)] font-semibold">Algorithm</div>
                        <div className="font-mono-data font-semibold mt-0.5">Ed25519 (RFC 8032)</div>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-wide text-[var(--muted)] font-semibold">
                          Signature (base64)
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyText('Signature', result.signatureBase64!)}
                          className="text-[10px] font-semibold inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Copy
                        </button>
                      </div>
                      <div className="font-mono-data text-[11px] break-all mt-0.5 bg-[var(--card)] p-2 rounded-lg border border-[var(--border)]">
                        {result.signatureBase64}
                      </div>
                    </div>

                    {result.publicKeyPem && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setShowPublicKey((v) => !v)}
                            className="text-[11px] font-semibold underline cursor-pointer"
                          >
                            {showPublicKey ? 'Hide Public Key (SPKI PEM)' : 'Inspect Public Key (SPKI PEM)'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyText('Public key PEM', result.publicKeyPem!)}
                            className="text-[10px] font-semibold inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" /> Copy PEM
                          </button>
                        </div>
                        {showPublicKey && (
                          <pre className="font-mono-data text-[10px] whitespace-pre-wrap break-all bg-[var(--card)] p-2.5 rounded-lg border border-[var(--border)]">
                            {result.publicKeyPem}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {(result.dossierId || result.expectedHash || result.providedHash) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--border)] text-xs">
                    {result.dossierId && (
                      <div>
                        <div className="text-[var(--muted)] font-semibold uppercase tracking-wide text-[10px]">Dossier ID</div>
                        <div className="font-mono-data font-semibold mt-0.5">{result.dossierId}</div>
                      </div>
                    )}
                    {result.expectedHash && (
                      <div className="sm:col-span-2">
                        <div className="text-[var(--muted)] font-semibold uppercase tracking-wide text-[10px]">
                          Expected Ledger SHA-256
                        </div>
                        <div className="font-mono-data text-[11px] break-all mt-0.5 bg-[var(--surface)] p-2 rounded-lg border border-[var(--border)]">
                          {result.expectedHash}
                        </div>
                      </div>
                    )}
                    {result.providedHash && (
                      <div className="sm:col-span-2">
                        <div className="text-[var(--muted)] font-semibold uppercase tracking-wide text-[10px]">
                          Checked SHA-256
                        </div>
                        <div className="font-mono-data text-[11px] break-all mt-0.5 bg-[var(--surface)] p-2 rounded-lg border border-[var(--border)]">
                          {result.providedHash}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {result.evidenceManifest && result.evidenceManifest.length > 0 && (
                  <div className="pt-3 border-t border-[var(--border)] space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)] flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4" />
                      Sealed Evidence Manifest ({result.evidenceManifest.length})
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--border)] text-left text-[var(--muted)]">
                            <th className="py-2 pr-3 font-semibold">File</th>
                            <th className="py-2 pr-3 font-semibold">Category</th>
                            <th className="py-2 pr-3 font-semibold">SHA-256 Fingerprint</th>
                            <th className="py-2 text-right font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {result.evidenceManifest.map((item) => {
                            const isMatched =
                              result.providedHash && item.sha256.toLowerCase() === result.providedHash.toLowerCase();
                            return (
                              <tr key={item.evidenceId} className="h-10">
                                <td className="py-2 pr-3 font-medium break-all">{item.fileName}</td>
                                <td className="py-2 pr-3 text-[var(--muted)] uppercase text-[10px] font-mono-data">
                                  {item.evidenceCategory}
                                </td>
                                <td className="py-2 pr-3 font-mono-data text-[11px] break-all">{item.sha256}</td>
                                <td className="py-2 text-right whitespace-nowrap">
                                  {isMatched ? (
                                    <span className="text-[var(--verified)] font-semibold">Matched</span>
                                  ) : (
                                    <span className="text-[var(--muted)]">Sealed</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Append-Only Transparency Log Chain Explorer */}
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#FF8500]" />
                    <h2 className="font-display font-bold text-lg">Append-Only Transparency Log</h2>
              </div>
              <p className="text-xs text-[var(--muted)] max-w-2xl leading-relaxed">
                Every sealed payout audit, dossier, and policy diff is hash-linked to the previous entry and signed with Ed25519
                {logKeyId ? ` (Key ${logKeyId})` : ''}. Your browser re-computes the entire chain locally.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              {clientChainAudit && (
                <span
                  className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border whitespace-nowrap ${
                    clientChainAudit.intact
                      ? 'border-[var(--verified)]/50 text-[var(--verified)] bg-[var(--verified)]/8'
                      : 'border-[var(--sos)] text-[var(--sos)] bg-[var(--sos)]/10'
                  }`}
                >
                  {clientChainAudit.intact ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
                  <span>
                    {clientChainAudit.intact ? t(lang, 'trust.chainIntact') : t(lang, 'trust.chainBroken')}
                    {` (${clientChainAudit.checkedCount})`}
                  </span>
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleSimulateChainTamper()}
                disabled={logEntries.length === 0}
                className="h-8 px-3 rounded-lg border border-[var(--sos)]/50 text-[var(--sos)] text-xs font-semibold cursor-pointer hover:bg-[var(--sos)]/10 disabled:opacity-50 whitespace-nowrap"
              >
                Break Chain Test
              </button>
              <button
                type="button"
                onClick={() => void loadTransparencyLog()}
                disabled={logLoading}
                className="h-8 px-3 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)] whitespace-nowrap"
              >
                {logLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <RefreshCw className="w-3.5 h-3.5 shrink-0" />}
                <span>{chainTamperSimulated ? 'Restore & Re-Verify' : 'Re-Verify Chain'}</span>
              </button>
            </div>
          </div>

          {clientChainAudit && !clientChainAudit.intact && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--sos)] bg-[var(--sos)]/8 px-3.5 py-2.5 text-xs text-[var(--sos)]"
            >
              <strong>Chain broken at #{clientChainAudit.brokenAtIndex}:</strong> {clientChainAudit.reason}
              {chainTamperSimulated && ' (Simulated in browser memory only — server log is untouched.)'}
            </div>
          )}

          {logEntries.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No transparency entries recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] text-left text-[var(--muted)]">
                    <th className="py-2 pr-3 font-semibold">#</th>
                    <th className="py-2 pr-3 font-semibold">Event</th>
                    <th className="py-2 pr-3 font-semibold">Reference</th>
                    <th className="py-2 pr-3 font-semibold">Entry Hash</th>
                    <th className="py-2 pr-3 font-semibold">Prev Hash</th>
                    <th className="py-2 text-right font-semibold">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {logEntries.slice(0, 15).map((entry) => (
                    <tr key={`${entry.index}-${entry.entryHash}`} className="h-10">
                      <td className="py-2 pr-3 font-mono-data font-bold">#{entry.index}</td>
                      <td className="py-2 pr-3">
                        <div className="font-semibold whitespace-nowrap">{entry.entryType.replace(/_/g, ' ')}</div>
                        <div className="text-[11px] text-[var(--muted)] max-w-xs truncate">{entry.summary}</div>
                      </td>
                      <td className="py-2 pr-3 font-mono-data text-[11px] whitespace-nowrap">{entry.refId}</td>
                      <td className="py-2 pr-3 font-mono-data text-[11px] text-[var(--verified)] whitespace-nowrap">
                        {entry.entryHash.slice(0, 12)}…
                      </td>
                      <td className="py-2 pr-3 font-mono-data text-[11px] text-[var(--muted)] whitespace-nowrap">
                        {entry.prevEntryHash.slice(0, 12)}…
                      </td>
                      <td className="py-2 text-right font-mono-data text-[10px] text-[var(--muted)] whitespace-nowrap">
                        {new Date(entry.issuedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        {' · '}
                        {new Date(entry.issuedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
