import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeCaseSla,
  matchPolicyAlertsToPlatform,
  canTransitionCaseStatus,
} from './case-lifecycle.ts';
import {
  parsePayoutRowsFromText,
  calculatePayoutShortfall,
  buildDisputeSummaryFromAudit,
  roundInr,
} from './payout-auditor-logic.ts';
import {
  buildCanonicalManifestPayload,
  sha256Hex,
  verifyAgainstLedger,
  type DossierLedgerRecord,
} from './dossier-logic.ts';
import {
  cosineSimilarity,
  retrieveHybridChunks,
  type DocumentChunk,
} from './rag-logic.ts';
import { hashPassword, verifyPassword } from '../../server/security.ts';

describe('case-lifecycle', () => {
  it('computes nominal, warning, overdue, and closed SLA states', () => {
    const baseMs = Date.parse('2026-05-10T12:00:00.000Z');

    const nominal = computeCaseSla({
      category: 'payment_withheld', // 15d window
      status: 'draft',
      incidentDate: '2026-05-08',
      createdAt: '2026-05-08T10:00:00.000Z',
      nowMs: baseMs,
    });
    assert.equal(nominal.urgency, 'nominal');
    assert.equal(nominal.windowDays, 15);
    assert.ok(nominal.daysRemaining > 2);

    const warning = computeCaseSla({
      category: 'assault_threat', // 3d window
      status: 'filed',
      incidentDate: '2026-05-08',
      createdAt: '2026-05-08T10:00:00.000Z',
      nowMs: baseMs,
    });
    assert.equal(warning.urgency, 'warning');
    assert.ok(warning.daysRemaining >= 0 && warning.daysRemaining <= 2);

    const overdue = computeCaseSla({
      category: 'false_complaint', // 7d window
      status: 'escalated',
      incidentDate: '2026-04-20',
      createdAt: '2026-04-20T10:00:00.000Z',
      nowMs: baseMs,
    });
    assert.equal(overdue.urgency, 'overdue');
    assert.ok(overdue.daysRemaining < 0);

    const closed = computeCaseSla({
      category: 'false_complaint',
      status: 'resolved',
      incidentDate: '2026-04-20',
      createdAt: '2026-04-20T10:00:00.000Z',
      nowMs: baseMs,
    });
    assert.equal(closed.urgency, 'closed');
    assert.equal(closed.label, 'Case resolved');
  });

  it('matches policy alerts case-insensitively by platform ID or name', () => {
    const alerts = [
      { platformId: 'swiggy', platformName: 'Swiggy', severity: 'high' as const },
      { platformId: 'zomato', platformName: 'Zomato', severity: 'medium' as const },
      { platformId: 'uber', platformName: 'Uber India', severity: 'low' as const },
    ];

    assert.equal(matchPolicyAlertsToPlatform('Swiggy Instamart', alerts).length, 1);
    assert.equal(matchPolicyAlertsToPlatform('Swiggy Instamart', alerts)[0].platformId, 'swiggy');
    assert.equal(matchPolicyAlertsToPlatform('uber', alerts).length, 1);
    assert.equal(matchPolicyAlertsToPlatform('Rapido', alerts).length, 0);
    assert.equal(matchPolicyAlertsToPlatform(undefined, alerts).length, 0);
  });

  it('validates allowed status transitions', () => {
    assert.equal(canTransitionCaseStatus('draft', 'filed'), true);
    assert.equal(canTransitionCaseStatus('filed', 'resolved'), true);
    assert.equal(canTransitionCaseStatus('draft', 'escalated'), true);
  });
});

describe('payout-auditor-logic', () => {
  it('parses CSV statements with flexible headers and quoted values', () => {
    const csv = [
      'Order ID,Date,Distance KM,Base Fare,Surge Bonus,Incentive,Penalty,Net Paid,Remarks',
      'SWG-101,2026-05-01,6.0,"₹30.00",10,0,5,35,"Normal trip"',
      'SWG-102,2026-05-02,8.0,40,0,0,30,10,"Late penalty"',
    ].join('\n');

    const rows = parsePayoutRowsFromText(csv);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].tripId, 'SWG-101');
    assert.equal(rows[0].distanceKm, 6);
    assert.equal(rows[0].baseFarePaid, 30);
    assert.equal(rows[0].surgePaid, 10);
    assert.equal(rows[0].deductionAmount, 5);
    assert.equal(rows[0].netPaid, 35);
    assert.equal(rows[1].notes, 'Late penalty');
  });

  it('deterministically computes underpaid base, excess deduction, net mismatch, and missing incentive tier', () => {
    const rows = [
      // Underpaid base: 8km * 7 = 56 expected, paid 40 => shortfall 16
      { id: '1', tripId: 'T-1', date: '2026-05-01', distanceKm: 8, baseFarePaid: 40, surgePaid: 0, incentivePaid: 0, deductionAmount: 0, netPaid: 40 },
      // Excess deduction: max 15, deducted 35 => shortfall 20
      { id: '2', tripId: 'T-2', date: '2026-05-01', distanceKm: 3, baseFarePaid: 25, surgePaid: 0, incentivePaid: 0, deductionAmount: 35, netPaid: -10 },
      // Net mismatch: base 30 + surge 20 - ded 0 = 50, paid 32 => shortfall 18
      { id: '3', tripId: 'T-3', date: '2026-05-01', distanceKm: 4, baseFarePaid: 30, surgePaid: 20, incentivePaid: 0, deductionAmount: 0, netPaid: 32 },
    ];

    const audit = calculatePayoutShortfall(rows, {
      minBaseFare: 25,
      perKmRate: 7,
      expectedSurgeBonus: 0,
      incentiveTargetTrips: 3,
      incentiveBonusAmount: 100,
      maxDeductionPerTrip: 15,
    });

    assert.equal(audit.summary.flaggedCount, 3);
    assert.equal(audit.rows[0].anomalies[0].type, 'underpaid_base_distance');
    assert.equal(audit.rows[0].shortfall, 16);
    assert.equal(audit.rows[1].anomalies[0].type, 'excess_deduction');
    assert.equal(audit.rows[1].shortfall, 20);
    assert.equal(audit.rows[2].anomalies[0].type, 'net_mismatch');
    assert.equal(audit.rows[2].shortfall, 18);
    assert.equal(audit.tierAnomaly?.type, 'missing_incentive_tier');
    assert.equal(audit.summary.incentiveTierShortfall, 100);
    assert.equal(audit.summary.tripShortfall, roundInr(16 + 20 + 18));
    assert.equal(audit.summary.totalRecoverableShortfall, 154);

    const summary = buildDisputeSummaryFromAudit('Swiggy', audit);
    assert.match(summary, /Itemised Payout Discrepancy Audit — Swiggy/);
    assert.match(summary, /T-1/);
    assert.match(summary, /Tier Incentive Bonus Shortfall/);
  });

  it('rounds currency safely to 2 decimals', () => {
    assert.equal(roundInr(10.1 + 20.2), 30.3);
    assert.equal(roundInr(Number.NaN), 0);
  });
});

describe('dossier-logic', () => {
  it('produces identical canonical manifest hashes regardless of evidence array order', async () => {
    const evA = {
      evidenceId: 'e1',
      fileName: 'notice.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1200,
      sha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      uploadedAt: '2026-05-01T10:00:00.000Z',
      evidenceCategory: 'platform_notice',
    };
    const evB = {
      evidenceId: 'e2',
      fileName: 'slip.csv',
      mimeType: 'text/csv',
      sizeBytes: 850,
      sha256: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      uploadedAt: '2026-05-01T10:05:00.000Z',
      evidenceCategory: 'earnings_log',
    };

    const payload1 = buildCanonicalManifestPayload({
      dossierId: 'DOS-1',
      caseCode: 'GS-1',
      issuedAt: '2026-05-02T00:00:00.000Z',
      evidenceManifest: [evA, evB],
      payoutShortfall: 420.5,
    });
    const payload2 = buildCanonicalManifestPayload({
      dossierId: 'DOS-1',
      caseCode: 'GS-1',
      issuedAt: '2026-05-02T00:00:00.000Z',
      evidenceManifest: [evB, evA],
      payoutShortfall: 420.5,
    });

    assert.equal(payload1, payload2);
    const hash1 = await sha256Hex(payload1);
    const hash2 = await sha256Hex(payload2);
    assert.equal(hash1, hash2);
    assert.match(hash1, /^[a-f0-9]{64}$/);
  });

  it('verifies intact manifest, intact file hash, tampered mismatch, and not found', () => {
    const manifestHash = '1111111111111111111111111111111111111111111111111111111111111111';
    const fileHash = '2222222222222222222222222222222222222222222222222222222222222222';
    const alteredHash = '9999999999999999999999999999999999999999999999999999999999999999';

    const ledger: DossierLedgerRecord[] = [
      {
        dossierId: 'DOS-DEMO-2026',
        caseCode: 'GS-DEMO-2026',
        platform: 'Swiggy',
        issuedAt: '2026-05-02T00:00:00.000Z',
        manifestHash,
        evidenceCount: 1,
        evidenceManifest: [
          {
            evidenceId: 'ev-1',
            fileName: 'hold-notice.txt',
            mimeType: 'text/plain',
            sizeBytes: 512,
            sha256: fileHash,
            uploadedAt: '2026-05-01T10:00:00.000Z',
            evidenceCategory: 'platform_notice',
          },
        ],
      },
    ];

    assert.equal(verifyAgainstLedger(ledger, { dossierId: 'dos-demo-2026' }).status, 'verified_intact');
    assert.equal(verifyAgainstLedger(ledger, { dossierId: 'DOS-DEMO-2026', hash: manifestHash }).status, 'verified_intact');

    const byFile = verifyAgainstLedger(ledger, { dossierId: 'DOS-DEMO-2026', hash: fileHash });
    assert.equal(byFile.status, 'verified_intact');
    assert.equal(byFile.matchedFile, 'hold-notice.txt');

    assert.equal(verifyAgainstLedger(ledger, { hash: fileHash }).status, 'verified_intact');
    assert.equal(verifyAgainstLedger(ledger, { dossierId: 'DOS-DEMO-2026', hash: alteredHash }).status, 'tampered_mismatch');
    assert.equal(verifyAgainstLedger(ledger, { hash: 'not-a-valid-hash' }).status, 'tampered_mismatch');
    assert.equal(verifyAgainstLedger(ledger, { dossierId: 'DOS-UNKNOWN' }).status, 'not_found');
    assert.equal(verifyAgainstLedger(ledger, { hash: alteredHash }).status, 'not_found');
  });
});

describe('rag-logic hybrid retrieval', () => {
  it('computes cosine similarity accurately', () => {
    assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
    assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
    assert.equal(cosineSimilarity([1, 0], [1]), 0);
    assert.equal(cosineSimilarity([0, 0], [0, 0]), 0);
  });

  it('boosts semantically matching chunk even when query shares no exact keywords', () => {
    const chunks: DocumentChunk[] = [
      {
        chunkId: 'c-1',
        page: 1,
        section: 'Intro',
        paragraph: 1,
        text: 'General onboarding instructions for delivery partners.',
        embedding: [0.1, 0.9, 0.0],
      },
      {
        chunkId: 'c-2',
        page: 2,
        section: 'Account Suspension',
        paragraph: 1,
        text: 'Temporary hold remains active during automated fraud review for up to seven days.',
        embedding: [0.95, 0.05, 0.0],
      },
    ];

    // Cross-lingual / synonym query with zero lexical overlap with c-2
    const results = retrieveHybridChunks(chunks, 'मेरा खाता कब चालू होगा', [1.0, 0.0, 0.0], 2);
    assert.ok(results.length >= 1);
    assert.equal(results[0].chunk.chunkId, 'c-2');
    assert.ok(results[0].score > 0.5);
  });
});

describe('server/security password hashing', () => {
  it('hashes with salted scrypt and verifies in constant time', () => {
    const h1 = hashPassword('StrongPass!2026');
    const h2 = hashPassword('StrongPass!2026');
    assert.ok(h1.startsWith('scrypt$'));
    assert.notEqual(h1, h2); // unique random salt per hash
    assert.equal(verifyPassword('StrongPass!2026', h1), true);
    assert.equal(verifyPassword('WrongPass!2026', h1), false);
    assert.equal(verifyPassword('StrongPass!2026', 'invalid-format'), false);
    assert.equal(verifyPassword('StrongPass!2026', undefined), false);
  });
});
