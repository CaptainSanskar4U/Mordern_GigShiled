import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePolicyClauses, isOfficialOrGovUrl, createInitialPolicySnapshots } from './policy-radar-data';
import { buildDeterministicReportDraft, getMissingReportFields } from './report-generator-logic';
import { VERIFIED_EMERGENCY_CONTACTS } from './emergency-contacts';

test('isOfficialOrGovUrl accepts official platform and Indian gov domains and rejects lookalikes', () => {
  assert.equal(isOfficialOrGovUrl('https://www.swiggy.com/terms-and-conditions', ['swiggy.com']), true);
  assert.equal(isOfficialOrGovUrl('https://samadhan.labour.gov.in/', ['swiggy.com']), true);
  assert.equal(isOfficialOrGovUrl('https://swiggy.com.evil.example/terms', ['swiggy.com']), false);
  assert.equal(isOfficialOrGovUrl('javascript:alert(1)', ['swiggy.com']), false);
});

test('comparePolicyClauses detects added, removed, modified clauses and affected workers', () => {
  const diff = comparePolicyClauses(
    ['Delivery partner payouts are processed every Tuesday.'],
    ['Delivery partner payouts are processed every Friday with a new penalty deduction rule.'],
    'Swiggy'
  );
  assert.equal(diff.added.length, 1);
  assert.equal(diff.removed.length, 1);
  assert.equal(diff.modified.length, 1);
  assert.equal(diff.severity, 'high');
  assert.ok(diff.affectedWorkerTypes.includes('Delivery partners'));
});

test('initial policy snapshots are honest about lacking prior archived snapshots', () => {
  const snaps = createInitialPolicySnapshots();
  assert.ok(snaps.swiggy?.length === 1);
  assert.equal(snaps.swiggy[0].diff, null);
  assert.match(snaps.swiggy[0].comparisonLimitation || '', /No earlier archived/i);
});

test('report generator checks missing fields and never invents absent evidence', () => {
  const missing = getMissingReportFields({ letterType: 'platform_grievance', platform: 'Swiggy' });
  assert.ok(missing.length >= 3);

  const draft = buildDeterministicReportDraft({
    letterType: 'payout_dispute',
    platform: 'Zomato',
    issueSummary: '₹850 peak-hour incentive missing from weekly settlement.',
    incidentDate: '2026-12-20',
    requestedAction: 'Release the pending ₹850 incentive and share written breakdown.',
    recipient: 'Grievance Officer, Zomato',
    evidenceDetails: '',
  });
  assert.match(draft.body, /Zomato/);
  assert.match(draft.body, /No supporting files have been listed yet/i);
});

test('verified emergency directory marks scope and official source URLs on every contact', () => {
  assert.ok(VERIFIED_EMERGENCY_CONTACTS.length >= 8);
  for (const c of VERIFIED_EMERGENCY_CONTACTS) {
    assert.ok(c.scope === 'national' || c.scope === 'state_local');
    assert.match(c.officialSourceUrl, /^https:\/\//);
    assert.ok(c.lastVerified.length >= 8);
  }
});
