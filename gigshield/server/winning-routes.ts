import crypto from 'node:crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import {
  buildProofBundleJson,
  verifyTransparencyChain,
} from '../src/lib/trust-logic';
import {
  computeCollectiveInsights,
  extractShortfallFromImpact,
  normalizeCityBucket,
  normalizePlatformBucket,
  toWeekBucket,
  type CollectiveSignal,
} from '../src/lib/collective-radar-logic';
import {
  buildDemoPolicyShiftSnapshot,
  type SchedulerCycleRecord,
} from '../src/lib/policy-diff-logic';
import { PLATFORM_CATALOG } from '../src/lib/policy-radar-data';
import { SchedulerUpdateSchema } from '../src/lib/validators';
import {
  db,
  schedulePersist,
  type SessionRecord,
} from './store';
import { createChainedLogEntry, getEd25519KeyPair } from './crypto-trust';
import { checkPlatformPolicyLive, transcribeAndExtractVoiceIntake } from './adapters';

interface AuthedRequest extends Request {
  session?: SessionRecord;
}

type RequireAuthMw = (req: AuthedRequest, res: Response, next: NextFunction) => void;
type SendErrFn = (res: Response, status: number, code: string, message: string, nextStep: string) => void;

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
]);

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let schedulerRunning = false;

/**
 * Projects live cases into strictly anonymized collective signals (ZERO PII).
 */
export function buildLiveCollectiveSignalsFromStore(): CollectiveSignal[] {
  const out: CollectiveSignal[] = [];
  for (const c of db.cases.values()) {
    const linkedAudit = c.linkedPayoutAuditId ? db.payoutAudits.get(c.linkedPayoutAuditId) : undefined;
    const shortfall = linkedAudit
      ? Math.round(linkedAudit.audit.summary.totalRecoverableShortfall)
      : extractShortfallFromImpact(c.impact);
    out.push({
      id: `live-${c.id.slice(0, 12)}`,
      platform: normalizePlatformBucket(c.platform),
      cityBucket: normalizeCityBucket(c.location),
      category: c.category,
      weekBucket: toWeekBucket(c.incidentDate || c.createdAt),
      shortfallInr: shortfall,
      sourceType: 'live',
    });
  }
  return out;
}

async function runSingleSchedulerCycle(trigger: 'scheduled' | 'manual'): Promise<SchedulerCycleRecord> {
  const idx = db.policyScheduler.cursorIndex % PLATFORM_CATALOG.length;
  const platform = PLATFORM_CATALOG[idx];
  db.policyScheduler.cursorIndex = (idx + 1) % PLATFORM_CATALOG.length;

  const existing = db.policySnapshots.get(platform.id) || [];
  const prevSnapshot = existing[0];
  const now = new Date().toISOString();

  try {
    const res = await checkPlatformPolicyLive(platform, prevSnapshot);
    const updatedList = [res.snapshot, ...existing].slice(0, 12);
    db.policySnapshots.set(platform.id, updatedList);

    const diffCounts = {
      added: res.snapshot.diff?.added.length || 0,
      removed: res.snapshot.diff?.removed.length || 0,
      modified: res.snapshot.diff?.modified.length || 0,
    };
    const changed = diffCounts.added + diffCounts.removed + diffCounts.modified > 0;
    let logIndex: number | undefined;

    if (changed) {
      const payloadHash = crypto
        .createHash('sha256')
        .update(JSON.stringify({ platformId: platform.id, snapshotId: res.snapshot.id, diffCounts, publishedDate: res.snapshot.publishedDate }))
        .digest('hex');
      const entry = createChainedLogEntry(db.transparencyLog, {
        entryType: 'policy_diff_recorded',
        refId: res.snapshot.id,
        payloadHash,
        summary: `${platform.name} policy diff logged (+${diffCounts.added} / -${diffCounts.removed} / ~${diffCounts.modified} clauses).`,
        issuedAt: now,
      });
      db.transparencyLog.push(entry);
      logIndex = entry.index;
    }

    const cycle: SchedulerCycleRecord = {
      id: `cyc-${crypto.randomUUID().slice(0, 8)}`,
      platformId: platform.id,
      platformName: platform.name,
      trigger,
      status: changed ? 'changed' : 'unchanged',
      summary: changed
        ? `Detected ${diffCounts.added + diffCounts.removed + diffCounts.modified} clause changes on ${platform.name}.`
        : `${platform.name} checked against official source; no new material clause diff detected.`,
      diffCounts,
      snapshotId: res.snapshot.id,
      logIndex,
      at: now,
    };

    db.policyScheduler.lastRunAt = now;
    db.policyScheduler.nextRunAt = new Date(Date.now() + db.policyScheduler.intervalMinutes * 60_000).toISOString();
    db.policyScheduler.cycles = [cycle, ...db.policyScheduler.cycles].slice(0, 30);
    schedulePersist();
    return cycle;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Policy fetch failed.';
    const cycle: SchedulerCycleRecord = {
      id: `cyc-${crypto.randomUUID().slice(0, 8)}`,
      platformId: platform.id,
      platformName: platform.name,
      trigger,
      status: 'error',
      summary: `Could not reach ${platform.name}: ${msg}`,
      diffCounts: { added: 0, removed: 0, modified: 0 },
      at: now,
    };
    db.policyScheduler.lastRunAt = now;
    db.policyScheduler.nextRunAt = new Date(Date.now() + db.policyScheduler.intervalMinutes * 60_000).toISOString();
    db.policyScheduler.cycles = [cycle, ...db.policyScheduler.cycles].slice(0, 30);
    schedulePersist();
    return cycle;
  }
}

export function startPolicySchedulerLoop(): void {
  if (schedulerTimer) clearInterval(schedulerTimer);
  if (!db.policyScheduler.enabled) {
    db.policyScheduler.nextRunAt = null;
    return;
  }
  const ms = Math.max(5, db.policyScheduler.intervalMinutes) * 60_000;
  if (!db.policyScheduler.nextRunAt) {
    db.policyScheduler.nextRunAt = new Date(Date.now() + ms).toISOString();
  }
  schedulerTimer = setInterval(async () => {
    if (schedulerRunning || !db.policyScheduler.enabled) return;
    schedulerRunning = true;
    try {
      await runSingleSchedulerCycle('scheduled');
    } finally {
      schedulerRunning = false;
    }
  }, ms);
  schedulerTimer.unref?.();
}

export function registerWinningUpgradeRoutes(
  app: Express,
  requireAuth: RequireAuthMw,
  sendError: SendErrFn,
  aiLimiter: (req: Request, res: Response, next: NextFunction) => void
) {
  // =========================================================================
  // 1. Public Cryptographic Trust & Append-Only Transparency Log (NO LOGIN)
  // =========================================================================
  app.get('/api/v1/trust/public-key', (_req, res) => {
    const keyInfo = getEd25519KeyPair();
    const latest = db.transparencyLog[db.transparencyLog.length - 1];
    res.json({
      algorithm: 'Ed25519',
      keyId: keyInfo.keyId,
      publicKeyPem: keyInfo.publicKeyPem,
      logLength: db.transparencyLog.length,
      latestEntryHash: latest?.entryHash || '0'.repeat(64),
    });
  });

  app.get('/api/v1/trust/log', async (_req, res) => {
    const keyInfo = getEd25519KeyPair();
    const audit = await verifyTransparencyChain(db.transparencyLog, keyInfo.publicKeyPem);
    res.json({
      keyId: keyInfo.keyId,
      publicKeyPem: keyInfo.publicKeyPem,
      audit,
      entries: [...db.transparencyLog].reverse().slice(0, 60),
    });
  });

  app.get('/api/v1/verify/:dossierId/bundle', (req, res) => {
    const id = req.params.dossierId.trim().toUpperCase();
    const record = db.dossierLedger.get(id);
    if (!record) {
      return sendError(res, 404, 'NOT_FOUND', `Dossier "${id}" not found.`, 'Check the dossier ID and try again.');
    }
    const keyInfo = getEd25519KeyPair();
    const logEntry =
      typeof record.logIndex === 'number' ? db.transparencyLog[record.logIndex] : undefined;
    const bundle = buildProofBundleJson({
      dossierId: record.dossierId,
      caseCode: record.caseCode,
      manifestHash: record.manifestHash,
      signatureBase64: record.signatureBase64 || '',
      keyId: record.keyId || keyInfo.keyId,
      publicKeyPem: record.publicKeyPem || keyInfo.publicKeyPem,
      logIndex: record.logIndex,
      logEntry,
      evidenceManifest: record.evidenceManifest,
    });
    res.setHeader('Content-Disposition', `attachment; filename="${record.dossierId}-proof-bundle.json"`);
    res.json(bundle);
  });

  // =========================================================================
  // 2. Voice-First HI / MR / EN Incident Intake (Server-side Gemini Transcribe)
  // =========================================================================
  app.post(
    '/api/v1/intake/voice',
    requireAuth,
    aiLimiter,
    express.raw({ type: '*/*', limit: '10mb' }),
    async (req: AuthedRequest, res) => {
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buf.length < 200) {
        return sendError(res, 400, 'AUDIO_TOO_SHORT', 'The recorded clip is too short or empty.', 'Record at least 2 seconds of speech.');
      }
      const rawMime = String(req.headers['x-audio-type'] || req.headers['content-type'] || 'audio/webm')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const mimeType = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/webm';
      const langHeader = String(req.headers['x-preferred-lang'] || 'en').slice(0, 5);

      try {
        const result = await transcribeAndExtractVoiceIntake(buf, mimeType, langHeader);
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Voice transcription failed.';
        return sendError(
          res,
          503,
          'VOICE_TRANSCRIBE_UNAVAILABLE',
          msg,
          'You can type your incident details directly or use browser dictation.'
        );
      }
    }
  );

  // =========================================================================
  // 3. Privacy-Safe Collective Anomaly Radar (k-anonymity >= 3, Zero PII)
  // =========================================================================
  app.get('/api/v1/collective-radar', requireAuth, (req: AuthedRequest, res) => {
    const platform = typeof req.query.platform === 'string' ? req.query.platform : 'all';
    const city = typeof req.query.city === 'string' ? req.query.city : 'all';
    const includeBenchmark = req.query.includeBenchmark !== 'false';

    const liveSignals = buildLiveCollectiveSignalsFromStore();
    const combined = [...db.collectiveSignals, ...liveSignals];
    const insights = computeCollectiveInsights(combined, {
      platform,
      city,
      includeBenchmark,
    });

    res.json(insights);
  });

  // =========================================================================
  // 4. Background Policy Radar Scheduler + Demo Live Diff Proof
  // =========================================================================
  app.get('/api/v1/policy-radar/scheduler', requireAuth, (_req, res) => {
    res.json({
      scheduler: db.policyScheduler,
      running: schedulerRunning,
    });
  });

  app.patch('/api/v1/policy-radar/scheduler', requireAuth, (req, res) => {
    const parsed = SchedulerUpdateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid scheduler settings.', 'Choose an interval between 5 and 1440 minutes.');
    }
    if (typeof parsed.data.enabled === 'boolean') {
      db.policyScheduler.enabled = parsed.data.enabled;
    }
    if (typeof parsed.data.intervalMinutes === 'number') {
      db.policyScheduler.intervalMinutes = parsed.data.intervalMinutes;
    }
    startPolicySchedulerLoop();
    schedulePersist();
    res.json({ scheduler: db.policyScheduler });
  });

  app.post('/api/v1/policy-radar/scheduler/run', requireAuth, aiLimiter, async (_req, res) => {
    if (schedulerRunning) {
      return sendError(res, 409, 'CYCLE_IN_PROGRESS', 'A scheduled check is already running.', 'Wait a few seconds and refresh.');
    }
    schedulerRunning = true;
    try {
      const cycle = await runSingleSchedulerCycle('manual');
      const snapshotsByPlatform: Record<string, unknown> = {};
      for (const [k, v] of db.policySnapshots.entries()) snapshotsByPlatform[k] = v;
      res.json({
        cycle,
        scheduler: db.policyScheduler,
        snapshotsByPlatform,
      });
    } finally {
      schedulerRunning = false;
    }
  });

  app.post('/api/v1/policy-radar/:platformId/demo-diff', requireAuth, aiLimiter, (req, res) => {
    const platform = PLATFORM_CATALOG.find((p) => p.id === req.params.platformId);
    if (!platform) {
      return sendError(res, 404, 'NOT_FOUND', 'Platform not found in Policy Radar catalog.', 'Choose a supported platform.');
    }
    const existing = db.policySnapshots.get(platform.id) || [];
    const prev = existing[0];
    const { snapshot: demoSnapshot } = buildDemoPolicyShiftSnapshot(
      platform.id,
      platform.name,
      platform.officialSources[0]?.url || 'https://www.swiggy.com/terms-and-conditions',
      prev
    );
    const updatedList = [demoSnapshot, ...existing].slice(0, 12);
    db.policySnapshots.set(platform.id, updatedList);

    const diffCounts = {
      added: demoSnapshot.diff?.added.length || 0,
      removed: demoSnapshot.diff?.removed.length || 0,
      modified: demoSnapshot.diff?.modified.length || 0,
    };
    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ platformId: platform.id, snapshotId: demoSnapshot.id, diffCounts, sample: true }))
      .digest('hex');

    const logEntry = createChainedLogEntry(db.transparencyLog, {
      entryType: 'policy_diff_recorded',
      refId: demoSnapshot.id,
      payloadHash,
      summary: `[Sample Comparison] ${platform.name} diff logged (+${diffCounts.added} / -${diffCounts.removed} / ~${diffCounts.modified} clauses).`,
    });
    db.transparencyLog.push(logEntry);

    const cycle: SchedulerCycleRecord = {
      id: `cyc-demo-${crypto.randomUUID().slice(0, 8)}`,
      platformId: platform.id,
      platformName: platform.name,
      trigger: 'demo_diff',
      status: 'changed',
      summary: `[Sample Comparison] Simulated ${diffCounts.added} added, ${diffCounts.removed} removed, ${diffCounts.modified} modified clauses on ${platform.name}.`,
      diffCounts,
      snapshotId: demoSnapshot.id,
      logIndex: logEntry.index,
      at: demoSnapshot.fetchedAt,
    };
    db.policyScheduler.cycles = [cycle, ...db.policyScheduler.cycles].slice(0, 30);
    db.policyScheduler.lastRunAt = demoSnapshot.fetchedAt;
    schedulePersist();

    res.status(201).json({
      snapshot: demoSnapshot,
      snapshots: updatedList,
      cycle,
      scheduler: db.policyScheduler,
      logEntry,
    });
  });
}
