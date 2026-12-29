import { comparePolicyClauses, type PolicySnapshot } from './policy-radar-data';

export interface SchedulerCycleRecord {
  id: string;
  platformId: string;
  platformName: string;
  trigger: 'scheduled' | 'manual' | 'demo_diff';
  status: 'changed' | 'unchanged' | 'error';
  summary: string;
  diffCounts: {
    added: number;
    removed: number;
    modified: number;
  };
  snapshotId?: string;
  logIndex?: number;
  at: string;
}

export interface PolicySchedulerState {
  enabled: boolean;
  intervalMinutes: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  cursorIndex: number;
  cycles: SchedulerCycleRecord[];
}

export interface SideBySideDiffRow {
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  beforeText?: string;
  afterText?: string;
  impactNote?: string;
}

function parseModifiedPair(line: string): { before: string; after: string } | null {
  const m = line.match(/^Updated:\s*"([\s\S]*?)"\s*\(previously:\s*"([\s\S]*?)"\)$/);
  if (!m) return null;
  return { after: m[1], before: m[2] };
}

export function buildSideBySideClauseDiff(
  previousSnapshot: PolicySnapshot | null | undefined,
  latestSnapshot: PolicySnapshot,
  platformName: string
): {
  rows: SideBySideDiffRow[];
  counts: { added: number; removed: number; modified: number };
} {
  const prevClauses = previousSnapshot?.keyClauses || [];
  const nextClauses = latestSnapshot.keyClauses || [];

  const comparison = comparePolicyClauses(prevClauses, nextClauses, platformName);
  const rows: SideBySideDiffRow[] = [];

  const matchedBefore = new Set<string>();
  const matchedAfter = new Set<string>();

  for (const modLine of comparison.modified) {
    const pair = parseModifiedPair(modLine);
    if (pair) {
      matchedBefore.add(pair.before);
      matchedAfter.add(pair.after);
      rows.push({
        status: 'modified',
        beforeText: pair.before,
        afterText: pair.after,
        impactNote: 'Clause wording changed between snapshots.',
      });
    } else {
      rows.push({
        status: 'modified',
        afterText: modLine,
        impactNote: 'Clause wording changed between snapshots.',
      });
    }
  }

  for (const rem of comparison.removed) {
    if (matchedBefore.has(rem)) continue;
    rows.push({
      status: 'removed',
      beforeText: rem,
      impactNote: 'Protection or clause removed in newer version.',
    });
  }

  for (const add of comparison.added) {
    if (matchedAfter.has(add)) continue;
    rows.push({
      status: 'added',
      afterText: add,
      impactNote: 'New condition introduced in latest version.',
    });
  }

  const changedAfter = new Set([...comparison.added, ...matchedAfter]);
  for (const clause of nextClauses) {
    if (!changedAfter.has(clause)) {
      rows.push({
        status: 'unchanged',
        beforeText: clause,
        afterText: clause,
      });
    }
  }

  return {
    rows,
    counts: {
      added: comparison.added.filter((a) => !matchedAfter.has(a)).length,
      removed: comparison.removed.filter((r) => !matchedBefore.has(r)).length,
      modified: comparison.modified.length,
    },
  };
}

/**
 * Generates an explicitly labeled sample policy revision snapshot pair so judges can inspect
 * live side-by-side clause diffs and transparency-log chaining even if an official webpage
 * hasn't published a breaking change during the live demo window.
 */
export function buildDemoPolicyShiftSnapshot(
  platformId: string,
  platformName: string,
  sourceUrl: string,
  previous: PolicySnapshot | undefined
): { previousBaseline: PolicySnapshot | null; snapshot: PolicySnapshot } {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const hasSubstantivePrev = Boolean(previous && previous.keyClauses.length >= 2);
  const baseClauses = hasSubstantivePrev
    ? previous!.keyClauses
    : [
        'Partners receive minimum base pay of ₹25 per order plus distance component calculated on pickup-to-drop route.',
        'Written notice and a 7-day appeal review window apply prior to permanent ID deactivation.',
        'Peak-slot surge incentives are settled automatically with the weekly Sunday payout ledger.',
      ];

  const modifiedFirst = baseClauses[0].replace(
    /minimum base pay of ₹?25|official policy source:/i,
    'dynamic algorithm-adjusted base pay (reference:'
  );
  const firstClause =
    modifiedFirst !== baseClauses[0]
      ? `${modifiedFirst}${modifiedFirst.includes('(reference:') ? ')' : ''}`
      : 'Base payout rates may shift dynamically by micro-zone without prior 48-hour partner notice.';

  const nextClauses = [
    firstClause,
    ...baseClauses.slice(2),
    'Cancellation and late-delivery penalties up to ₹65 per order may be auto-deducted before manual grievance review.',
    'Partners must submit supporting photo or timestamp evidence within 5 calendar days to challenge any settlement deduction.',
  ];

  const diff = comparePolicyClauses(baseClauses, nextClauses, platformName);

  const snapshot: PolicySnapshot = {
    id: `snap-demo-${platformId}-${Date.now().toString(36)}`,
    platformId,
    fetchedAt: now,
    publishedDate: `${today} · Sample Comparison`,
    sourceUrl,
    sourceTitle: `[Sample Comparison] ${platformName} simulated revision`,
    verificationStatus: 'unverified',
    summaryPlain: `[Sample Comparison] Simulated policy update for ${platformName}: replaced baseline wording with dynamic zone-based base pay, added a ₹65 auto-deduction penalty clause, and shortened the dispute evidence window to 5 days. Not an official live filing.`,
    keyClauses: nextClauses,
    diff: {
      ...diff,
      affectedWorkerTypes: ['Delivery partners', 'Full-time slot earners', 'Variable-payout gig workers'],
      whyItMatters:
        '[Sample Comparison] Demonstrates how GigShield flags harmful edits, highlights removed worker protections, pairs changed clauses side by side, and seals the diff hash in the public transparency log.',
      severity: 'high',
    },
    provider: 'official-baseline',
  };

  return {
    previousBaseline: hasSubstantivePrev ? previous! : null,
    snapshot,
  };
}
