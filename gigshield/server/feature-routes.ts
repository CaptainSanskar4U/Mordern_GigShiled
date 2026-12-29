import crypto from 'node:crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import {
  buildCanonicalManifestPayload,
  sha256Hex,
  verifyAgainstLedger,
  type DossierEvidenceManifestItem,
  type DossierLedgerRecord,
} from '../src/lib/dossier-logic';
import {
  buildDisputeSummaryFromAudit,
  calculatePayoutShortfall,
  getAssumptionsForPlatform,
  parsePayoutRowsFromText,
} from '../src/lib/payout-auditor-logic';
import { sanitizeFileName } from '../src/lib/evidence-logic';
import { canAccessCaseResource } from '../src/lib/auth-logic';
import {
  ExtractPayoutTextSchema,
  LinkVaultDocumentSchema,
  SavePayoutAuditSchema,
  VerifyDossierQuerySchema,
} from '../src/lib/validators';
import {
  buildSampleSwiggyPayoutRows,
  db,
  decryptAndReadBlob,
  encryptAndStoreBlob,
  schedulePersist,
  type PayoutAuditRecord,
  type ScannedDocumentRecord,
  type SessionRecord,
} from './store';
import { createChainedLogEntry, signMessageEd25519 } from './crypto-trust';
import { extractDocumentToChunks, extractPayoutRowsFromFile } from './adapters';

interface AuthedRequest extends Request {
  session?: SessionRecord;
}

type RequireAuthMw = (req: AuthedRequest, res: Response, next: NextFunction) => void;
type SendErrFn = (res: Response, status: number, code: string, message: string, nextStep: string) => void;

export function registerFlagshipAndVaultRoutes(
  app: Express,
  requireAuth: RequireAuthMw,
  sendError: SendErrFn,
  aiLimiter: (req: Request, res: Response, next: NextFunction) => void
) {
  // =========================================================================
  // Public Tamper-Evident Dossier Verifier (NO LOGIN REQUIRED)
  // Exposes ONLY hashes, dossier ID, case code, issue timestamp, and filenames.
  // =========================================================================
  app.get('/api/v1/verify', (req, res) => {
    const rawId =
      typeof req.query.dossierId === 'string'
        ? req.query.dossierId
        : typeof req.query.dossier === 'string'
          ? req.query.dossier
          : undefined;
    const parsed = VerifyDossierQuerySchema.safeParse({
      dossierId: rawId,
      hash: typeof req.query.hash === 'string' ? req.query.hash : undefined,
    });
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid verification query.', 'Check the dossier ID or SHA-256 hash.');
    }
    const ledger = Array.from(db.dossierLedger.values());
    const result = verifyAgainstLedger(ledger, parsed.data);
    res.json(result);
  });

  app.post('/api/v1/verify', (req, res) => {
    const parsed = VerifyDossierQuerySchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid verification payload.', 'Provide a dossier ID or 64-char SHA-256 hash.');
    }
    const ledger = Array.from(db.dossierLedger.values());
    const result = verifyAgainstLedger(ledger, parsed.data);
    res.json(result);
  });

  // Seal & issue a tamper-evident grievance dossier snapshot for a case
  app.post('/api/v1/cases/:id/dossier', requireAuth, async (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot export another account’s dossier.', 'Open one of your own cases.');
    }

    const now = new Date().toISOString();
    const dossierId = `DOS-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const linkedAudit = record.linkedPayoutAuditId ? db.payoutAudits.get(record.linkedPayoutAuditId) : undefined;
    const payoutShortfall = linkedAudit?.audit.summary.totalRecoverableShortfall;

    const evidenceManifest: DossierEvidenceManifestItem[] = record.evidence.map((ev) => ({
      evidenceId: ev.id,
      fileName: ev.fileName,
      mimeType: ev.mimeType,
      sizeBytes: ev.sizeBytes,
      sha256: ev.sha256.toLowerCase(),
      uploadedAt: ev.uploadedAt,
      evidenceCategory: ev.evidenceCategory,
    }));

    const canonicalPayload = buildCanonicalManifestPayload({
      dossierId,
      caseCode: record.caseCode,
      issuedAt: now,
      evidenceManifest,
      payoutShortfall,
    });
    const manifestHash = await sha256Hex(canonicalPayload);
    const signed = signMessageEd25519(manifestHash);

    const logEntry = createChainedLogEntry(db.transparencyLog, {
      entryType: 'dossier_issued',
      refId: dossierId,
      payloadHash: manifestHash,
      summary: `Grievance dossier ${dossierId} issued for ${record.caseCode} (Ed25519 signed).`,
      issuedAt: now,
    });
    db.transparencyLog.push(logEntry);

    const ledgerEntry: DossierLedgerRecord = {
      dossierId,
      caseCode: record.caseCode,
      platform: record.platform,
      issuedAt: now,
      manifestHash,
      evidenceCount: evidenceManifest.length,
      evidenceManifest,
      auditSummary: linkedAudit
        ? {
            tripCount: linkedAudit.audit.summary.tripCount,
            totalRecoverableShortfall: linkedAudit.audit.summary.totalRecoverableShortfall,
          }
        : undefined,
      signatureBase64: signed.signatureBase64,
      keyId: signed.keyId,
      publicKeyPem: signed.publicKeyPem,
      logIndex: logEntry.index,
      entryHash: logEntry.entryHash,
    };

    db.dossierLedger.set(dossierId, ledgerEntry);
    record.latestDossierId = dossierId;
    record.activityLog.unshift({
      id: crypto.randomUUID(),
      title: `Dossier ${dossierId} Ed25519-signed & chained`,
      detail: `Log #${logEntry.index} · Key ${signed.keyId} · SHA-256 ${manifestHash.slice(0, 12)}…`,
      at: now,
    });
    record.updatedAt = now;
    schedulePersist();

    const userAlerts = (db.policyAlerts.get(record.ownerId) || []).filter((a) =>
      record.platform
        ? a.platformName.toLowerCase().includes(record.platform.toLowerCase()) ||
          record.platform.toLowerCase().includes(a.platformId.toLowerCase())
        : false
    );

    const linkedReports = Array.from(db.reportDrafts.values()).filter(
      (r) => r.ownerId === record.ownerId && r.linkedCaseId === record.id
    );

    res.status(201).json({
      dossier: ledgerEntry,
      case: record,
      payoutAudit: linkedAudit || null,
      matchedPolicyAlerts: userAlerts,
      linkedReport: linkedReports[0] || null,
    });
  });

  app.get('/api/v1/cases/:id/dossier/latest', requireAuth, (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot access another account’s dossier.', 'Open one of your own cases.');
    }
    const latest = record.latestDossierId ? db.dossierLedger.get(record.latestDossierId) || null : null;
    const linkedAudit = record.linkedPayoutAuditId ? db.payoutAudits.get(record.linkedPayoutAuditId) || null : null;
    res.json({ dossier: latest, payoutAudit: linkedAudit });
  });

  // =========================================================================
  // Direct Case Vault -> Document Scanner Link (breaks feature silos!)
  // =========================================================================
  app.post('/api/v1/documents/from-vault', requireAuth, aiLimiter, async (req: AuthedRequest, res) => {
    const parsed = LinkVaultDocumentSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Choose a valid case and evidence file.', 'Retry from your Case Vault.');
    }
    const record = db.cases.get(parsed.data.caseId);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot scan another account’s evidence.', 'Open one of your own cases.');
    }
    const ev = record.evidence.find((e) => e.id === parsed.data.evidenceId);
    if (!ev) return sendError(res, 404, 'NOT_FOUND', 'Evidence file not found.', 'Refresh Evidence Vault.');

    // Return existing linked document if already scanned
    const existingDoc = Array.from(db.documents.values()).find(
      (d) => d.ownerId === req.session!.userId && d.sourceCaseId === record.id && d.sourceEvidenceId === ev.id
    );
    if (existingDoc) {
      return res.json({
        document: { ...existingDoc, chunkCount: existingDoc.chunks.length },
        reused: true,
      });
    }

    let rawBuffer: Buffer | null = null;
    if (ev.storageKey) {
      rawBuffer = decryptAndReadBlob(ev.storageKey);
    }
    if (!rawBuffer && ev.extractedText) {
      rawBuffer = Buffer.from(ev.extractedText, 'utf8');
    }
    if (!rawBuffer) {
      return sendError(
        res,
        400,
        'FILE_NOT_SCANNABLE',
        'No readable file bytes are stored for this evidence item.',
        'Upload the PDF, text, CSV, or image directly in Document Scanner.'
      );
    }

    const extracted = await extractDocumentToChunks(rawBuffer, ev.fileName, ev.mimeType);
    const docRecord: ScannedDocumentRecord = {
      id: `doc-${crypto.randomUUID().slice(0, 8)}`,
      ownerId: req.session!.userId,
      fileName: ev.fileName,
      mimeType: ev.mimeType,
      sizeBytes: rawBuffer.length,
      pageCount: extracted.pageCount,
      extractionMethod: extracted.extractionMethod,
      sourceCaseId: record.id,
      sourceEvidenceId: ev.id,
      chunks: extracted.chunks,
      qaHistory: [],
      uploadedAt: new Date().toISOString(),
    };
    db.documents.set(docRecord.id, docRecord);
    schedulePersist();

    res.status(201).json({
      document: { ...docRecord, chunkCount: docRecord.chunks.length },
      warning: extracted.error,
      reused: false,
    });
  });

  // =========================================================================
  // Flagship 2: Payout Slip Auditor ("Did They Shortchange Me?")
  // =========================================================================
  app.get('/api/v1/payout-audits', requireAuth, (req: AuthedRequest, res) => {
    const audits = Array.from(db.payoutAudits.values())
      .filter((a) => a.ownerId === req.session!.userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ audits });
  });

  app.get('/api/v1/payout-audits/sample', requireAuth, (_req, res) => {
    const rows = buildSampleSwiggyPayoutRows();
    const assumptions = getAssumptionsForPlatform('Swiggy');
    res.json({
      platform: 'Swiggy',
      title: 'Swiggy Weekly Payout Sample (10 Trips)',
      periodLabel: '19 Dec – 23 Dec 2026',
      rows,
      assumptions,
      audit: calculatePayoutShortfall(rows, assumptions),
    });
  });

  app.post('/api/v1/payout-audits/extract-text', requireAuth, (req: AuthedRequest, res) => {
    const parsed = ExtractPayoutTextSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Paste valid CSV or trip rows.');
    }
    const rows = parsePayoutRowsFromText(parsed.data.rawText);
    if (rows.length === 0) {
      return sendError(
        res,
        400,
        'NO_ROWS_FOUND',
        'Could not find any structured trip rows in that text.',
        'Include columns such as Trip ID, Date, Distance km, Base Fare, Surge, Deduction, Net Paid.'
      );
    }
    const assumptions = getAssumptionsForPlatform(parsed.data.platform);
    const audit = calculatePayoutShortfall(rows, assumptions);
    res.json({ rows, assumptions, audit, method: 'csv' });
  });

  app.post(
    '/api/v1/payout-audits/extract-file',
    requireAuth,
    aiLimiter,
    express.raw({ type: '*/*', limit: 15 * 1024 * 1024 }),
    async (req: AuthedRequest, res) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        return sendError(res, 400, 'EMPTY_FILE', 'No payout file received.', 'Choose a CSV, PDF, or screenshot.');
      }
      const decodeHeader = (val: string | string[] | undefined) => {
        if (!val || Array.isArray(val)) return '';
        try {
          return decodeURIComponent(val).trim();
        } catch {
          return val.trim();
        }
      };
      const fileName = sanitizeFileName(decodeHeader(req.headers['x-file-name']) || 'payout.csv');
      const mimeType = decodeHeader(req.headers['x-file-type']) || 'application/octet-stream';
      const platform = decodeHeader(req.headers['x-platform']) || 'Swiggy';

      const extracted = await extractPayoutRowsFromFile(body, fileName, mimeType);
      const assumptions = getAssumptionsForPlatform(platform);
      const audit = calculatePayoutShortfall(extracted.rows, assumptions);
      res.json({
        fileName,
        rows: extracted.rows,
        assumptions,
        audit,
        method: extracted.method,
        warning: extracted.warning,
      });
    }
  );

  app.post('/api/v1/payout-audits', requireAuth, (req: AuthedRequest, res) => {
    const parsed = SavePayoutAuditSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Check your trip rows and rate settings.');
    }

    const now = new Date().toISOString();
    const auditResult = calculatePayoutShortfall(parsed.data.rows, parsed.data.assumptions);
    const id = `audit-${crypto.randomUUID().slice(0, 8)}`;

    const record: PayoutAuditRecord = {
      id,
      ownerId: req.session!.userId,
      title: parsed.data.title,
      platform: parsed.data.platform,
      periodLabel: parsed.data.periodLabel,
      linkedCaseId: parsed.data.caseId || undefined,
      sourceFileName: parsed.data.sourceFileName,
      rows: parsed.data.rows,
      assumptions: parsed.data.assumptions,
      audit: auditResult,
      createdAt: now,
      updatedAt: now,
    };
    db.payoutAudits.set(id, record);

    // If a case was selected, save an immutable hashed audit report straight into the Case Vault!
    let updatedCase = null;
    if (parsed.data.caseId) {
      const targetCase = db.cases.get(parsed.data.caseId);
      if (targetCase && canAccessCaseResource({ userId: req.session!.userId }, targetCase)) {
        const textReport = buildDisputeSummaryFromAudit(record.platform, auditResult);
        const buf = Buffer.from(textReport, 'utf8');
        const safeName = sanitizeFileName(`${record.title}.txt`);
        const storageKey = `${targetCase.id}_${crypto.randomUUID()}.bin`;
        const stored = encryptAndStoreBlob(storageKey, buf);

        const ev = {
          id: `ev-${crypto.randomUUID().slice(0, 8)}`,
          caseId: targetCase.id,
          ownerId: targetCase.ownerId,
          fileName: safeName,
          mimeType: 'text/plain',
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
          evidenceCategory: 'document' as const,
          notes: `Payout shortfall audit: ₹${auditResult.summary.totalRecoverableShortfall.toFixed(2)} across ${auditResult.summary.tripCount} trips.`,
          extractedText: textReport,
          storageKey,
          uploadedAt: now,
        };
        targetCase.evidence.unshift(ev);
        targetCase.linkedPayoutAuditId = id;
        targetCase.analysisOutdated = true;
        targetCase.activityLog.unshift({
          id: crypto.randomUUID(),
          title: 'Payout audit saved to vault',
          detail: `${safeName} · Shortfall ₹${auditResult.summary.totalRecoverableShortfall.toFixed(2)} · SHA-256 ${stored.sha256.slice(0, 12)}…`,
          at: now,
        });
        targetCase.updatedAt = now;
        updatedCase = targetCase;
      }
    }

    const auditDigest = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          auditId: id,
          platform: record.platform,
          tripCount: auditResult.summary.tripCount,
          shortfall: auditResult.summary.totalRecoverableShortfall,
        })
      )
      .digest('hex');
    const logEntry = createChainedLogEntry(db.transparencyLog, {
      entryType: 'payout_audit_sealed',
      refId: id,
      payloadHash: auditDigest,
      summary: `${record.platform} payout audit sealed (${auditResult.summary.tripCount} trips, ₹${auditResult.summary.totalRecoverableShortfall.toFixed(2)} shortfall).`,
      issuedAt: now,
    });
    db.transparencyLog.push(logEntry);

    schedulePersist();
    res.status(201).json({ audit: record, case: updatedCase, logEntry });
  });

  app.delete('/api/v1/payout-audits/:id', requireAuth, (req: AuthedRequest, res) => {
    const rec = db.payoutAudits.get(req.params.id);
    if (!rec) return sendError(res, 404, 'NOT_FOUND', 'Payout audit not found.', 'Refresh Payout Auditor.');
    if (rec.ownerId !== req.session!.userId) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot delete another account’s audit.', 'Open one of your own audits.');
    }
    db.payoutAudits.delete(rec.id);
    schedulePersist();
    res.json({ deleted: true });
  });
}
