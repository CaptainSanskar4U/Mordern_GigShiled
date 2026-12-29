import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assignSpecialistAgent,
  buildDeterministicCaseAnalysis,
  type AgentChatMessage,
  type AssignedAgent,
  type CaseAnalysis,
  type IntakeMessage,
} from '../src/lib/ai-agent-logic';
import type { CaseCategory, EvidenceCategoryType, Language } from '../src/lib/validators';
import type { DocumentChunk, DocumentCitation } from '../src/lib/rag-logic';
import {
  createInitialPolicySnapshots,
  type PolicyAlert,
  type PolicySnapshot,
} from '../src/lib/policy-radar-data';
import type { ReportDraft } from '../src/lib/report-generator-logic';
import type { CaseStatus } from '../src/lib/case-lifecycle';
import {
  calculatePayoutShortfall,
  getAssumptionsForPlatform,
  type PayoutAuditResult,
  type PayoutRateAssumptions,
  type PayoutTripRow,
} from '../src/lib/payout-auditor-logic';
import {
  buildCanonicalManifestPayload,
  type DossierEvidenceManifestItem,
  type DossierLedgerRecord,
} from '../src/lib/dossier-logic';
import type { TransparencyLogEntry } from '../src/lib/trust-logic';
import {
  buildBenchmarkCollectiveSignals,
  type CollectiveSignal,
} from '../src/lib/collective-radar-logic';
import type { PolicySchedulerState } from '../src/lib/policy-diff-logic';
import { createChainedLogEntry, signMessageEd25519 } from './crypto-trust';
import { hashPassword } from './security';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash?: string;
  displayName: string;
  language: Language;
  isJudgeSandbox?: boolean;
  createdAt: string;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
}

export interface EvidenceRecord {
  id: string;
  caseId: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  evidenceCategory: EvidenceCategoryType;
  notes?: string;
  extractedText?: string;
  storageKey?: string;
  uploadedAt: string;
}

export interface ActivityLogEntry {
  id: string;
  title: string;
  detail?: string;
  at: string;
}

export interface CaseRecord {
  id: string;
  ownerId: string;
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
  intakeTranscript: IntakeMessage[];
  assignedAgent: AssignedAgent;
  agentAnalysis: CaseAnalysis;
  agentChat: AgentChatMessage[];
  analysisOutdated: boolean;
  urgentDanger: boolean;
  isDemo: boolean;
  latestDossierId?: string;
  linkedPayoutAuditId?: string;
  activityLog: ActivityLogEntry[];
  evidence: EvidenceRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentQaEntry {
  id: string;
  question: string;
  answer: string;
  foundInDocument: boolean;
  citations: DocumentCitation[];
  provider: 'gemini' | 'local-rag';
  retrievalMode?: 'hybrid' | 'lexical';
  at: string;
}

export interface ScannedDocumentRecord {
  id: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  extractionMethod: 'text' | 'csv' | 'gemini-pdf' | 'gemini-ocr';
  sourceCaseId?: string;
  sourceEvidenceId?: string;
  chunks: DocumentChunk[];
  qaHistory: DocumentQaEntry[];
  uploadedAt: string;
}

export interface PayoutAuditRecord {
  id: string;
  ownerId: string;
  title: string;
  platform: string;
  periodLabel?: string;
  linkedCaseId?: string;
  sourceFileName?: string;
  rows: PayoutTripRow[];
  assumptions: PayoutRateAssumptions;
  audit: PayoutAuditResult;
  createdAt: string;
  updatedAt: string;
}

export const STORAGE_BASE_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'gigshield-local-storage')
  : path.resolve(process.cwd(), '.local-storage');
const DB_FILE_PATH = path.join(STORAGE_BASE_DIR, 'gigshield-db.json');
const MASTER_KEY_PATH = path.join(STORAGE_BASE_DIR, 'master.key');

function ensureStorageDir() {
  if (!fs.existsSync(STORAGE_BASE_DIR)) {
    fs.mkdirSync(STORAGE_BASE_DIR, { recursive: true });
  }
}

/**
 * Returns the persistent AES-256 encryption key:
 * - Prefers process.env.ENCRYPTION_MASTER_KEY for production deployments.
 * - For local hackathon demo persistence, loads or creates `.local-storage/master.key`
 *   (excluded from git) so uploaded encrypted files stay readable across restarts.
 */
export function getEncryptionKey(): Buffer {
  const fromEnv = process.env.ENCRYPTION_MASTER_KEY;
  if (fromEnv && fromEnv.length >= 16) {
    return crypto.createHash('sha256').update(fromEnv).digest();
  }
  ensureStorageDir();
  if (fs.existsSync(MASTER_KEY_PATH)) {
    const hex = fs.readFileSync(MASTER_KEY_PATH, 'utf8').trim();
    if (/^[a-f0-9]{64}$/i.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(MASTER_KEY_PATH, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

export function encryptAndStoreBlob(storageKey: string, data: Buffer): { sizeBytes: number; sha256: string } {
  ensureStorageDir();
  const safeKey = storageKey.replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(STORAGE_BASE_DIR, safeKey);
  if (!resolved.startsWith(STORAGE_BASE_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const tag = cipher.getAuthTag();
  const tmpPath = `${resolved}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.concat([iv, tag, encrypted]));
  fs.renameSync(tmpPath, resolved);
  const sha256 = crypto.createHash('sha256').update(data).digest('hex');
  return { sizeBytes: data.length, sha256 };
}

export function deleteStoredBlob(storageKey: string): void {
  const safeKey = storageKey.replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(STORAGE_BASE_DIR, safeKey);
  if (resolved.startsWith(STORAGE_BASE_DIR + path.sep) && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

export function decryptAndReadBlob(storageKey: string): Buffer | null {
  const safeKey = storageKey.replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(STORAGE_BASE_DIR, safeKey);
  if (!resolved.startsWith(STORAGE_BASE_DIR + path.sep) || !fs.existsSync(resolved)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(resolved);
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  } catch (err) {
    console.error('[Vault] Failed to decrypt blob:', storageKey, err instanceof Error ? err.message : err);
    return null;
  }
}

export const db = {
  users: new Map<string, UserRecord>(),
  sessions: new Map<string, SessionRecord>(),
  cases: new Map<string, CaseRecord>(),
  documents: new Map<string, ScannedDocumentRecord>(),
  policySnapshots: new Map<string, PolicySnapshot[]>(
    Object.entries(createInitialPolicySnapshots())
  ),
  policyAlerts: new Map<string, PolicyAlert[]>(),
  reportDrafts: new Map<string, ReportDraft>(),
  payoutAudits: new Map<string, PayoutAuditRecord>(),
  dossierLedger: new Map<string, DossierLedgerRecord>(),
  transparencyLog: [] as TransparencyLogEntry[],
  collectiveSignals: buildBenchmarkCollectiveSignals(),
  policyScheduler: {
    enabled: true,
    intervalMinutes: 60,
    lastRunAt: null,
    nextRunAt: null,
    cursorIndex: 0,
    cycles: [],
  } as PolicySchedulerState,
};

interface PersistedSnapshot {
  version: number;
  savedAt: string;
  users: Array<[string, UserRecord]>;
  sessions: Array<[string, SessionRecord]>;
  cases: Array<[string, CaseRecord]>;
  documents: Array<[string, ScannedDocumentRecord]>;
  policySnapshots: Array<[string, PolicySnapshot[]]>;
  policyAlerts: Array<[string, PolicyAlert[]]>;
  reportDrafts: Array<[string, ReportDraft]>;
  payoutAudits: Array<[string, PayoutAuditRecord]>;
  dossierLedger: Array<[string, DossierLedgerRecord]>;
  transparencyLog: TransparencyLogEntry[];
  collectiveSignals: CollectiveSignal[];
  policyScheduler: PolicySchedulerState;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function flushStoreToDisk(): void {
  try {
    ensureStorageDir();
    const payload: PersistedSnapshot = {
      version: 3,
      savedAt: new Date().toISOString(),
      users: Array.from(db.users.entries()),
      sessions: Array.from(db.sessions.entries()),
      cases: Array.from(db.cases.entries()),
      documents: Array.from(db.documents.entries()),
      policySnapshots: Array.from(db.policySnapshots.entries()),
      policyAlerts: Array.from(db.policyAlerts.entries()),
      reportDrafts: Array.from(db.reportDrafts.entries()),
      payoutAudits: Array.from(db.payoutAudits.entries()),
      dossierLedger: Array.from(db.dossierLedger.entries()),
      transparencyLog: db.transparencyLog,
      collectiveSignals: db.collectiveSignals,
      policyScheduler: db.policyScheduler,
    };
    const tmp = `${DB_FILE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmp, DB_FILE_PATH);
  } catch (err) {
    console.error('[Store] Atomic flush failed:', err instanceof Error ? err.message : err);
  }
}

export function schedulePersist(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushStoreToDisk();
  }, 120);
}

export function loadStoreFromDisk(): void {
  try {
    ensureStorageDir();
    if (!fs.existsSync(DB_FILE_PATH)) return;
    const raw = fs.readFileSync(DB_FILE_PATH, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as Partial<PersistedSnapshot>;

    if (Array.isArray(parsed.users)) {
      db.users.clear();
      for (const [k, v] of parsed.users) db.users.set(k, v);
    }
    if (Array.isArray(parsed.sessions)) {
      db.sessions.clear();
      const now = Date.now();
      for (const [k, v] of parsed.sessions) {
        if (Date.parse(v.expiresAt) > now) db.sessions.set(k, v);
      }
    }
    if (Array.isArray(parsed.cases)) {
      db.cases.clear();
      for (const [k, v] of parsed.cases) {
        db.cases.set(k, {
          ...v,
          status: v.status || 'draft',
        });
      }
    }
    if (Array.isArray(parsed.documents)) {
      db.documents.clear();
      for (const [k, v] of parsed.documents) db.documents.set(k, v);
    }
    if (Array.isArray(parsed.policySnapshots) && parsed.policySnapshots.length > 0) {
      db.policySnapshots.clear();
      for (const [k, v] of parsed.policySnapshots) db.policySnapshots.set(k, v);
    }
    if (Array.isArray(parsed.policyAlerts)) {
      db.policyAlerts.clear();
      for (const [k, v] of parsed.policyAlerts) db.policyAlerts.set(k, v);
    }
    if (Array.isArray(parsed.reportDrafts)) {
      db.reportDrafts.clear();
      for (const [k, v] of parsed.reportDrafts) db.reportDrafts.set(k, v);
    }
    if (Array.isArray(parsed.payoutAudits)) {
      db.payoutAudits.clear();
      for (const [k, v] of parsed.payoutAudits) db.payoutAudits.set(k, v);
    }
    if (Array.isArray(parsed.dossierLedger)) {
      db.dossierLedger.clear();
      for (const [k, v] of parsed.dossierLedger) db.dossierLedger.set(k, v);
    }
    if (Array.isArray(parsed.transparencyLog)) {
      db.transparencyLog = parsed.transparencyLog;
    }
    if (Array.isArray(parsed.collectiveSignals) && parsed.collectiveSignals.length > 0) {
      db.collectiveSignals = parsed.collectiveSignals;
    }
    if (parsed.policyScheduler && typeof parsed.policyScheduler === 'object') {
      db.policyScheduler = {
        ...db.policyScheduler,
        ...parsed.policyScheduler,
        cycles: Array.isArray(parsed.policyScheduler.cycles) ? parsed.policyScheduler.cycles : [],
      };
    }
    console.log(
      `[Store] Loaded persisted local state: ${db.users.size} users, ${db.cases.size} cases, ${db.dossierLedger.size} dossiers, ${db.transparencyLog.length} log entries.`
    );
  } catch (err) {
    console.error('[Store] Could not load persisted database file:', err instanceof Error ? err.message : err);
  }
}

export const JUDGE_DEMO_EMAIL = 'judge-demo@gigshield.local';
export const JUDGE_DEMO_USER_ID = 'usr-judge-sandbox';

export function buildSampleSwiggyPayoutRows(): PayoutTripRow[] {
  return [
    {
      id: 'trip-s1',
      tripId: 'SWG-994102',
      date: '2026-12-19',
      distanceKm: 6.4,
      baseFarePaid: 32,
      surgePaid: 10,
      incentivePaid: 0,
      deductionAmount: 0,
      netPaid: 42,
      notes: 'Base fare underpaid vs 6.4 km rate',
    },
    {
      id: 'trip-s2',
      tripId: 'SWG-994188',
      date: '2026-12-19',
      distanceKm: 8.2,
      baseFarePaid: 40,
      surgePaid: 0,
      incentivePaid: 0,
      deductionAmount: 65,
      netPaid: -25,
      notes: 'Unexplained customer cancellation penalty',
    },
    {
      id: 'trip-s3',
      tripId: 'SWG-994251',
      date: '2026-12-20',
      distanceKm: 5.0,
      baseFarePaid: 28,
      surgePaid: 15,
      incentivePaid: 0,
      deductionAmount: 0,
      netPaid: 43,
      notes: 'Peak dinner slot',
    },
    {
      id: 'trip-s4',
      tripId: 'SWG-994309',
      date: '2026-12-20',
      distanceKm: 7.5,
      baseFarePaid: 38,
      surgePaid: 0,
      incentivePaid: 0,
      deductionAmount: 30,
      netPaid: 8,
      notes: 'Double wait-time deduction flagged',
    },
    {
      id: 'trip-s5',
      tripId: 'SWG-994412',
      date: '2026-12-21',
      distanceKm: 4.1,
      baseFarePaid: 30,
      surgePaid: 0,
      incentivePaid: 0,
      deductionAmount: 0,
      netPaid: 30,
    },
    {
      id: 'trip-s6',
      tripId: 'SWG-994501',
      date: '2026-12-21',
      distanceKm: 9.0,
      baseFarePaid: 45,
      surgePaid: 10,
      incentivePaid: 0,
      deductionAmount: 0,
      netPaid: 55,
      notes: 'Rain slot under-rate',
    },
    {
      id: 'trip-s7',
      tripId: 'SWG-994611',
      date: '2026-12-22',
      distanceKm: 3.5,
      baseFarePaid: 26,
      surgePaid: 0,
      incentivePaid: 0,
      deductionAmount: 0,
      netPaid: 26,
    },
    {
      id: 'trip-s8',
      tripId: 'SWG-994705',
      date: '2026-12-22',
      distanceKm: 6.0,
      baseFarePaid: 30,
      surgePaid: 0,
      incentivePaid: 0,
      deductionAmount: 0,
      netPaid: 30,
    },
    {
      id: 'trip-s9',
      tripId: 'SWG-994820',
      date: '2026-12-23',
      distanceKm: 5.8,
      baseFarePaid: 32,
      surgePaid: 0,
      incentivePaid: 0,
      deductionAmount: 0,
      netPaid: 32,
    },
    {
      id: 'trip-s10',
      tripId: 'SWG-994933',
      date: '2026-12-23',
      distanceKm: 4.9,
      baseFarePaid: 29,
      surgePaid: 0,
      incentivePaid: 0,
      deductionAmount: 0,
      netPaid: 29,
      notes: '10th trip completed; weekly target bonus missing',
    },
  ];
}

/**
 * Creates or resets the isolated Judge Demo Sandbox workspace so judges can test
 * every flagship flow immediately (case lifecycle, encrypted proof, Payout Audit,
 * Policy Radar cross-flag, Vault->Scanner, and a live verifiable Dossier).
 */
export function seedJudgeSandbox(reset = false): UserRecord {
  if (reset) {
    for (const [id, c] of db.cases.entries()) {
      if (c.ownerId === JUDGE_DEMO_USER_ID) {
        for (const ev of c.evidence) {
          if (ev.storageKey) deleteStoredBlob(ev.storageKey);
        }
        db.cases.delete(id);
      }
    }
    for (const [id, d] of db.documents.entries()) {
      if (d.ownerId === JUDGE_DEMO_USER_ID) db.documents.delete(id);
    }
    for (const [id, r] of db.reportDrafts.entries()) {
      if (r.ownerId === JUDGE_DEMO_USER_ID) db.reportDrafts.delete(id);
    }
    for (const [id, a] of db.payoutAudits.entries()) {
      if (a.ownerId === JUDGE_DEMO_USER_ID) db.payoutAudits.delete(id);
    }
    for (const [id, rec] of db.dossierLedger.entries()) {
      if (rec.caseCode === 'GS-DEMO-2026') db.dossierLedger.delete(id);
    }
    db.policyAlerts.delete(JUDGE_DEMO_USER_ID);
  }

  let user = db.users.get(JUDGE_DEMO_USER_ID);
  if (!user) {
    user = {
      id: JUDGE_DEMO_USER_ID,
      email: JUDGE_DEMO_EMAIL,
      passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
      displayName: 'Rohan Patil (Judge Demo)',
      language: 'en',
      isJudgeSandbox: true,
      createdAt: new Date().toISOString(),
    };
    db.users.set(user.id, user);
  }

  const existingCase = Array.from(db.cases.values()).find((c) => c.ownerId === JUDGE_DEMO_USER_ID);
  if (existingCase && !reset) return user;

  const now = new Date().toISOString();
  const recentIncidentDate = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const caseId = 'case-judge-swiggy';
  const caseCode = 'GS-DEMO-2026';

  // Store a real encrypted sample notice text file so Vault preview, download, and Scanner all work live
  const noticeText = [
    '[Page 1]',
    '# Swiggy Delivery Partner Settlement & Temporary Hold Notice',
    'Partner ID: SWG-PUN-44812 | Date: ' + recentIncidentDate,
    '',
    'Your partner ID was placed under a 7-day compliance review following a missing-item customer report on Order #SWG-994188.',
    'During this review window, penalty deductions of Rs. 65 and Rs. 30 were auto-applied to your weekly settlement ledger without a written hearing.',
    '',
    '# Appeal & Grievance Window',
    'Partners may submit documentary proof (GPS drop timestamp, delivery photo, payout statement CSV) to grievances@swiggy.in within 7 calendar days of notice.',
    'Verified delivery logs and distance-based fare calculations must be reviewed before permanent deactivation.',
  ].join('\n');

  const noticeBuf = Buffer.from(noticeText, 'utf8');
  const noticeKey = `${caseId}_notice.bin`;
  const storedNotice = encryptAndStoreBlob(noticeKey, noticeBuf);

  const evidence: EvidenceRecord[] = [
    {
      id: 'ev-demo-notice',
      caseId,
      ownerId: JUDGE_DEMO_USER_ID,
      fileName: 'swiggy-hold-notice.txt',
      mimeType: 'text/plain',
      sizeBytes: storedNotice.sizeBytes,
      sha256: storedNotice.sha256,
      evidenceCategory: 'document',
      notes: 'Encrypted partner compliance hold notice mentioning the 7-day appeal deadline and ₹65/₹30 deductions.',
      extractedText: noticeText,
      storageKey: noticeKey,
      uploadedAt: now,
    },
  ];

  // Seed payout shortfall audit linked to the case
  const sampleRows = buildSampleSwiggyPayoutRows();
  const sampleAssumptions = getAssumptionsForPlatform('Swiggy');
  const sampleAuditResult = calculatePayoutShortfall(sampleRows, sampleAssumptions);
  const auditId = 'audit-demo-swiggy';
  const auditRecord: PayoutAuditRecord = {
    id: auditId,
    ownerId: JUDGE_DEMO_USER_ID,
    title: 'Swiggy Weekly Payout Audit (Dec 19–23)',
    platform: 'Swiggy',
    periodLabel: '19 Dec – 23 Dec 2026',
    linkedCaseId: caseId,
    sourceFileName: 'swiggy-dec19-23-sample.csv',
    rows: sampleRows,
    assumptions: sampleAssumptions,
    audit: sampleAuditResult,
    createdAt: now,
    updatedAt: now,
  };
  db.payoutAudits.set(auditId, auditRecord);

  // Also add an encrypted Policy Radar alert matching Swiggy so cross-flagging lights up immediately
  const sampleAlert: PolicyAlert = {
    id: 'alert-demo-swiggy',
    platformId: 'swiggy',
    platformName: 'Swiggy',
    title: 'Sample Alert: Penalty Deduction & 7-Day Appeal Clause Check',
    summary:
      'Review automatic cancellation deductions and confirm you submit written evidence within the 7-day grievance window listed in your partner notice.',
    severity: 'high',
    affectedWorkerTypes: ['Delivery partners', 'All earners on variable payouts'],
    sourceUrl: 'https://www.swiggy.com/terms-and-conditions',
    publishedDate: recentIncidentDate,
    verificationStatus: 'confirmed',
    createdAt: now,
    read: false,
  };
  db.policyAlerts.set(JUDGE_DEMO_USER_ID, [sampleAlert]);

  const assignedAgent = assignSpecialistAgent('payment_withheld', now);
  const agentAnalysis = buildDeterministicCaseAnalysis({
    caseCode,
    title: 'Swiggy ID hold & ₹ deduction shortfall (Demo)',
    category: 'payment_withheld',
    summary:
      'My Swiggy delivery ID was placed on temporary compliance hold after order #SWG-994188, and ₹95 in deductions plus underpaid distance fares and a missing 10-trip incentive bonus appeared on my Dec 19–23 settlement.',
    incidentDate: recentIncidentDate,
    incidentTime: '08:45 PM',
    location: 'Kothrud, Pune',
    platform: 'Swiggy',
    orderOrTripId: 'SWG-994188',
    impact: `Temporary ID hold and ${sampleAuditResult.summary.totalRecoverableShortfall.toFixed(2)} INR estimated payout shortfall`,
    urgentDanger: false,
    agent: assignedAgent,
    evidence: evidence.map((ev) => ({
      id: ev.id,
      fileName: ev.fileName,
      mimeType: ev.mimeType,
      sizeBytes: ev.sizeBytes,
      evidenceCategory: ev.evidenceCategory,
      notes: ev.notes,
      textSnippet: ev.extractedText?.slice(0, 600),
    })),
    analysisVersion: 1,
  });

  // Seal a ready-to-verify tamper-evident dossier in the ledger!
  const dossierId = 'DOS-DEMO-2026';
  const manifestItems: DossierEvidenceManifestItem[] = evidence.map((ev) => ({
    evidenceId: ev.id,
    fileName: ev.fileName,
    mimeType: ev.mimeType,
    sizeBytes: ev.sizeBytes,
    sha256: ev.sha256,
    uploadedAt: ev.uploadedAt,
    evidenceCategory: ev.evidenceCategory,
  }));
  const canonicalPayload = buildCanonicalManifestPayload({
    dossierId,
    caseCode,
    issuedAt: now,
    evidenceManifest: manifestItems,
    payoutShortfall: sampleAuditResult.summary.totalRecoverableShortfall,
  });
  const manifestHash = crypto.createHash('sha256').update(canonicalPayload).digest('hex');
  const signedManifest = signMessageEd25519(manifestHash);

  // Append signed hash-chained entry for the sample payout audit + demo dossier
  const auditHash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ auditId, shortfall: sampleAuditResult.summary.totalRecoverableShortfall, tripCount: sampleAuditResult.summary.tripCount }))
    .digest('hex');
  const auditLogEntry = createChainedLogEntry(db.transparencyLog, {
    entryType: 'payout_audit_sealed',
    refId: auditId,
    payloadHash: auditHash,
    summary: `Swiggy 10-trip sample audit sealed (₹${sampleAuditResult.summary.totalRecoverableShortfall.toFixed(2)} shortfall).`,
    issuedAt: now,
  });
  db.transparencyLog.push(auditLogEntry);

  const dossierLogEntry = createChainedLogEntry(db.transparencyLog, {
    entryType: 'dossier_issued',
    refId: dossierId,
    payloadHash: manifestHash,
    summary: `Grievance dossier ${dossierId} issued for case ${caseCode} (Ed25519 signed).`,
    issuedAt: now,
  });
  db.transparencyLog.push(dossierLogEntry);

  db.dossierLedger.set(dossierId, {
    dossierId,
    caseCode,
    platform: 'Swiggy',
    issuedAt: now,
    manifestHash,
    evidenceCount: manifestItems.length,
    evidenceManifest: manifestItems,
    auditSummary: {
      tripCount: sampleAuditResult.summary.tripCount,
      totalRecoverableShortfall: sampleAuditResult.summary.totalRecoverableShortfall,
    },
    signatureBase64: signedManifest.signatureBase64,
    keyId: signedManifest.keyId,
    publicKeyPem: signedManifest.publicKeyPem,
    logIndex: dossierLogEntry.index,
    entryHash: dossierLogEntry.entryHash,
  });

  const record: CaseRecord = {
    id: caseId,
    ownerId: JUDGE_DEMO_USER_ID,
    caseCode,
    category: 'payment_withheld',
    status: 'filed',
    title: 'Swiggy ID hold & payout shortfall (Judge Demo)',
    summary:
      'My Swiggy delivery ID was placed on temporary compliance hold after order #SWG-994188, and ₹95 in deductions plus underpaid distance fares and a missing 10-trip incentive bonus appeared on my Dec 19–23 settlement.',
    incidentDate: recentIncidentDate,
    incidentTime: '08:45 PM',
    location: 'Kothrud, Pune',
    platform: 'Swiggy',
    orderOrTripId: 'SWG-994188',
    impact: `Temporary ID hold and ₹${sampleAuditResult.summary.totalRecoverableShortfall.toFixed(2)} payout shortfall`,
    intakeTranscript: [
      {
        id: 'demo-intake-1',
        role: 'user',
        text: 'Swiggy put my ID on temporary review after order #SWG-994188 and deducted ₹65 + ₹30 without reviewing my delivery proof. My weekly 10-trip incentive bonus is also missing.',
        at: now,
      },
    ],
    assignedAgent,
    agentAnalysis,
    agentChat: [
      {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: `Welcome to the Judge Demo Sandbox! I am your **${assignedAgent.name}**, assigned to **${caseCode}**. Notice your Payout Audit linked ₹${sampleAuditResult.summary.totalRecoverableShortfall.toFixed(2)} in recoverable shortfall, Policy Radar flagged Swiggy's active alert, and tamper-evident dossier **${dossierId}** is ready to export and verify on **/verify**.`,
        at: now,
      },
    ],
    analysisOutdated: false,
    urgentDanger: false,
    isDemo: true,
    latestDossierId: dossierId,
    linkedPayoutAuditId: auditId,
    activityLog: [
      { id: crypto.randomUUID(), title: `Tamper-evident dossier ${dossierId} sealed`, detail: `Manifest SHA-256 ${manifestHash.slice(0, 14)}…`, at: now },
      { id: crypto.randomUUID(), title: 'Payout Audit linked', detail: `Calculated ₹${sampleAuditResult.summary.totalRecoverableShortfall.toFixed(2)} shortfall across 10 trips.`, at: now },
      { id: crypto.randomUUID(), title: 'Encrypted evidence stored', detail: 'swiggy-hold-notice.txt ready to scan in Document Scanner.', at: now },
      { id: crypto.randomUUID(), title: 'Case filed', detail: 'Sample Swiggy dispute seeded for instant judging.', at: now },
    ],
    evidence,
    createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: now,
  };

  db.cases.set(caseId, record);
  flushStoreToDisk();
  return user;
}
