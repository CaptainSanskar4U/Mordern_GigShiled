export interface PlatformOfficialSource {
  label: string;
  url: string;
}

export interface PlatformCatalogEntry {
  id: string;
  name: string;
  category: 'food_delivery' | 'quick_commerce' | 'mobility';
  officialSources: PlatformOfficialSource[];
  grievanceEmail?: string;
  allowedDomains: string[];
}

export interface PolicyDiffSummary {
  added: string[];
  removed: string[];
  modified: string[];
  affectedWorkerTypes: string[];
  whyItMatters: string;
  severity: 'high' | 'medium' | 'low';
}

export interface PolicySnapshot {
  id: string;
  platformId: string;
  fetchedAt: string;
  publishedDate: string;
  sourceUrl: string;
  sourceTitle: string;
  verificationStatus: 'confirmed' | 'unverified';
  summaryPlain: string;
  keyClauses: string[];
  diff: PolicyDiffSummary | null;
  comparisonLimitation?: string;
  provider: 'gemini' | 'official-baseline';
}

export interface PolicyAlert {
  id: string;
  platformId: string;
  platformName: string;
  title: string;
  summary: string;
  severity: 'high' | 'medium' | 'low';
  affectedWorkerTypes: string[];
  sourceUrl: string;
  publishedDate: string;
  verificationStatus: 'confirmed';
  createdAt: string;
  read: boolean;
}

export const PLATFORM_CATALOG: PlatformCatalogEntry[] = [
  {
    id: 'swiggy',
    name: 'Swiggy',
    category: 'food_delivery',
    officialSources: [
      { label: 'Terms & Conditions', url: 'https://www.swiggy.com/terms-and-conditions' },
      { label: 'Privacy Policy', url: 'https://www.swiggy.com/privacy-policy' },
    ],
    grievanceEmail: 'grievances@swiggy.in',
    allowedDomains: ['swiggy.com', 'swiggy.in'],
  },
  {
    id: 'zomato',
    name: 'Zomato',
    category: 'food_delivery',
    officialSources: [
      { label: 'Terms of Service', url: 'https://www.zomato.com/conditions' },
      { label: 'Privacy Policy', url: 'https://www.zomato.com/policies/privacy/' },
      { label: 'Contact & Grievance', url: 'https://www.zomato.com/contact' },
    ],
    grievanceEmail: 'grievance@zomato.com',
    allowedDomains: ['zomato.com', 'zmtcdn.com'],
  },
  {
    id: 'uber',
    name: 'Uber India',
    category: 'mobility',
    officialSources: [
      { label: 'India Terms of Use', url: 'https://www.uber.com/in/en/terms/' },
      { label: 'Support & Escalation', url: 'https://help.uber.com/' },
    ],
    grievanceEmail: 'grievanceredressaloffice@uber.com',
    allowedDomains: ['uber.com'],
  },
  {
    id: 'ola',
    name: 'Ola',
    category: 'mobility',
    officialSources: [
      { label: 'Terms of Use', url: 'https://www.olacabs.com/info/terms' },
      { label: 'Privacy Policy', url: 'https://www.olacabs.com/info/privacy' },
      { label: 'Ola Support', url: 'https://support.olacabs.com/' },
    ],
    allowedDomains: ['olacabs.com'],
  },
  {
    id: 'blinkit',
    name: 'Blinkit',
    category: 'quick_commerce',
    officialSources: [
      { label: 'Terms & Conditions', url: 'https://blinkit.com/terms' },
      { label: 'Privacy Policy', url: 'https://blinkit.com/privacy' },
      { label: 'BCPL Policies Hub', url: 'https://blinkit.com/resources/bcpl-policies' },
    ],
    grievanceEmail: 'grievance.officer@blinkit.com',
    allowedDomains: ['blinkit.com', 'grofers.com'],
  },
  {
    id: 'rapido',
    name: 'Rapido',
    category: 'mobility',
    officialSources: [{ label: 'Official Website', url: 'https://www.rapido.bike/' }],
    allowedDomains: ['rapido.bike'],
  },
  {
    id: 'zepto',
    name: 'Zepto',
    category: 'quick_commerce',
    officialSources: [{ label: 'Official Website', url: 'https://www.zeptonow.com/' }],
    allowedDomains: ['zeptonow.com', 'zepto.co.in'],
  },
];

export const OFFICIAL_GOV_DOMAINS = ['gov.in', 'nic.in', 'labour.gov.in', 'consumerhelpline.gov.in'];

export function isOfficialOrGovUrl(rawUrl: string, platformDomains: string[]): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const allAllowed = [...platformDomains, ...OFFICIAL_GOV_DOMAINS];
    return allAllowed.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function comparePolicyClauses(
  previousClauses: string[],
  latestClauses: string[],
  platformName: string
): PolicyDiffSummary {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const prevSet = new Set(previousClauses.map(norm));
  const nextSet = new Set(latestClauses.map(norm));

  const added = latestClauses.filter((c) => !prevSet.has(norm(c))).slice(0, 6);
  const removed = previousClauses.filter((c) => !nextSet.has(norm(c))).slice(0, 6);
  const modified: string[] = [];

  // Detect near-matches representing wording changes rather than brand new rules
  for (const addItem of [...added]) {
    const addTokens = new Set(norm(addItem).split(' ').filter((w) => w.length > 3));
    if (addTokens.size < 3) continue;
    for (const remItem of [...removed]) {
      const remTokens = new Set(norm(remItem).split(' ').filter((w) => w.length > 3));
      let overlap = 0;
      for (const tok of addTokens) if (remTokens.has(tok)) overlap += 1;
      const ratio = overlap / Math.max(1, Math.min(addTokens.size, remTokens.size));
      if (ratio >= 0.45) {
        modified.push(`Updated: "${addItem}" (previously: "${remItem}")`);
        break;
      }
    }
  }

  const combinedLower = [...added, ...removed, ...modified].join(' ').toLowerCase();
  const affectedWorkerTypes: string[] = [];
  if (/deliver|rider|courier|order|fleet/.test(combinedLower)) affectedWorkerTypes.push('Delivery partners');
  if (/driver|cab|ride|auto|captain|trip/.test(combinedLower)) affectedWorkerTypes.push('Ride / mobility drivers');
  if (/payout|incentive|penalty|deduct|fare|commission|earning/.test(combinedLower)) {
    affectedWorkerTypes.push('All earners on variable payouts');
  }
  if (affectedWorkerTypes.length === 0) affectedWorkerTypes.push(`All ${platformName} gig workers`);

  const hasHighImpact = /deactivat|suspend|terminat|penalty|deduct|payout|withhold|commission|insur|safety|grievance/.test(
    combinedLower
  );
  const severity: PolicyDiffSummary['severity'] = hasHighImpact
    ? 'high'
    : added.length + removed.length + modified.length > 0
      ? 'medium'
      : 'low';

  return {
    added,
    removed,
    modified,
    affectedWorkerTypes,
    whyItMatters:
      added.length + removed.length + modified.length > 0
        ? `Changes were detected between the previous recorded ${platformName} policy snapshot and the latest official update. Review payout, penalty, and escalation terms carefully before accepting new terms.`
        : `No material wording differences were detected between the recorded ${platformName} snapshots.`,
    severity,
  };
}

export function createInitialPolicySnapshots(): Record<string, PolicySnapshot[]> {
  const now = new Date().toISOString();
  const result: Record<string, PolicySnapshot[]> = {};
  for (const plat of PLATFORM_CATALOG) {
    result[plat.id] = [
      {
        id: `snap-base-${plat.id}`,
        platformId: plat.id,
        fetchedAt: now,
        publishedDate: 'Official portal reference (run live check for latest date)',
        sourceUrl: plat.officialSources[0].url,
        sourceTitle: `${plat.name} — ${plat.officialSources[0].label}`,
        verificationStatus: 'confirmed',
        summaryPlain: `Official ${plat.name} terms and grievance redressal links are verified and ready to monitor. Tap "Check official updates" to search live official publications and Indian labour/regulatory announcements for ${plat.name}.`,
        keyClauses: [
          `Official policy source: ${plat.officialSources[0].url}`,
          plat.grievanceEmail
            ? `Public grievance contact: ${plat.grievanceEmail}`
            : 'Escalation and support terms are published inside the official partner app and portal.',
          'Always verify payout rules, penalty clauses, and deactivation appeal deadlines inside your partner agreement.',
        ],
        diff: null,
        comparisonLimitation:
          'No earlier archived policy snapshot is stored yet. Run a live check now to capture a dated baseline and track future changes accurately.',
        provider: 'official-baseline',
      },
    ];
  }
  return result;
}
