import type { CaseCategory } from './validators';

export interface CollectiveSignal {
  id: string;
  platform: string;
  cityBucket: string;
  category: CaseCategory;
  weekBucket: string; // YYYY-Www or short ISO week label
  shortfallInr: number;
  sourceType: 'live' | 'benchmark';
}

export interface CollectiveCluster {
  key: string;
  platform: string;
  cityBucket: string;
  category: CaseCategory;
  reportCount: number;
  liveCount: number;
  benchmarkCount: number;
  recentWeekCount: number;
  baselineAvgWeekly: number;
  spikeRatio: number;
  medianShortfallInr: number;
  severity: 'spike' | 'elevated' | 'baseline';
  summary: string;
}

export interface CollectiveBreakdownRow {
  label: string;
  count: number;
  liveCount: number;
  medianShortfallInr: number;
}

export interface WeeklyTrendPoint {
  weekBucket: string;
  count: number;
  liveCount: number;
  totalShortfallInr: number;
}

export interface CollectiveInsightsResult {
  kAnonymityMin: number;
  totalSignals: number;
  liveSignalsCount: number;
  benchmarkSignalsCount: number;
  suppressedMicroClusters: number;
  clusters: CollectiveCluster[];
  spikes: CollectiveCluster[];
  byPlatform: CollectiveBreakdownRow[];
  byCategory: CollectiveBreakdownRow[];
  weeklyTrend: WeeklyTrendPoint[];
  availablePlatforms: string[];
  availableCities: string[];
}

export const K_ANONYMITY_MIN = 3;

const CATEGORY_LABELS: Record<CaseCategory, string> = {
  false_complaint: 'False complaint',
  id_suspended: 'ID suspended',
  payment_withheld: 'Payment withheld',
  assault_threat: 'Assault / threat',
  other: 'Other dispute',
};

export function normalizeCityBucket(rawLocation?: string): string {
  const s = (rawLocation || '').toLowerCase();
  if (/pune|kothrud|hinjewadi|baner|wakad|hadapsar|viman/.test(s)) return 'Pune';
  if (/mumbai|thane|navi mumbai|andheri|bandra|dadar|kurla/.test(s)) return 'Mumbai';
  if (/bengaluru|bangalore|koramangala|indiranagar|whitefield|hsr/.test(s)) return 'Bengaluru';
  if (/delhi|noida|gurgaon|gurugram|ncr|dwarka|saket/.test(s)) return 'Delhi NCR';
  if (/hyderabad|secunderabad|gachibowli|hitech/.test(s)) return 'Hyderabad';
  if (/chennai|velachery|tambaram|adyar/.test(s)) return 'Chennai';
  if (/kolkata|salt lake|howrah/.test(s)) return 'Kolkata';
  if (!s.trim()) return 'Unspecified city';
  return 'Other metro';
}

export function normalizePlatformBucket(rawPlatform?: string): string {
  const s = (rawPlatform || '').toLowerCase();
  if (s.includes('swiggy') || s.includes('instamart')) return 'Swiggy';
  if (s.includes('zomato')) return 'Zomato';
  if (s.includes('blinkit')) return 'Blinkit';
  if (s.includes('zepto')) return 'Zepto';
  if (s.includes('uber')) return 'Uber';
  if (s.includes('ola')) return 'Ola';
  if (s.includes('rapido')) return 'Rapido';
  if (s.includes('porter')) return 'Porter';
  if (!s.trim()) return 'Other platform';
  return rawPlatform!.trim().slice(0, 32);
}

export function toWeekBucket(isoDate?: string): string {
  const parsed = isoDate ? Date.parse(isoDate) : NaN;
  const d = Number.isFinite(parsed) ? new Date(parsed) : new Date();
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function extractShortfallFromImpact(impact?: string): number {
  if (!impact) return 0;
  const match = impact.match(/(?:₹|rs\.?|inr)?\s*(\d{2,6}(?:\.\d{1,2})?)/i);
  if (!match) return 0;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 && n <= 200000 ? Math.round(n) : 0;
}

function median(values: number[]): number {
  const positive = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (positive.length === 0) return 0;
  const mid = Math.floor(positive.length / 2);
  return positive.length % 2 === 1
    ? positive[mid]
    : Math.round((positive[mid - 1] + positive[mid]) / 2);
}

/**
 * Pure privacy-safe collective anomaly aggregator enforcing k-anonymity (k >= 3).
 * Zero names, emails, order IDs, exact GPS, or free-text narratives enter or leave this function.
 */
export function computeCollectiveInsights(
  allSignals: CollectiveSignal[],
  filters?: { platform?: string; city?: string; includeBenchmark?: boolean }
): CollectiveInsightsResult {
  const includeBenchmark = filters?.includeBenchmark !== false;
  const baseSet = allSignals.filter((s) => includeBenchmark || s.sourceType === 'live');

  const availablePlatforms = Array.from(new Set(baseSet.map((s) => s.platform))).sort();
  const availableCities = Array.from(new Set(baseSet.map((s) => s.cityBucket))).sort();

  const filtered = baseSet.filter((s) => {
    if (filters?.platform && filters.platform !== 'all' && s.platform !== filters.platform) return false;
    if (filters?.city && filters.city !== 'all' && s.cityBucket !== filters.city) return false;
    return true;
  });

  const weekSet = Array.from(new Set(filtered.map((s) => s.weekBucket))).sort();
  const latestWeek = weekSet[weekSet.length - 1] || '';

  // Group into anonymized (platform, cityBucket, category) cohorts
  const groupMap = new Map<string, CollectiveSignal[]>();
  for (const s of filtered) {
    const key = `${s.platform}::${s.cityBucket}::${s.category}`;
    const list = groupMap.get(key) || [];
    list.push(s);
    groupMap.set(key, list);
  }

  let suppressedMicroClusters = 0;
  const clusters: CollectiveCluster[] = [];

  for (const [key, items] of groupMap.entries()) {
    if (items.length < K_ANONYMITY_MIN) {
      suppressedMicroClusters += 1;
      continue;
    }
    const sample = items[0];
    const countsByWeek = new Map<string, number>();
    for (const item of items) {
      countsByWeek.set(item.weekBucket, (countsByWeek.get(item.weekBucket) || 0) + 1);
    }
    const recentWeekCount = latestWeek ? countsByWeek.get(latestWeek) || 0 : items.length;
    const priorWeeks = weekSet.filter((w) => w !== latestWeek);
    const priorSum = priorWeeks.reduce((acc, w) => acc + (countsByWeek.get(w) || 0), 0);
    const baselineAvgWeekly = priorWeeks.length > 0 ? Math.round((priorSum / priorWeeks.length) * 10) / 10 : 1;
    const denom = Math.max(0.5, baselineAvgWeekly);
    const spikeRatio = Math.round((recentWeekCount / denom) * 10) / 10;
    const medShortfall = median(items.map((i) => i.shortfallInr));

    const severity: CollectiveCluster['severity'] =
      spikeRatio >= 2.0 && recentWeekCount >= 3
        ? 'spike'
        : spikeRatio >= 1.4 || medShortfall >= 350
          ? 'elevated'
          : 'baseline';

    const catLabel = CATEGORY_LABELS[sample.category] || sample.category;
    const summary =
      severity === 'spike'
        ? `${sample.platform} ${catLabel.toLowerCase()} reports in ${sample.cityBucket} spiked ${spikeRatio}× vs prior weekly baseline.`
        : severity === 'elevated'
          ? `Elevated ${sample.platform} ${catLabel.toLowerCase()} pattern across ${items.length} anonymized workers in ${sample.cityBucket}.`
          : `Steady baseline volume (${items.length} anonymized reports) for ${sample.platform} in ${sample.cityBucket}.`;

    clusters.push({
      key,
      platform: sample.platform,
      cityBucket: sample.cityBucket,
      category: sample.category,
      reportCount: items.length,
      liveCount: items.filter((i) => i.sourceType === 'live').length,
      benchmarkCount: items.filter((i) => i.sourceType === 'benchmark').length,
      recentWeekCount,
      baselineAvgWeekly,
      spikeRatio,
      medianShortfallInr: medShortfall,
      severity,
      summary,
    });
  }

  clusters.sort((a, b) => {
    const rank = { spike: 0, elevated: 1, baseline: 2 };
    return rank[a.severity] - rank[b.severity] || b.spikeRatio - a.spikeRatio || b.reportCount - a.reportCount;
  });

  const spikes = clusters.filter((c) => c.severity === 'spike');

  const aggregateBy = (getter: (s: CollectiveSignal) => string): CollectiveBreakdownRow[] => {
    const map = new Map<string, CollectiveSignal[]>();
    for (const s of filtered) {
      const k = getter(s);
      const list = map.get(k) || [];
      list.push(s);
      map.set(k, list);
    }
    return Array.from(map.entries())
      .map(([label, items]) => ({
        label,
        count: items.length,
        liveCount: items.filter((i) => i.sourceType === 'live').length,
        medianShortfallInr: median(items.map((i) => i.shortfallInr)),
      }))
      .filter((row) => row.count >= K_ANONYMITY_MIN)
      .sort((a, b) => b.count - a.count);
  };

  const weeklyMap = new Map<string, CollectiveSignal[]>();
  for (const s of filtered) {
    const list = weeklyMap.get(s.weekBucket) || [];
    list.push(s);
    weeklyMap.set(s.weekBucket, list);
  }
  const weeklyTrend: WeeklyTrendPoint[] = Array.from(weeklyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekBucket, items]) => ({
      weekBucket,
      count: items.length,
      liveCount: items.filter((i) => i.sourceType === 'live').length,
      totalShortfallInr: items.reduce((acc, i) => acc + i.shortfallInr, 0),
    }));

  return {
    kAnonymityMin: K_ANONYMITY_MIN,
    totalSignals: filtered.length,
    liveSignalsCount: filtered.filter((s) => s.sourceType === 'live').length,
    benchmarkSignalsCount: filtered.filter((s) => s.sourceType === 'benchmark').length,
    suppressedMicroClusters,
    clusters,
    spikes,
    byPlatform: aggregateBy((s) => s.platform),
    byCategory: aggregateBy((s) => CATEGORY_LABELS[s.category] || s.category),
    weeklyTrend,
    availablePlatforms,
    availableCities,
  };
}

export function matchCaseToClusters(
  platform: string | undefined,
  category: CaseCategory,
  clusters: CollectiveCluster[]
): CollectiveCluster[] {
  const normPlat = normalizePlatformBucket(platform);
  if (!platform) return [];
  return clusters.filter((c) => c.platform === normPlat && c.category === category);
}

/**
 * Generates clearly labeled anonymized regional benchmark cohorts so judges can
 * experience pattern-spike detection immediately without misrepresenting live submissions.
 */
export function buildBenchmarkCollectiveSignals(nowMs = Date.now()): CollectiveSignal[] {
  const dayMs = 24 * 60 * 60 * 1000;
  const w0 = toWeekBucket(new Date(nowMs).toISOString());
  const w1 = toWeekBucket(new Date(nowMs - 7 * dayMs).toISOString());
  const w2 = toWeekBucket(new Date(nowMs - 14 * dayMs).toISOString());
  const w3 = toWeekBucket(new Date(nowMs - 21 * dayMs).toISOString());

  const signals: CollectiveSignal[] = [];
  let seq = 1;
  const push = (
    platform: string,
    cityBucket: string,
    category: CaseCategory,
    weekBucket: string,
    shortfallInr: number,
    count: number
  ) => {
    for (let i = 0; i < count; i += 1) {
      signals.push({
        id: `bench-${seq++}`,
        platform,
        cityBucket,
        category,
        weekBucket,
        shortfallInr,
        sourceType: 'benchmark',
      });
    }
  };

  // Clear Swiggy Pune payout shortfall spike in current week (matches Judge Demo case!)
  push('Swiggy', 'Pune', 'payment_withheld', w3, 210, 1);
  push('Swiggy', 'Pune', 'payment_withheld', w2, 260, 2);
  push('Swiggy', 'Pune', 'payment_withheld', w1, 290, 1);
  push('Swiggy', 'Pune', 'payment_withheld', w0, 340, 6);

  // Zomato Bengaluru false-complaint / ID suspension spike
  push('Zomato', 'Bengaluru', 'id_suspended', w3, 0, 1);
  push('Zomato', 'Bengaluru', 'id_suspended', w2, 0, 1);
  push('Zomato', 'Bengaluru', 'id_suspended', w1, 0, 2);
  push('Zomato', 'Bengaluru', 'id_suspended', w0, 420, 5);

  // Blinkit Delhi NCR elevated payout deductions
  push('Blinkit', 'Delhi NCR', 'payment_withheld', w3, 180, 2);
  push('Blinkit', 'Delhi NCR', 'payment_withheld', w2, 220, 2);
  push('Blinkit', 'Delhi NCR', 'payment_withheld', w1, 310, 2);
  push('Blinkit', 'Delhi NCR', 'payment_withheld', w0, 380, 3);

  // Uber Mumbai steady baseline false complaints
  push('Uber', 'Mumbai', 'false_complaint', w3, 0, 2);
  push('Uber', 'Mumbai', 'false_complaint', w2, 0, 1);
  push('Uber', 'Mumbai', 'false_complaint', w1, 0, 2);
  push('Uber', 'Mumbai', 'false_complaint', w0, 0, 2);

  // Ola Hyderabad tiny micro-cluster (<3) to prove k-anonymity suppression works!
  push('Ola', 'Hyderabad', 'assault_threat', w0, 0, 2);

  return signals;
}
