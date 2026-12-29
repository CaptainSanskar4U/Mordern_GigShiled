import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  GENESIS_PREV_HASH,
  buildCanonicalLogPayload,
  buildProofBundleJson,
  verifyEd25519SignatureWebCrypto,
  verifyTransparencyChain,
  type TransparencyLogEntry,
} from './trust-logic';
import { sha256Hex } from './dossier-logic';
import {
  K_ANONYMITY_MIN,
  buildBenchmarkCollectiveSignals,
  computeCollectiveInsights,
  extractShortfallFromImpact,
  matchCaseToClusters,
  normalizeCityBucket,
  normalizePlatformBucket,
  type CollectiveSignal,
} from './collective-radar-logic';
import {
  buildDemoPolicyShiftSnapshot,
  buildSideBySideClauseDiff,
} from './policy-diff-logic';
import type { PolicySnapshot } from './policy-radar-data';

async function makeSignedChain() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const sign = (msg: string) => crypto.sign(null, Buffer.from(msg, 'utf8'), privateKey).toString('base64');

  const e0Base = {
    index: 0,
    entryType: 'payout_audit_sealed' as const,
    refId: 'AUD-1',
    summary: 'Audit sealed',
    payloadHash: await sha256Hex('audit-1'),
    prevEntryHash: GENESIS_PREV_HASH,
    issuedAt: '2026-12-20T10:00:00.000Z',
    keyId: 'ed25519-test',
  };
  const e0Hash = await sha256Hex(buildCanonicalLogPayload(e0Base));
  const e0: TransparencyLogEntry = {
    ...e0Base,
    entryHash: e0Hash,
    signatureBase64: sign(e0Hash),
  };

  const e1Base = {
    index: 1,
    entryType: 'dossier_issued' as const,
    refId: 'DOS-1',
    summary: 'Dossier sealed',
    payloadHash: await sha256Hex('dossier-1'),
    prevEntryHash: e0.entryHash,
    issuedAt: '2026-12-20T10:05:00.000Z',
    keyId: 'ed25519-test',
  };
  const e1Hash = await sha256Hex(buildCanonicalLogPayload(e1Base));
  const e1: TransparencyLogEntry = {
    ...e1Base,
    entryHash: e1Hash,
    signatureBase64: sign(e1Hash),
  };

  return { entries: [e0, e1], publicKeyPem, sign };
}

test('Ed25519 signature verification passes for genuine digest and rejects tampered message', async () => {
  const { entries, publicKeyPem } = await makeSignedChain();
  const ok = await verifyEd25519SignatureWebCrypto({
    publicKeyPem,
    message: entries[0].entryHash,
    signatureBase64: entries[0].signatureBase64,
  });
  assert.equal(ok, 'verified');

  const bad = await verifyEd25519SignatureWebCrypto({
    publicKeyPem,
    message: entries[0].entryHash.replace(/^./, (c) => (c === 'a' ? 'b' : 'a')),
    signatureBase64: entries[0].signatureBase64,
  });
  assert.equal(bad, 'failed');
});

test('Transparency log verifier accepts intact chain and catches prevHash break, payload edit, and gap', async () => {
  const { entries, publicKeyPem } = await makeSignedChain();
  const goodAudit = await verifyTransparencyChain(entries, publicKeyPem);
  assert.equal(goodAudit.intact, true);
  assert.equal(goodAudit.checkedCount, 2);
  assert.equal(goodAudit.signatureVerification, 'verified');

  // Tampered prevEntryHash
  const brokenLink = [entries[0], { ...entries[1], prevEntryHash: 'f'.repeat(64) }];
  const linkAudit = await verifyTransparencyChain(brokenLink, publicKeyPem);
  assert.equal(linkAudit.intact, false);
  assert.equal(linkAudit.brokenAtIndex, 1);

  // Tampered payloadHash
  const brokenPayload = [{ ...entries[0], payloadHash: '1'.repeat(64) }, entries[1]];
  const payloadAudit = await verifyTransparencyChain(brokenPayload, publicKeyPem);
  assert.equal(payloadAudit.intact, false);
  assert.equal(payloadAudit.brokenAtIndex, 0);

  // Sequence gap
  const gapAudit = await verifyTransparencyChain([entries[1]], publicKeyPem);
  assert.equal(gapAudit.intact, false);
  assert.equal(gapAudit.brokenAtIndex, 1);
});

test('Proof bundle JSON carries signature, keyId, publicKeyPem, and log linkage', async () => {
  const { entries, publicKeyPem } = await makeSignedChain();
  const bundle = buildProofBundleJson({
    dossierId: 'DOS-1',
    caseCode: 'GS-1',
    manifestHash: 'a'.repeat(64),
    signatureBase64: entries[1].signatureBase64,
    keyId: 'ed25519-test',
    publicKeyPem,
    logIndex: 1,
    logEntry: entries[1],
    evidenceManifest: [],
  });
  assert.equal(bundle.bundleVersion, 1);
  assert.equal(bundle.logIndex, 1);
  assert.equal(bundle.publicKeyPem, publicKeyPem);
});

test('Collective Anomaly Radar enforces k>=3 suppression and detects spikes honestly', () => {
  const bench = buildBenchmarkCollectiveSignals(Date.UTC(2026, 11, 25));
  const insights = computeCollectiveInsights(bench);

  assert.equal(insights.kAnonymityMin, K_ANONYMITY_MIN);
  assert.equal(insights.liveSignalsCount, 0);
  assert.ok(insights.benchmarkSignalsCount > 0);
  // Ola Hyderabad has 2 benchmark signals -> must be suppressed from clusters AND breakdown tables!
  assert.ok(insights.suppressedMicroClusters >= 1);
  assert.equal(insights.clusters.some((c) => c.platform === 'Ola' && c.cityBucket === 'Hyderabad'), false);
  assert.equal(insights.byPlatform.some((r) => r.label === 'Ola'), false);
  assert.equal(insights.byCategory.some((r) => r.label === 'Assault / threat'), false);
  // Swiggy Pune payout shortfall spike must surface
  assert.ok(insights.spikes.some((s) => s.platform === 'Swiggy' && s.cityBucket === 'Pune'));

  const liveOnly = computeCollectiveInsights(bench, { includeBenchmark: false });
  assert.equal(liveOnly.totalSignals, 0);
  assert.equal(liveOnly.clusters.length, 0);

  const matched = matchCaseToClusters('Swiggy Instamart', 'payment_withheld', insights.clusters);
  assert.ok(matched.length >= 1);

  assert.equal(normalizeCityBucket('Kothrud, Pune'), 'Pune');
  assert.equal(normalizePlatformBucket('Swiggy Instamart'), 'Swiggy');
  assert.equal(extractShortfallFromImpact('₹340.60 deducted from weekly settlement'), 341);

  const smallLive: CollectiveSignal[] = [
    { id: '1', platform: 'Zepto', cityBucket: 'Mumbai', category: 'other', weekBucket: '2026-W52', shortfallInr: 100, sourceType: 'live' },
    { id: '2', platform: 'Zepto', cityBucket: 'Mumbai', category: 'other', weekBucket: '2026-W52', shortfallInr: 120, sourceType: 'live' },
  ];
  const smallInsights = computeCollectiveInsights(smallLive, { includeBenchmark: false });
  assert.equal(smallInsights.clusters.length, 0);
  assert.equal(smallInsights.suppressedMicroClusters, 1);
});

test('Policy Radar side-by-side diff and sample comparison snapshot are explicitly labeled and structured', () => {
  const baseline: PolicySnapshot = {
    id: 'snap-base',
    platformId: 'swiggy',
    fetchedAt: '2026-12-01T00:00:00.000Z',
    publishedDate: '2026-12-01',
    sourceUrl: 'https://www.swiggy.com/terms-and-conditions',
    sourceTitle: 'Swiggy Terms',
    verificationStatus: 'confirmed',
    summaryPlain: 'Baseline',
    keyClauses: [
      'Partners receive minimum base pay of ₹25 per order plus distance component calculated on pickup-to-drop route.',
      'Written notice and a 7-day appeal review window apply prior to permanent ID deactivation.',
      'Peak-slot surge incentives are settled automatically with the weekly Sunday payout ledger.',
    ],
    diff: null,
    provider: 'official-baseline',
  };

  const { snapshot } = buildDemoPolicyShiftSnapshot(
    'swiggy',
    'Swiggy',
    baseline.sourceUrl,
    baseline
  );
  assert.ok(snapshot.sourceTitle.includes('[Sample Comparison]'));
  assert.ok(snapshot.summaryPlain.includes('[Sample Comparison]'));
  assert.equal(snapshot.verificationStatus, 'unverified');

  const sideBySide = buildSideBySideClauseDiff(baseline, snapshot, 'Swiggy');
  assert.ok(sideBySide.rows.length >= 3);
  assert.ok(sideBySide.counts.added + sideBySide.counts.modified + sideBySide.counts.removed >= 2);
});
