import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Loader2,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { DossierLedgerRecord } from '../../lib/dossier-logic';
import { formatInr, type PayoutAuditResult } from '../../lib/payout-auditor-logic';
import type { CaseAnalysis } from '../../lib/ai-agent-logic';
import type { PolicyAlert } from '../../lib/policy-radar-data';
import { CASE_STATUS_LABELS, type CaseStatus } from '../../lib/case-lifecycle';

interface DossierModalProps {
  caseData: {
    id: string;
    caseCode: string;
    title: string;
    status: CaseStatus;
    platform?: string;
    location?: string;
    incidentDate?: string;
    incidentTime?: string;
    orderOrTripId?: string;
    impact?: string;
    summary: string;
    agentAnalysis: CaseAnalysis;
    activityLog: Array<{ id: string; title: string; detail?: string; at: string }>;
  };
  onClose: () => void;
  onDossierSealed?: (dossierId: string) => void;
}

export const DossierExportModal: React.FC<DossierModalProps> = ({
  caseData,
  onClose,
  onDossierSealed,
}) => {
  const { authFetch, navigate, pushToast } = useApp();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [dossier, setDossier] = useState<DossierLedgerRecord | null>(null);
  const [payoutAudit, setPayoutAudit] = useState<{ title: string; audit: PayoutAuditResult } | null>(null);
  const [matchedAlerts, setMatchedAlerts] = useState<PolicyAlert[]>([]);
  const [linkedReport, setLinkedReport] = useState<{ title: string; body: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showSignature, setShowSignature] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await authFetch(`/api/v1/cases/${encodeURIComponent(caseData.id)}/dossier`, {
          method: 'POST',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || 'Could not seal grievance dossier.');
        if (cancelled) return;
        const sealed: DossierLedgerRecord = data.dossier;
        setDossier(sealed);
        setPayoutAudit(data.payoutAudit || null);
        setMatchedAlerts(Array.isArray(data.matchedPolicyAlerts) ? data.matchedPolicyAlerts : []);
        setLinkedReport(data.linkedReport || null);
        onDossierSealed?.(sealed.dossierId);

        const verifyUrl = `${window.location.origin}/verify?dossier=${encodeURIComponent(sealed.dossierId)}`;
        const qr = await QRCode.toDataURL(verifyUrl, {
          width: 164,
          margin: 1,
          color: { dark: '#0F172A', light: '#FFFFFF' },
        });
        if (!cancelled) setQrDataUrl(qr);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to generate dossier.';
          setErrorMsg(msg);
          pushToast(msg, 'error');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseData.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tamper-Evident Grievance Dossier"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2 sm:p-6 overflow-y-auto print:static print:bg-white print:p-0"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto print:max-h-none print:shadow-none print:border-0 print:rounded-none"
      >
        {/* Top Modal Controls (hidden on print) */}
        <div className="no-print sticky top-0 z-10 bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Tamper-Evident Grievance Dossier</span>
            {dossier && (
              <span className="font-mono-data text-xs text-slate-300">· {dossier.dossierId}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {dossier && (
              <>
                <a
                  href={`/api/v1/verify/${encodeURIComponent(dossier.dossierId)}/bundle`}
                  download={`${dossier.dossierId}-proof-bundle.json`}
                  className="h-8 px-3 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Proof Bundle</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/verify?dossier=${encodeURIComponent(dossier.dossierId)}`);
                  }}
                  className="h-8 px-3 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Open Verifier</span>
                </button>
              </>
            )}
            <button
              type="button"
              disabled={!dossier}
              onClick={() => window.print()}
              className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dossier modal"
              className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-6 sm:p-10 space-y-6">
          {loading ? (
            <div className="py-20 flex flex-col items-center gap-3 text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin" />
              <p className="text-sm font-medium">Preparing your sealed complaint PDF…</p>
            </div>
          ) : errorMsg || !dossier ? (
            <div className="py-12 text-center space-y-2 text-red-700">
              <p className="font-bold">Could not seal dossier</p>
              <p className="text-sm">{errorMsg}</p>
            </div>
          ) : (
            <>
              {/* Header & QR Seal */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-slate-900">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono-data uppercase tracking-widest text-slate-500">
                    GigShield Formal Grievance Dossier
                  </div>
                  <h2 className="font-display font-bold text-2xl text-slate-900">{caseData.title}</h2>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-mono-data text-slate-600">
                    <span>Case: {caseData.caseCode}</span>
                    <span>·</span>
                    <span>Status: {CASE_STATUS_LABELS[caseData.status]}</span>
                    {caseData.platform && (
                      <>
                        <span>·</span>
                        <span>Platform: {caseData.platform}</span>
                      </>
                    )}
                    {caseData.incidentDate && (
                      <>
                        <span>·</span>
                        <span>Date: {caseData.incidentDate}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 p-2.5 border border-slate-300 rounded-xl shrink-0 bg-slate-50">
                  {qrDataUrl && <img src={qrDataUrl} alt="QR code to verify dossier integrity" className="w-20 h-20" />}
                  <div className="text-[10px] font-mono-data space-y-0.5 max-w-[140px]">
                    <div className="font-bold text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> SEALED
                    </div>
                    <div className="font-semibold text-slate-900">{dossier.dossierId}</div>
                    <div className="text-slate-500">Scan to verify integrity publicly</div>
                  </div>
                </div>
              </div>

              {/* Friendly Seal Strip + Toggleable Digital Signature */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-emerald-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Sealed &amp; ready to verify — scan the QR code to confirm nothing was edited.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSignature((v) => !v)}
                    aria-expanded={showSignature}
                    className="no-print h-7 px-2.5 rounded-lg border border-emerald-300 bg-white text-[11px] font-semibold text-emerald-900 inline-flex items-center gap-1 cursor-pointer hover:bg-emerald-50"
                  >
                    <span>{showSignature ? 'Hide Digital Signature' : 'Show Digital Signature'}</span>
                    {showSignature ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>
                <div className="text-[11px] text-emerald-800">
                  Issued: {new Date(dossier.issuedAt).toLocaleString()} · Check online at{' '}
                  <span className="font-mono-data underline">/verify?dossier={dossier.dossierId}</span>
                </div>
                {(showSignature) && (
                  <div className="pt-2 border-t border-emerald-200 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-900">SHA-256 Digest</span>
                      {dossier.signatureBase64 && (
                        <span className="font-mono-data text-[10px] font-bold text-emerald-900">
                          Ed25519 Signed
                          {dossier.keyId ? ` · Key ${dossier.keyId}` : ''}
                          {typeof dossier.logIndex === 'number' ? ` · Log #${dossier.logIndex}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-data text-[11px] text-emerald-950 break-all">
                      {dossier.manifestHash}
                    </div>
                    {dossier.signatureBase64 && (
                      <div className="text-[10px] text-emerald-900 font-mono-data break-all">
                        Sig (base64): {dossier.signatureBase64.slice(0, 64)}…
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Executive & Plain-Language Summary */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">1. Executive Summary</h3>
                <p className="text-sm leading-relaxed text-slate-800">{caseData.agentAnalysis.executiveSummary}</p>
                {caseData.agentAnalysis.plainSummary && (
                  <p className="text-sm leading-relaxed text-slate-600 italic border-l-2 border-slate-300 pl-3">
                    In simple terms:{' '}
                    {caseData.agentAnalysis.plainSummary.replace(/^in simple terms[:,]?\s*/i, '')}
                  </p>
                )}
              </section>

              {/* Key Details Grid */}
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-y border-slate-200 py-3">
                <div>
                  <span className="text-slate-500 block">Platform</span>
                  <span className="font-semibold">{caseData.platform || 'Not specified'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Location</span>
                  <span className="font-semibold">{caseData.location || 'Not specified'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Order / Trip Ref</span>
                  <span className="font-mono-data font-semibold">{caseData.orderOrTripId || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Reported Impact</span>
                  <span className="font-semibold">{caseData.impact || '—'}</span>
                </div>
              </section>

              {/* Linked Payout Shortfall Audit */}
              {payoutAudit && (
                <section className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    2. Itemised Payout Shortfall Audit ({payoutAudit.title})
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono-data">
                    <div>
                      <span className="text-slate-500 block font-sans">Trips Audited</span>
                      <span className="font-bold text-sm">{payoutAudit.audit.summary.tripCount}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block font-sans">Total Net Paid</span>
                      <span className="font-bold text-sm">{formatInr(payoutAudit.audit.summary.totalNetPaid)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block font-sans">Expected Net</span>
                      <span className="font-bold text-sm">{formatInr(payoutAudit.audit.summary.expectedTotalNet)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block font-sans text-red-700">Recoverable Shortfall</span>
                      <span className="font-bold text-sm text-red-700">
                        {formatInr(payoutAudit.audit.summary.totalRecoverableShortfall)}
                      </span>
                    </div>
                  </div>
                </section>
              )}

              {/* Policy Radar Matched Alerts */}
              {matchedAlerts.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Matched Policy Radar Alerts
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {matchedAlerts.map((a) => (
                      <li key={a.id} className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/70">
                        <span className="font-semibold text-slate-900">{a.title}</span> — {a.summary}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Full SHA-256 Evidence Manifest */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Sealed Evidence Manifest ({dossier.evidenceManifest.length} file{dossier.evidenceManifest.length === 1 ? '' : 's'})
                </h3>
                {dossier.evidenceManifest.length === 0 ? (
                  <p className="text-xs text-slate-500">No files attached at time of sealing.</p>
                ) : (
                  <table className="w-full text-xs border-collapse border border-slate-200">
                    <thead className="bg-slate-100 text-left">
                      <tr>
                        <th className="p-2 border border-slate-200 font-semibold">File Name</th>
                        <th className="p-2 border border-slate-200 font-semibold">Category</th>
                        <th className="p-2 border border-slate-200 font-semibold">SHA-256 Digest</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dossier.evidenceManifest.map((ev) => (
                        <tr key={ev.evidenceId}>
                          <td className="p-2 border border-slate-200 font-medium break-all">{ev.fileName}</td>
                          <td className="p-2 border border-slate-200 font-mono-data uppercase text-[10px]">{ev.evidenceCategory}</td>
                          <td className="p-2 border border-slate-200 font-mono-data text-[10px] break-all">{ev.sha256}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              {/* Linked Complaint Letter */}
              {linkedReport && (
                <section className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Attached Grievance Draft ({linkedReport.title})
                  </h3>
                  <pre className="text-xs whitespace-pre-wrap font-mono-data bg-slate-50 border border-slate-200 rounded-xl p-3.5 leading-relaxed">
                    {linkedReport.body.slice(0, 2200)}
                  </pre>
                </section>
              )}

              {/* Activity Timeline */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Case Timeline</h3>
                <ol className="space-y-1 text-xs">
                  {caseData.activityLog.slice(0, 8).map((log) => (
                    <li key={log.id} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-1">
                      <span>
                        <strong className="text-slate-900">{log.title}</strong>
                        {log.detail ? ` — ${log.detail}` : ''}
                      </span>
                      <span className="font-mono-data text-[10px] text-slate-500 shrink-0">
                        {new Date(log.at).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>

              <footer className="pt-3 border-t border-slate-200 text-[10px] text-slate-500 flex flex-wrap justify-between gap-2">
                <span>Generated by GigShield — Independent worker evidence platform. Not legal advice.</span>
                <span className="font-mono-data">Ledger ID: {dossier.dossierId}</span>
              </footer>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
