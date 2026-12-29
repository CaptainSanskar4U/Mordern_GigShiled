import crypto from 'node:crypto';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import {
  ActionPlanToggleSchema,
  AgentChatRequestSchema,
  CreateCaseSchema,
  DocumentAskSchema,
  EvidenceCategorySchema,
  PasswordLoginSchema,
  RegisterSchema,
  ReportAnswersSchema,
  SaveReportToCaseSchema,
  UpdateCaseStatusSchema,
  UpdateReportDraftSchema,
} from './src/lib/validators';
import { detectUrgentDanger } from './src/lib/case-logic';
import { canTransitionCaseStatus, CASE_STATUS_LABELS } from './src/lib/case-lifecycle';
import {
  assignSpecialistAgent,
  buildDeterministicCaseAnalysis,
} from './src/lib/ai-agent-logic';
import {
  detectEvidenceCategory,
  isInlinePreviewSafe,
  MAX_EVIDENCE_FILE_BYTES,
  MAX_EVIDENCE_FILES_PER_SUBMISSION,
  sanitizeFileName,
} from './src/lib/evidence-logic';
import { canAccessCaseResource } from './src/lib/auth-logic';
import { PLATFORM_CATALOG } from './src/lib/policy-radar-data';
import { getMissingReportFields, LETTER_TYPE_LABELS } from './src/lib/report-generator-logic';
import {
  answerDocumentQuestionRag,
  checkPlatformPolicyLive,
  decryptAndReadBlob,
  deleteStoredBlob,
  encryptAndStoreBlob,
  extractDocumentToChunks,
  findRelevantYoutubeVideos,
  generateTailoredReport,
  isGeminiConfigured,
  runCaseAgentChatTurn,
  runDeepCaseAnalysis,
} from './server/adapters';
import {
  clearSessionCookie,
  createRateLimiter,
  csrfGuard,
  hashPassword,
  hashToken,
  parseCookies,
  securityHeaders,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPassword,
} from './server/security';
import {
  db,
  flushStoreToDisk,
  JUDGE_DEMO_USER_ID,
  loadStoreFromDisk,
  schedulePersist,
  seedJudgeSandbox,
  type CaseRecord,
  type ScannedDocumentRecord,
  type SessionRecord,
} from './server/store';
import { registerFlagshipAndVaultRoutes } from './server/feature-routes';
import { registerWinningUpgradeRoutes, startPolicySchedulerLoop } from './server/winning-routes';

dotenv.config();

interface AuthedRequest extends Request {
  session?: SessionRecord;
}

function sendError(res: Response, status: number, code: string, message: string, nextStep: string) {
  res.status(status).json({ error: { code, message, nextStep } });
}

function sanitizeUser(u: NonNullable<ReturnType<typeof db.users.get>>) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    language: u.language,
    isJudgeSandbox: Boolean(u.isJudgeSandbox),
    createdAt: u.createdAt,
  };
}

function getRawTokenFromReq(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function getSessionFromReq(req: Request): SessionRecord | null {
  const rawToken = getRawTokenFromReq(req);
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const sess = db.sessions.get(tokenHash);
  if (!sess) return null;
  if (new Date(sess.expiresAt).getTime() < Date.now()) {
    db.sessions.delete(tokenHash);
    schedulePersist();
    return null;
  }
  return sess;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const sess = getSessionFromReq(req);
  if (!sess) {
    return sendError(
      res,
      401,
      'UNAUTHORIZED',
      'Sign in to access your cases.',
      'Sign in with your email and password or launch the Judge Demo Sandbox.'
    );
  }
  req.session = sess;
  next();
}

function issueSession(req: Request, res: Response, userId: string): string {
  const token = crypto.randomBytes(24).toString('base64url');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();
  db.sessions.set(tokenHash, { tokenHash, userId, expiresAt });
  setSessionCookie(req, res, token);
  schedulePersist();
  return token;
}

export async function createApp(options?: { serverless?: boolean }) {
  const isServerless = Boolean(options?.serverless || process.env.VERCEL);
  // Load durable local persistence before handling any request
  loadStoreFromDisk();
  const demoDossier = db.dossierLedger.get('DOS-DEMO-2026');
  if (!demoDossier || !demoDossier.signatureBase64 || db.transparencyLog.length === 0) {
    seedJudgeSandbox(true);
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(csrfGuard);
  app.use(express.json({ limit: '2mb' }));

  const authLimiter = createRateLimiter({ name: 'auth', windowMs: 60_000, max: 25 });
  const aiLimiter = createRateLimiter({ name: 'ai', windowMs: 60_000, max: 30 });

  // Prevent caching of HTML shell and service worker so updates & offline SOS stay accurate
  app.use((req, res, next) => {
    if (req.path === '/sw.js' || req.path === '/' || req.path.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      ok: true,
      ai: isGeminiConfigured() ? 'gemini' : 'local-demo',
      storage: 'local-atomic-file',
      dossiersCount: db.dossierLedger.size,
    });
  });

  // =========================================================================
  // Auth: Real email + password (scrypt) + one-click Judge Demo Sandbox (NO OTP)
  // =========================================================================
  app.post('/api/v1/auth/register', authLimiter, (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Check your email and password (min 8 chars).');
    }
    const email = parsed.data.email.trim().toLowerCase();
    const existing = Array.from(db.users.values()).find((u) => u.email === email);
    if (existing) {
      return sendError(res, 409, 'EMAIL_EXISTS', 'An account already exists for that email.', 'Sign in with your password instead.');
    }

    const defaultName =
      email
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .slice(0, 40) || 'Worker';
    const user = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email,
      passwordHash: hashPassword(parsed.data.password),
      displayName: parsed.data.displayName?.trim() || defaultName,
      language: parsed.data.language || 'en',
      isJudgeSandbox: false,
      createdAt: new Date().toISOString(),
    };
    db.users.set(user.id, user);
    const token = issueSession(req, res, user.id);
    res.status(201).json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/v1/auth/login', authLimiter, (req, res) => {
    const parsed = PasswordLoginSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Enter your email and password.');
    }
    const email = parsed.data.email.trim().toLowerCase();
    const user = Array.from(db.users.values()).find((u) => u.email === email);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Incorrect email or password.', 'Check your details or create a new account.');
    }
    const token = issueSession(req, res, user.id);
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/v1/auth/judge-demo', authLimiter, (req, res) => {
    const demoUser = seedJudgeSandbox(false);
    const token = issueSession(req, res, demoUser.id);
    res.json({ token, user: sanitizeUser(demoUser), redirectTo: '/cases/case-judge-swiggy' });
  });

  app.post('/api/v1/auth/judge-demo/reset', requireAuth, (req: AuthedRequest, res) => {
    if (req.session!.userId !== JUDGE_DEMO_USER_ID) {
      return sendError(res, 403, 'FORBIDDEN', 'Only the Judge Demo Sandbox can be reset.', 'Sign in via Judge Demo first.');
    }
    const demoUser = seedJudgeSandbox(true);
    res.json({ reset: true, user: sanitizeUser(demoUser), caseId: 'case-judge-swiggy' });
  });

  app.post('/api/v1/auth/logout', (req, res) => {
    const rawToken = getRawTokenFromReq(req);
    if (rawToken) {
      db.sessions.delete(hashToken(rawToken));
      schedulePersist();
    }
    clearSessionCookie(req, res);
    res.json({ loggedOut: true });
  });

  const asyncHandler =
    (fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };

  app.get('/api/v1/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = db.users.get(req.session!.userId);
    if (!user) {
      return sendError(res, 404, 'NOT_FOUND', 'Account not found.', 'Sign in again.');
    }
    res.json({ user: sanitizeUser(user) });
  });

  // =========================================================================
  // Cases, Status Pipeline, Encrypted Evidence, Multimodal Specialist AI
  // =========================================================================
  app.get('/api/v1/cases', requireAuth, (req: AuthedRequest, res) => {
    const cases = Array.from(db.cases.values())
      .filter((c) => c.ownerId === req.session!.userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ cases });
  });

  app.post('/api/v1/cases', requireAuth, (req: AuthedRequest, res) => {
    const parsed = CreateCaseSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Check your incident details.');
    }
    const ownerId = req.session!.userId;
    const now = new Date().toISOString();
    const id = `case-${crypto.randomUUID().slice(0, 8)}`;
    const caseCode = `GS-${new Date().getFullYear()}-${String(crypto.randomInt(1000, 9999))}`;
    const urgent = parsed.data.category === 'assault_threat' || detectUrgentDanger(parsed.data.summary);

    const assignedAgent = assignSpecialistAgent(parsed.data.category, now);
    const agentAnalysis = buildDeterministicCaseAnalysis({
      caseCode,
      title: parsed.data.title,
      category: parsed.data.category,
      summary: parsed.data.summary,
      incidentDate: parsed.data.incidentDate,
      incidentTime: parsed.data.incidentTime,
      location: parsed.data.location,
      platform: parsed.data.platform,
      orderOrTripId: parsed.data.orderOrTripId,
      impact: parsed.data.impact,
      urgentDanger: urgent,
      evidence: [],
      agent: assignedAgent,
      analysisVersion: 1,
    });

    const record: CaseRecord = {
      id,
      ownerId,
      caseCode,
      category: parsed.data.category,
      status: 'draft',
      title: parsed.data.title,
      summary: parsed.data.summary,
      incidentDate: parsed.data.incidentDate,
      incidentTime: parsed.data.incidentTime,
      location: parsed.data.location,
      platform: parsed.data.platform,
      orderOrTripId: parsed.data.orderOrTripId,
      impact: parsed.data.impact,
      intakeTranscript: (parsed.data.intakeTranscript || []).map((m, idx) => ({
        id: `intake-${idx + 1}`,
        role: m.role,
        text: m.text,
        at: m.at || now,
      })),
      assignedAgent,
      agentAnalysis,
      agentChat: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: `I am your **${assignedAgent.name}**, assigned specifically to ${caseCode}. ${assignedAgent.mission} Follow your Action Plan below step by step, or ask me any question about your case here.`,
          at: now,
        },
      ],
      analysisOutdated: false,
      urgentDanger: urgent,
      isDemo: ownerId === JUDGE_DEMO_USER_ID,
      activityLog: [
        { id: crypto.randomUUID(), title: 'Case created', detail: 'Submitted via guided incident form.', at: now },
        { id: crypto.randomUUID(), title: `${assignedAgent.name} assigned`, detail: 'Prepared initial guidance.', at: now },
      ],
      evidence: [],
      createdAt: now,
      updatedAt: now,
    };

    db.cases.set(id, record);
    schedulePersist();
    res.status(201).json({ case: record });
  });

  app.get('/api/v1/cases/:id', requireAuth, (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot view another account’s case.', 'Open one of your own cases.');
    }
    res.json({ case: record });
  });

  app.patch('/api/v1/cases/:id/status', requireAuth, (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot update another account’s case.', 'Open one of your own cases.');
    }
    const parsed = UpdateCaseStatusSchema.safeParse(req.body || {});
    if (!parsed.success || !canTransitionCaseStatus(record.status, parsed.data.status)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Choose a valid case status.', 'Select Draft, Filed, Escalated, or Resolved.');
    }
    const prev = record.status;
    record.status = parsed.data.status;
    const now = new Date().toISOString();
    record.activityLog.unshift({
      id: crypto.randomUUID(),
      title: `Status changed to ${CASE_STATUS_LABELS[parsed.data.status]}`,
      detail: `Moved from ${CASE_STATUS_LABELS[prev]} to ${CASE_STATUS_LABELS[parsed.data.status]}.`,
      at: now,
    });
    record.updatedAt = now;
    schedulePersist();
    res.json({ case: record });
  });

  app.post(
    '/api/v1/cases/:id/evidence/blob',
    requireAuth,
    (req: AuthedRequest, res, next) => {
      const record = db.cases.get(req.params.id);
      if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
      if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
        return sendError(res, 403, 'FORBIDDEN', 'You cannot upload to another account’s case.', 'Open one of your own cases.');
      }
      if (record.evidence.length >= MAX_EVIDENCE_FILES_PER_SUBMISSION) {
        return sendError(
          res,
          400,
          'LIMIT_REACHED',
          `Each case supports up to ${MAX_EVIDENCE_FILES_PER_SUBMISSION} files.`,
          'Remove an unused file before uploading another.'
        );
      }
      next();
    },
    express.raw({ type: '*/*', limit: MAX_EVIDENCE_FILE_BYTES }),
    (req: AuthedRequest, res) => {
      const record = db.cases.get(req.params.id)!;
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        return sendError(res, 400, 'EMPTY_FILE', 'No file content was received.', 'Choose a non-empty file.');
      }
      if (body.length > MAX_EVIDENCE_FILE_BYTES) {
        return sendError(res, 413, 'FILE_TOO_LARGE', 'File exceeds the 25 MB limit.', 'Upload a smaller file.');
      }

      const safeDecode = (val: string | string[] | undefined) => {
        if (!val || Array.isArray(val)) return '';
        try {
          return decodeURIComponent(val).trim();
        } catch {
          return val.trim();
        }
      };

      const safeName = sanitizeFileName(safeDecode(req.headers['x-file-name']) || 'evidence-file');
      const mimeType = (safeDecode(req.headers['x-file-type']) || 'application/octet-stream').slice(0, 120);
      const parsedCat = EvidenceCategorySchema.safeParse(safeDecode(req.headers['x-evidence-category']));
      const evidenceCategory = parsedCat.success ? parsedCat.data : detectEvidenceCategory(safeName, mimeType);
      const notes = safeDecode(req.headers['x-evidence-notes']).slice(0, 400) || undefined;
      const expectedSha = safeDecode(req.headers['x-file-sha256']).toLowerCase();

      const storageKey = `${record.id}_${crypto.randomUUID()}.bin`;
      const stored = encryptAndStoreBlob(storageKey, body);
      if (expectedSha && /^[a-f0-9]{64}$/.test(expectedSha) && expectedSha !== stored.sha256) {
        deleteStoredBlob(storageKey);
        return sendError(res, 400, 'CHECKSUM_MISMATCH', 'The uploaded file checksum did not match.', 'Retry uploading.');
      }

      const now = new Date().toISOString();
      const ev = {
        id: `ev-${crypto.randomUUID().slice(0, 8)}`,
        caseId: record.id,
        ownerId: record.ownerId,
        fileName: safeName,
        mimeType,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        evidenceCategory,
        notes,
        storageKey,
        uploadedAt: now,
      };
      record.evidence.unshift(ev);
      record.analysisOutdated = true;
      record.activityLog.unshift({
        id: crypto.randomUUID(),
        title: 'Evidence uploaded',
        detail: `${ev.fileName} (${ev.evidenceCategory}) · SHA-256 ${ev.sha256.slice(0, 12)}…`,
        at: now,
      });
      record.updatedAt = now;
      schedulePersist();
      res.status(201).json({ evidence: ev, case: record });
    }
  );

  app.get('/api/v1/cases/:id/evidence/:evId/file', requireAuth, (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot access another account’s evidence.', 'Open one of your own cases.');
    }
    const ev = record.evidence.find((e) => e.id === req.params.evId);
    if (!ev) return sendError(res, 404, 'NOT_FOUND', 'Evidence file not found.', 'Refresh Evidence Vault.');
    if (!ev.storageKey) {
      return sendError(res, 404, 'NO_STORED_BLOB', 'This item only contains metadata.', 'Upload a file to preview.');
    }
    const data = decryptAndReadBlob(ev.storageKey);
    if (!data) {
      return sendError(res, 404, 'BLOB_UNAVAILABLE', 'Stored file could not be decrypted.', 'Re-upload the file in Evidence Vault.');
    }
    const wantDownload = req.query.download === '1';
    const safeInline = !wantDownload && isInlinePreviewSafe(ev.mimeType);
    const safeHeaderName = sanitizeFileName(ev.fileName).replace(/"/g, '_');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', safeInline ? ev.mimeType : 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${safeInline ? 'inline' : 'attachment'}; filename="${safeHeaderName}"; filename*=UTF-8''${encodeURIComponent(safeHeaderName)}`
    );
    res.send(data);
  });

  app.delete('/api/v1/cases/:id/evidence/:evId', requireAuth, (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot delete another account’s evidence.', 'Open one of your own cases.');
    }
    const idx = record.evidence.findIndex((e) => e.id === req.params.evId);
    if (idx === -1) return sendError(res, 404, 'NOT_FOUND', 'File not found.', 'Refresh Evidence Vault.');
    const [removed] = record.evidence.splice(idx, 1);
    if (removed.storageKey) deleteStoredBlob(removed.storageKey);
    record.analysisOutdated = true;
    record.activityLog.unshift({
      id: crypto.randomUUID(),
      title: 'Evidence removed',
      detail: `${removed.fileName} deleted from vault.`,
      at: new Date().toISOString(),
    });
    record.updatedAt = new Date().toISOString();
    schedulePersist();
    res.json({ deleted: true, case: record });
  });

  app.post('/api/v1/cases/:id/analyze', requireAuth, aiLimiter, asyncHandler(async (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot analyse another account’s case.', 'Open one of your own cases.');
    }
    const now = new Date().toISOString();
    const agent = record.assignedAgent || assignSpecialistAgent(record.category, now);
    record.assignedAgent = agent;
    const { warning, ...analysis } = await runDeepCaseAnalysis(record, agent);
    record.agentAnalysis = analysis;
    record.analysisOutdated = false;
    record.agentChat.push({
      id: crypto.randomUUID(),
      role: 'assistant',
      text: `Analysis v${analysis.analysisVersion} complete (${analysis.provider === 'gemini' ? 'Live Gemini Multimodal AI' : 'Structured Baseline'}). Reviewed ${record.evidence.length} evidence file(s).${warning ? ` Note: ${warning}` : ''}`,
      at: now,
    });
    record.activityLog.unshift({
      id: crypto.randomUUID(),
      title: `AI analysis v${analysis.analysisVersion} completed`,
      detail: `${agent.name} reviewed ${record.evidence.length} file(s).`,
      at: now,
    });
    record.updatedAt = now;
    schedulePersist();
    res.json({ case: record, analysis, warning });
  }));

  app.post('/api/v1/cases/:id/videos', requireAuth, aiLimiter, asyncHandler(async (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot refresh videos for another account’s case.', 'Open one of your own cases.');
    }
    const youtubeVideos = await findRelevantYoutubeVideos(record, record.assignedAgent);
    record.agentAnalysis = { ...record.agentAnalysis, youtubeVideos };
    const now = new Date().toISOString();
    record.activityLog.unshift({
      id: crypto.randomUUID(),
      title: 'Help videos refreshed',
      detail: `Found ${youtubeVideos.length} relevant YouTube resource(s).`,
      at: now,
    });
    record.updatedAt = now;
    schedulePersist();
    res.json({ case: record, youtubeVideos });
  }));

  app.patch('/api/v1/cases/:id/action-plan/:stepId', requireAuth, (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot update another account’s action plan.', 'Open one of your own cases.');
    }
    const parsed = ActionPlanToggleSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Provide done as true or false.', 'Retry toggling the step.');
    }
    const step = record.agentAnalysis.actionPlan.find((s) => s.id === req.params.stepId);
    if (!step) return sendError(res, 404, 'NOT_FOUND', 'Action step not found.', 'Refresh the workspace.');
    const now = new Date().toISOString();
    step.done = parsed.data.done;
    step.completedAt = parsed.data.done ? now : undefined;
    record.activityLog.unshift({
      id: crypto.randomUUID(),
      title: parsed.data.done ? `Completed Step ${step.stepNum}` : `Reopened Step ${step.stepNum}`,
      detail: step.title,
      at: now,
    });
    record.updatedAt = now;
    schedulePersist();
    res.json({ step, case: record });
  });

  app.post('/api/v1/cases/:id/agent-chat', requireAuth, aiLimiter, asyncHandler(async (req: AuthedRequest, res) => {
    const record = db.cases.get(req.params.id);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Return to My Cases.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot chat on another account’s case.', 'Open one of your own cases.');
    }
    const parsed = AgentChatRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Type a short question.');
    }
    const now = new Date().toISOString();
    record.agentChat.push({ id: crypto.randomUUID(), role: 'user', text: parsed.data.message, at: now });
    const out = await runCaseAgentChatTurn(record, parsed.data.message, parsed.data.language);
    record.agentChat.push({
      id: crypto.randomUUID(),
      role: 'assistant',
      text: out.reply,
      suggestReanalyze: out.suggestReanalyze,
      at: new Date().toISOString(),
    });
    record.updatedAt = new Date().toISOString();
    schedulePersist();
    res.json({
      reply: out.reply,
      suggestReanalyze: out.suggestReanalyze,
      provider: out.provider,
      warning: out.warning,
      case: record,
    });
  }));

  // =========================================================================
  // Document Scanner (Hybrid BM25 + gemini-embedding-2 Strict Grounded RAG)
  // =========================================================================
  const MAX_DOC_BYTES = 15 * 1024 * 1024;
  const ALLOWED_DOC_EXT = /\.(pdf|txt|md|csv|log|png|jpg|jpeg|webp)$/i;

  app.get('/api/v1/documents', requireAuth, (req: AuthedRequest, res) => {
    const docs = Array.from(db.documents.values())
      .filter((d) => d.ownerId === req.session!.userId)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .map(({ chunks, ...meta }) => ({
        ...meta,
        chunkCount: chunks.length,
        hasEmbeddings: chunks.some((c) => Boolean(c.embedding?.length)),
      }));
    res.json({ documents: docs });
  });

  app.post(
    '/api/v1/documents/upload',
    requireAuth,
    aiLimiter,
    express.raw({ type: '*/*', limit: MAX_DOC_BYTES }),
    async (req: AuthedRequest, res) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        return sendError(res, 400, 'EMPTY_FILE', 'No document content received.', 'Choose a non-empty file.');
      }
      const safeDecode = (val: string | string[] | undefined) => {
        if (!val || Array.isArray(val)) return '';
        try {
          return decodeURIComponent(val).trim();
        } catch {
          return val.trim();
        }
      };
      const safeName = sanitizeFileName(safeDecode(req.headers['x-file-name']) || 'document.txt');
      const mimeType = (safeDecode(req.headers['x-file-type']) || 'application/octet-stream').slice(0, 120);
      if (!ALLOWED_DOC_EXT.test(safeName)) {
        return sendError(
          res,
          400,
          'UNSUPPORTED_FORMAT',
          'Supported formats: PDF, TXT, MD, CSV, PNG, JPG, and WEBP.',
          'Choose a supported document.'
        );
      }

      const extracted = await extractDocumentToChunks(body, safeName, mimeType);
      const record: ScannedDocumentRecord = {
        id: `doc-${crypto.randomUUID().slice(0, 8)}`,
        ownerId: req.session!.userId,
        fileName: safeName,
        mimeType,
        sizeBytes: body.length,
        pageCount: extracted.pageCount,
        extractionMethod: extracted.extractionMethod,
        chunks: extracted.chunks,
        qaHistory: [],
        uploadedAt: new Date().toISOString(),
      };
      db.documents.set(record.id, record);
      schedulePersist();
      res.status(201).json({
        document: {
          ...record,
          chunkCount: record.chunks.length,
          hasEmbeddings: record.chunks.some((c) => Boolean(c.embedding?.length)),
        },
        warning: extracted.error,
      });
    }
  );

  app.get('/api/v1/documents/:id', requireAuth, (req: AuthedRequest, res) => {
    const doc = db.documents.get(req.params.id);
    if (!doc) return sendError(res, 404, 'NOT_FOUND', 'Document not found.', 'Select another document.');
    if (doc.ownerId !== req.session!.userId) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot access another account’s document.', 'Open your own document.');
    }
    res.json({
      document: {
        ...doc,
        chunkCount: doc.chunks.length,
        hasEmbeddings: doc.chunks.some((c) => Boolean(c.embedding?.length)),
      },
    });
  });

  app.post('/api/v1/documents/:id/ask', requireAuth, aiLimiter, asyncHandler(async (req: AuthedRequest, res) => {
    const doc = db.documents.get(req.params.id);
    if (!doc) return sendError(res, 404, 'NOT_FOUND', 'Document not found.', 'Select another document.');
    if (doc.ownerId !== req.session!.userId) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot query another account’s document.', 'Open your own document.');
    }
    const parsed = DocumentAskSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Type a clear question.');
    }
    const result = await answerDocumentQuestionRag(doc, parsed.data.question, parsed.data.language);
    const entry = {
      id: crypto.randomUUID(),
      question: parsed.data.question,
      answer: result.answer,
      foundInDocument: result.foundInDocument,
      citations: result.citations,
      provider: result.provider,
      retrievalMode: result.retrievalMode,
      at: new Date().toISOString(),
    };
    doc.qaHistory.push(entry);
    schedulePersist();
    res.json({
      entry,
      warning: result.warning,
      document: {
        ...doc,
        chunkCount: doc.chunks.length,
        hasEmbeddings: doc.chunks.some((c) => Boolean(c.embedding?.length)),
      },
    });
  }));

  app.delete('/api/v1/documents/:id', requireAuth, (req: AuthedRequest, res) => {
    const doc = db.documents.get(req.params.id);
    if (!doc) return sendError(res, 404, 'NOT_FOUND', 'Document not found.', 'Refresh your document list.');
    if (doc.ownerId !== req.session!.userId) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot delete another account’s document.', 'Open your own document.');
    }
    db.documents.delete(doc.id);
    schedulePersist();
    res.json({ deleted: true });
  });

  // =========================================================================
  // Policy Radar
  // =========================================================================
  app.get('/api/v1/policy-radar', requireAuth, (req: AuthedRequest, res) => {
    const snapshotsByPlatform: Record<string, ReturnType<typeof db.policySnapshots.get>> = {};
    for (const plat of PLATFORM_CATALOG) {
      snapshotsByPlatform[plat.id] = db.policySnapshots.get(plat.id) || [];
    }
    const alerts = db.policyAlerts.get(req.session!.userId) || [];
    res.json({ platforms: PLATFORM_CATALOG, snapshotsByPlatform, alerts });
  });

  app.post('/api/v1/policy-radar/:platformId/check', requireAuth, aiLimiter, asyncHandler(async (req: AuthedRequest, res) => {
    const plat = PLATFORM_CATALOG.find((p) => p.id === req.params.platformId);
    if (!plat) return sendError(res, 404, 'NOT_FOUND', 'Platform not found.', 'Pick a supported platform.');

    const existing = db.policySnapshots.get(plat.id) || [];
    const { snapshot, isMaterialConfirmedChange } = await checkPlatformPolicyLive(plat, existing[0]);
    const updatedList = [snapshot, ...existing].slice(0, 12);
    db.policySnapshots.set(plat.id, updatedList);

    let createdAlert = null;
    if (isMaterialConfirmedChange && snapshot.diff) {
      const userAlerts = db.policyAlerts.get(req.session!.userId) || [];
      createdAlert = {
        id: `alert-${crypto.randomUUID().slice(0, 8)}`,
        platformId: plat.id,
        platformName: plat.name,
        title: `Confirmed policy update detected — ${plat.name}`,
        summary: snapshot.diff.whyItMatters,
        severity: snapshot.diff.severity,
        affectedWorkerTypes: snapshot.diff.affectedWorkerTypes,
        sourceUrl: snapshot.sourceUrl,
        publishedDate: snapshot.publishedDate,
        verificationStatus: 'confirmed' as const,
        createdAt: snapshot.fetchedAt,
        read: false,
      };
      db.policyAlerts.set(req.session!.userId, [createdAlert, ...userAlerts].slice(0, 30));
    }

    schedulePersist();
    res.json({
      platform: plat,
      snapshot,
      snapshots: updatedList,
      alert: createdAlert,
      alerts: db.policyAlerts.get(req.session!.userId) || [],
    });
  }));

  app.patch('/api/v1/policy-radar/alerts/:alertId/read', requireAuth, (req: AuthedRequest, res) => {
    const alerts = db.policyAlerts.get(req.session!.userId) || [];
    const target = alerts.find((a) => a.id === req.params.alertId);
    if (!target) return sendError(res, 404, 'NOT_FOUND', 'Alert not found.', 'Refresh Policy Radar.');
    target.read = true;
    schedulePersist();
    res.json({ alert: target, alerts });
  });

  // =========================================================================
  // Report Generator
  // =========================================================================
  app.get('/api/v1/reports', requireAuth, (req: AuthedRequest, res) => {
    const drafts = Array.from(db.reportDrafts.values())
      .filter((d) => d.ownerId === req.session!.userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ drafts });
  });

  app.post('/api/v1/reports/generate', requireAuth, aiLimiter, asyncHandler(async (req: AuthedRequest, res) => {
    const parsed = ReportAnswersSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Check your answers.');
    }
    const { language, ...answers } = parsed.data;
    const missing = getMissingReportFields(answers);
    if (missing.length > 0) {
      return sendError(res, 400, 'MISSING_DETAILS', `Please answer: ${missing[0].question}`, 'Complete required questions.');
    }

    const user = db.users.get(req.session!.userId);
    const enrichedAnswers = {
      ...answers,
      senderName: answers.senderName?.trim() || user?.displayName,
      senderEmail: answers.senderEmail?.trim() || user?.email,
    };
    const generated = await generateTailoredReport(enrichedAnswers, language);
    const now = new Date().toISOString();
    const draft = {
      id: `rep-${crypto.randomUUID().slice(0, 8)}`,
      ownerId: req.session!.userId,
      title: generated.title,
      letterType: enrichedAnswers.letterType || 'platform_grievance',
      platform: enrichedAnswers.platform?.trim() || 'Platform',
      recipient: enrichedAnswers.recipient?.trim() || 'Grievance Officer',
      body: generated.body,
      answers: enrichedAnswers,
      createdAt: now,
      updatedAt: now,
      provider: generated.provider,
    };
    db.reportDrafts.set(draft.id, draft);
    schedulePersist();
    res.status(201).json({ draft, warning: generated.warning });
  }));

  app.patch('/api/v1/reports/:id', requireAuth, (req: AuthedRequest, res) => {
    const draft = db.reportDrafts.get(req.params.id);
    if (!draft) return sendError(res, 404, 'NOT_FOUND', 'Draft not found.', 'Refresh Report Generator.');
    if (draft.ownerId !== req.session!.userId) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot edit another account’s draft.', 'Open your own draft.');
    }
    const parsed = UpdateReportDraftSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, 'Check your edits.');
    }
    if (parsed.data.title !== undefined) draft.title = parsed.data.title;
    if (parsed.data.body !== undefined) draft.body = parsed.data.body;
    if (parsed.data.recipient !== undefined) draft.recipient = parsed.data.recipient;
    draft.updatedAt = new Date().toISOString();
    schedulePersist();
    res.json({ draft });
  });

  app.delete('/api/v1/reports/:id', requireAuth, (req: AuthedRequest, res) => {
    const draft = db.reportDrafts.get(req.params.id);
    if (!draft) return sendError(res, 404, 'NOT_FOUND', 'Draft not found.', 'Refresh Report Generator.');
    if (draft.ownerId !== req.session!.userId) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot delete another account’s draft.', 'Open your own draft.');
    }
    db.reportDrafts.delete(draft.id);
    schedulePersist();
    res.json({ deleted: true });
  });

  app.post('/api/v1/reports/:id/save-to-case', requireAuth, (req: AuthedRequest, res) => {
    const draft = db.reportDrafts.get(req.params.id);
    if (!draft) return sendError(res, 404, 'NOT_FOUND', 'Draft not found.', 'Refresh Report Generator.');
    if (draft.ownerId !== req.session!.userId) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot export another account’s draft.', 'Open your own draft.');
    }
    const parsed = SaveReportToCaseSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Choose a valid case.', 'Select one of your cases.');
    }
    const record = db.cases.get(parsed.data.caseId);
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'Case not found.', 'Select an existing case.');
    if (!canAccessCaseResource({ userId: req.session!.userId }, record)) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot save to another account’s case.', 'Select one of your own cases.');
    }

    const fileBuf = Buffer.from(draft.body, 'utf8');
    const safeFileName = sanitizeFileName(`${draft.title}.txt`);
    const storageKey = `${record.id}_${crypto.randomUUID()}.bin`;
    const stored = encryptAndStoreBlob(storageKey, fileBuf);
    const now = new Date().toISOString();
    const ev = {
      id: `ev-${crypto.randomUUID().slice(0, 8)}`,
      caseId: record.id,
      ownerId: record.ownerId,
      fileName: safeFileName,
      mimeType: 'text/plain',
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      evidenceCategory: 'document' as const,
      notes: `Generated via Report Generator (${LETTER_TYPE_LABELS[draft.letterType] || 'Formal letter'})`,
      extractedText: draft.body.slice(0, 4000),
      storageKey,
      uploadedAt: now,
    };
    record.evidence.unshift(ev);
    record.analysisOutdated = true;
    record.activityLog.unshift({
      id: crypto.randomUUID(),
      title: 'Complaint letter saved to vault',
      detail: `${safeFileName} added from Report Generator.`,
      at: now,
    });
    record.updatedAt = now;
    draft.linkedCaseId = record.id;
    draft.updatedAt = now;
    schedulePersist();

    res.status(201).json({ draft, case: record, evidence: ev });
  });

  // Mount Flagship 1 (Dossier + Public /verify), Vault->Scanner, and Flagship 2 (Payout Slip Auditor)
  registerFlagshipAndVaultRoutes(app, requireAuth, sendError, aiLimiter);

  // Mount 9+ Upgrade Routes (Ed25519 Trust Log, Voice Intake HI/MR/EN, Collective Anomaly Radar, Policy Scheduler)
  registerWinningUpgradeRoutes(app, requireAuth, sendError, aiLimiter);
  if (!isServerless) {
    startPolicySchedulerLoop();
  }

  // JSON 404 for unknown /api/* routes before SPA fallback
  app.all('/api/*', (_req, res) => {
    return sendError(res, 404, 'NOT_FOUND', 'API endpoint not found.', 'Check the request URL.');
  });

  // Vite dev middleware or static dist serving (skipped in Vercel serverless)
  if (!isServerless) {
    const isProd = process.env.NODE_ENV === 'production';
    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  // JSON-safe Express error handler so /api/* never returns HTML error pages
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (req.path.startsWith('/api/')) {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 500;
      const isBadJson =
        err instanceof SyntaxError && 'body' in (err as object);
      const safeStatus = isBadJson ? 400 : status >= 400 && status < 600 ? status : 500;
      console.error('[API Error]', req.method, req.path, err instanceof Error ? err.message : err);
      return sendError(
        res,
        safeStatus,
        isBadJson ? 'INVALID_JSON' : 'SERVER_ERROR',
        isBadJson
          ? 'The request payload could not be read.'
          : 'The server ran into a temporary error. Please try again.',
        'Retry your action in a moment.'
      );
    }
    return next(err);
  });

  if (!isServerless) {
    const port = Number(process.env.PORT || 3000);
    app.listen(port, '0.0.0.0', () => {
      console.log(`GigShield server listening on http://localhost:${port}`);
    });

    const handleShutdown = () => {
      flushStoreToDisk();
      process.exit(0);
    };
    process.on('SIGINT', handleShutdown);
    process.on('SIGTERM', handleShutdown);
    process.on('unhandledRejection', (reason) => {
      console.error('[Server] Unhandled promise rejection:', reason instanceof Error ? reason.message : reason);
    });
  }

  return app;
}

if (!process.env.VERCEL && process.argv[1]?.endsWith('server.ts')) {
  createApp().catch((err) => {
    console.error('Failed to start GigShield server:', err);
    process.exit(1);
  });
}
