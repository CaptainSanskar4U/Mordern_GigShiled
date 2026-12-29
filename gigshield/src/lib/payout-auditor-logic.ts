export interface PayoutTripRow {
  id: string;
  tripId: string;
  date: string;
  distanceKm: number;
  baseFarePaid: number;
  surgePaid: number;
  incentivePaid: number;
  deductionAmount: number;
  netPaid: number;
  notes?: string;
}

export interface PayoutRateAssumptions {
  minBaseFare: number;
  perKmRate: number;
  expectedSurgeBonus: number;
  incentiveTargetTrips: number;
  incentiveBonusAmount: number;
  maxDeductionPerTrip: number;
}

export type PayoutAnomalyType =
  | 'underpaid_base_distance'
  | 'excess_deduction'
  | 'missing_surge'
  | 'net_mismatch'
  | 'missing_incentive_tier';

export interface PayoutRowAudit {
  row: PayoutTripRow;
  expectedGross: number;
  expectedNet: number;
  shortfall: number;
  anomalies: Array<{
    type: PayoutAnomalyType;
    amount: number;
    reason: string;
  }>;
}

export interface PayoutAuditResult {
  assumptions: PayoutRateAssumptions;
  rows: PayoutRowAudit[];
  summary: {
    tripCount: number;
    totalDistanceKm: number;
    totalBasePaid: number;
    totalSurgePaid: number;
    totalIncentivePaid: number;
    totalDeductions: number;
    totalNetPaid: number;
    expectedTotalNet: number;
    tripShortfall: number;
    incentiveTierShortfall: number;
    totalRecoverableShortfall: number;
    flaggedCount: number;
  };
  tierAnomaly: {
    type: PayoutAnomalyType;
    amount: number;
    reason: string;
  } | null;
}

export const PLATFORM_DEFAULT_ASSUMPTIONS: Record<string, PayoutRateAssumptions> = {
  swiggy: {
    minBaseFare: 25,
    perKmRate: 7,
    expectedSurgeBonus: 0,
    incentiveTargetTrips: 10,
    incentiveBonusAmount: 180,
    maxDeductionPerTrip: 15,
  },
  zomato: {
    minBaseFare: 22,
    perKmRate: 7.5,
    expectedSurgeBonus: 0,
    incentiveTargetTrips: 12,
    incentiveBonusAmount: 200,
    maxDeductionPerTrip: 15,
  },
  uber: {
    minBaseFare: 35,
    perKmRate: 11,
    expectedSurgeBonus: 0,
    incentiveTargetTrips: 8,
    incentiveBonusAmount: 250,
    maxDeductionPerTrip: 25,
  },
  ola: {
    minBaseFare: 35,
    perKmRate: 10.5,
    expectedSurgeBonus: 0,
    incentiveTargetTrips: 8,
    incentiveBonusAmount: 220,
    maxDeductionPerTrip: 25,
  },
  blinkit: {
    minBaseFare: 20,
    perKmRate: 8,
    expectedSurgeBonus: 0,
    incentiveTargetTrips: 15,
    incentiveBonusAmount: 210,
    maxDeductionPerTrip: 10,
  },
  zepto: {
    minBaseFare: 20,
    perKmRate: 8,
    expectedSurgeBonus: 0,
    incentiveTargetTrips: 15,
    incentiveBonusAmount: 200,
    maxDeductionPerTrip: 10,
  },
  rapido: {
    minBaseFare: 22,
    perKmRate: 7,
    expectedSurgeBonus: 0,
    incentiveTargetTrips: 12,
    incentiveBonusAmount: 150,
    maxDeductionPerTrip: 12,
  },
  default: {
    minBaseFare: 25,
    perKmRate: 7,
    expectedSurgeBonus: 0,
    incentiveTargetTrips: 10,
    incentiveBonusAmount: 180,
    maxDeductionPerTrip: 15,
  },
};

export function roundInr(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatInr(value: number): string {
  const n = roundInr(value);
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function getAssumptionsForPlatform(platform?: string): PayoutRateAssumptions {
  const key = (platform || '').toLowerCase();
  for (const [k, val] of Object.entries(PLATFORM_DEFAULT_ASSUMPTIONS)) {
    if (k !== 'default' && key.includes(k)) return { ...val };
  }
  return { ...PLATFORM_DEFAULT_ASSUMPTIONS.default };
}

function parseNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[₹,\s]/g, '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Splits a CSV/TSV line respecting quoted fields.
 */
function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Deterministic CSV / TSV parser for payout statements.
 * Recognises flexible header names like trip_id, order_id, km, distance, base, surge, incentive, deduction, penalty, net.
 */
export function parsePayoutRowsFromText(rawText: string): PayoutTripRow[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const firstCols = splitDelimitedLine(lines[0], delimiter).map((h) => h.toLowerCase());
  const looksLikeHeader = firstCols.some((c) =>
    /trip|order|id|date|dist|km|base|fare|surge|incent|deduct|penalt|net|paid|amount/.test(c)
  );

  const findCol = (patterns: RegExp[]): number =>
    firstCols.findIndex((c) => patterns.some((rx) => rx.test(c)));

  const colMap = looksLikeHeader
    ? {
        tripId: findCol([/trip/, /order/, /^id$/, /ref/]),
        date: findCol([/date/, /day/, /time/]),
        distanceKm: findCol([/km/, /dist/]),
        baseFarePaid: findCol([/base/, /fare/, /pay/]),
        surgePaid: findCol([/surge/, /peak/, /rain/, /bonus/]),
        incentivePaid: findCol([/incent/, /reward/, /target/]),
        deductionAmount: findCol([/deduct/, /penalt/, /fine/, /cut/, /fee/]),
        netPaid: findCol([/net/, /total/, /settled/, /received/]),
        notes: findCol([/note/, /remark/, /reason/]),
      }
    : {
        tripId: 0,
        date: 1,
        distanceKm: 2,
        baseFarePaid: 3,
        surgePaid: 4,
        incentivePaid: 5,
        deductionAmount: 6,
        netPaid: 7,
        notes: 8,
      };

  const dataLines = looksLikeHeader ? lines.slice(1) : lines;
  const rows: PayoutTripRow[] = [];

  for (let i = 0; i < dataLines.length; i += 1) {
    const cols = splitDelimitedLine(dataLines[i], delimiter);
    if (cols.length < 2) continue;

    const tripId = (colMap.tripId >= 0 ? cols[colMap.tripId] : '') || `ROW-${i + 1}`;
    const date = (colMap.date >= 0 ? cols[colMap.date] : '') || new Date().toISOString().slice(0, 10);
    const distanceKm = roundInr(Math.max(0, parseNumber(colMap.distanceKm >= 0 ? cols[colMap.distanceKm] : undefined)));
    const baseFarePaid = roundInr(Math.max(0, parseNumber(colMap.baseFarePaid >= 0 ? cols[colMap.baseFarePaid] : undefined)));
    const surgePaid = roundInr(Math.max(0, parseNumber(colMap.surgePaid >= 0 ? cols[colMap.surgePaid] : undefined)));
    const incentivePaid = roundInr(
      Math.max(0, parseNumber(colMap.incentivePaid >= 0 ? cols[colMap.incentivePaid] : undefined))
    );
    const deductionAmount = roundInr(
      Math.abs(parseNumber(colMap.deductionAmount >= 0 ? cols[colMap.deductionAmount] : undefined))
    );
    const rawNet = colMap.netPaid >= 0 ? cols[colMap.netPaid] : undefined;
    const computedNet = roundInr(baseFarePaid + surgePaid + incentivePaid - deductionAmount);
    const netPaid = rawNet !== undefined && rawNet !== '' ? roundInr(parseNumber(rawNet)) : computedNet;
    const notes = colMap.notes >= 0 && cols[colMap.notes] ? cols[colMap.notes] : undefined;

    rows.push({
      id: `trip-row-${i + 1}`,
      tripId,
      date,
      distanceKm,
      baseFarePaid,
      surgePaid,
      incentivePaid,
      deductionAmount,
      netPaid,
      notes,
    });
  }

  return rows;
}

/**
 * Pure deterministic shortfall & anomaly calculator.
 * Never delegates rupee math to an LLM.
 */
export function calculatePayoutShortfall(
  rows: PayoutTripRow[],
  assumptions: PayoutRateAssumptions
): PayoutAuditResult {
  const safeAssumptions: PayoutRateAssumptions = {
    minBaseFare: Math.max(0, roundInr(assumptions.minBaseFare)),
    perKmRate: Math.max(0, roundInr(assumptions.perKmRate)),
    expectedSurgeBonus: Math.max(0, roundInr(assumptions.expectedSurgeBonus)),
    incentiveTargetTrips: Math.max(0, Math.floor(assumptions.incentiveTargetTrips)),
    incentiveBonusAmount: Math.max(0, roundInr(assumptions.incentiveBonusAmount)),
    maxDeductionPerTrip: Math.max(0, roundInr(assumptions.maxDeductionPerTrip)),
  };

  let totalDistanceKm = 0;
  let totalBasePaid = 0;
  let totalSurgePaid = 0;
  let totalIncentivePaid = 0;
  let totalDeductions = 0;
  let totalNetPaid = 0;
  let expectedTotalNet = 0;
  let tripShortfall = 0;
  let flaggedCount = 0;

  const auditedRows: PayoutRowAudit[] = rows.map((raw) => {
    const row: PayoutTripRow = {
      ...raw,
      distanceKm: Math.max(0, roundInr(raw.distanceKm)),
      baseFarePaid: Math.max(0, roundInr(raw.baseFarePaid)),
      surgePaid: Math.max(0, roundInr(raw.surgePaid)),
      incentivePaid: Math.max(0, roundInr(raw.incentivePaid)),
      deductionAmount: Math.max(0, roundInr(raw.deductionAmount)),
      netPaid: roundInr(raw.netPaid),
    };

    const expectedBaseForDistance = roundInr(Math.max(safeAssumptions.minBaseFare, row.distanceKm * safeAssumptions.perKmRate));
    const expectedSurge = Math.max(row.surgePaid, safeAssumptions.expectedSurgeBonus);
    const allowedDeduction = Math.min(row.deductionAmount, safeAssumptions.maxDeductionPerTrip);
    const expectedGross = roundInr(Math.max(row.baseFarePaid, expectedBaseForDistance) + expectedSurge + row.incentivePaid);
    const expectedNet = roundInr(expectedGross - allowedDeduction);

    const anomalies: PayoutRowAudit['anomalies'] = [];

    if (row.baseFarePaid + 0.01 < expectedBaseForDistance) {
      const diff = roundInr(expectedBaseForDistance - row.baseFarePaid);
      anomalies.push({
        type: 'underpaid_base_distance',
        amount: diff,
        reason: `Base paid ${formatInr(row.baseFarePaid)} is below expected ${formatInr(expectedBaseForDistance)} (${row.distanceKm} km × ${formatInr(safeAssumptions.perKmRate)}, min ${formatInr(safeAssumptions.minBaseFare)}).`,
      });
    }

    if (safeAssumptions.expectedSurgeBonus > 0 && row.surgePaid + 0.01 < safeAssumptions.expectedSurgeBonus) {
      const diff = roundInr(safeAssumptions.expectedSurgeBonus - row.surgePaid);
      anomalies.push({
        type: 'missing_surge',
        amount: diff,
        reason: `Surge bonus paid ${formatInr(row.surgePaid)} vs expected ${formatInr(safeAssumptions.expectedSurgeBonus)}.`,
      });
    }

    if (row.deductionAmount > safeAssumptions.maxDeductionPerTrip + 0.01) {
      const diff = roundInr(row.deductionAmount - safeAssumptions.maxDeductionPerTrip);
      anomalies.push({
        type: 'excess_deduction',
        amount: diff,
        reason: `Deduction ${formatInr(row.deductionAmount)} exceeds cap of ${formatInr(safeAssumptions.maxDeductionPerTrip)} per trip.`,
      });
    }

    const arithmeticNet = roundInr(row.baseFarePaid + row.surgePaid + row.incentivePaid - row.deductionAmount);
    if (arithmeticNet - row.netPaid > 0.5) {
      const diff = roundInr(arithmeticNet - row.netPaid);
      anomalies.push({
        type: 'net_mismatch',
        amount: diff,
        reason: `Net paid ${formatInr(row.netPaid)} is lower than component sum ${formatInr(arithmeticNet)}.`,
      });
    }

    const rowShortfall = roundInr(Math.max(0, expectedNet - row.netPaid));
    if (anomalies.length > 0 || rowShortfall > 0.01) {
      flaggedCount += 1;
    }

    totalDistanceKm += row.distanceKm;
    totalBasePaid += row.baseFarePaid;
    totalSurgePaid += row.surgePaid;
    totalIncentivePaid += row.incentivePaid;
    totalDeductions += row.deductionAmount;
    totalNetPaid += row.netPaid;
    expectedTotalNet += Math.max(expectedNet, row.netPaid);
    tripShortfall += rowShortfall;

    return {
      row,
      expectedGross,
      expectedNet,
      shortfall: rowShortfall,
      anomalies,
    };
  });

  // Check statement-level incentive target bonus
  let tierAnomaly: PayoutAuditResult['tierAnomaly'] = null;
  let incentiveTierShortfall = 0;
  if (
    safeAssumptions.incentiveTargetTrips > 0 &&
    safeAssumptions.incentiveBonusAmount > 0 &&
    rows.length >= safeAssumptions.incentiveTargetTrips &&
    totalIncentivePaid + 0.01 < safeAssumptions.incentiveBonusAmount
  ) {
    incentiveTierShortfall = roundInr(safeAssumptions.incentiveBonusAmount - totalIncentivePaid);
    tierAnomaly = {
      type: 'missing_incentive_tier',
      amount: incentiveTierShortfall,
      reason: `Completed ${rows.length} trips (target ${safeAssumptions.incentiveTargetTrips}), but received only ${formatInr(totalIncentivePaid)} vs expected ${formatInr(safeAssumptions.incentiveBonusAmount)} incentive bonus.`,
    };
  }

  const totalRecoverableShortfall = roundInr(tripShortfall + incentiveTierShortfall);

  return {
    assumptions: safeAssumptions,
    rows: auditedRows,
    summary: {
      tripCount: rows.length,
      totalDistanceKm: roundInr(totalDistanceKm),
      totalBasePaid: roundInr(totalBasePaid),
      totalSurgePaid: roundInr(totalSurgePaid),
      totalIncentivePaid: roundInr(totalIncentivePaid),
      totalDeductions: roundInr(totalDeductions),
      totalNetPaid: roundInr(totalNetPaid),
      expectedTotalNet: roundInr(expectedTotalNet + incentiveTierShortfall),
      tripShortfall: roundInr(tripShortfall),
      incentiveTierShortfall,
      totalRecoverableShortfall,
      flaggedCount,
    },
    tierAnomaly,
  };
}

export function buildDisputeSummaryFromAudit(platform: string, audit: PayoutAuditResult): string {
  const lines: string[] = [
    `Itemised Payout Discrepancy Audit — ${platform || 'Platform'}`,
    `Trips audited: ${audit.summary.tripCount} | Total distance: ${audit.summary.totalDistanceKm} km`,
    `Total net paid: ${formatInr(audit.summary.totalNetPaid)} | Expected net: ${formatInr(audit.summary.expectedTotalNet)}`,
    `Total recoverable shortfall: ${formatInr(audit.summary.totalRecoverableShortfall)}`,
    '',
    'Flagged entries:',
  ];

  const flagged = audit.rows.filter((r) => r.anomalies.length > 0 || r.shortfall > 0.01);
  if (flagged.length === 0 && !audit.tierAnomaly) {
    lines.push('- No line-item discrepancies exceeded your configured baseline assumptions.');
  } else {
    for (const item of flagged.slice(0, 20)) {
      lines.push(
        `- ${item.row.tripId} (${item.row.date}, ${item.row.distanceKm} km): Paid ${formatInr(item.row.netPaid)}, Expected ${formatInr(item.expectedNet)}, Shortfall ${formatInr(item.shortfall)} — ${item.anomalies.map((a) => a.reason).join(' ')}`
      );
    }
    if (audit.tierAnomaly) {
      lines.push(`- Tier Incentive Bonus Shortfall (${formatInr(audit.tierAnomaly.amount)}): ${audit.tierAnomaly.reason}`);
    }
  }

  return lines.join('\n');
}
