export type EmergencyCategory =
  | 'emergency'
  | 'women_safety'
  | 'cyber_fraud'
  | 'legal_aid'
  | 'labour_consumer'
  | 'worker_support';

export interface EmergencyContactItem {
  id: string;
  name: string;
  number: string;
  telHref?: string;
  email?: string;
  category: EmergencyCategory;
  scope: 'national' | 'state_local';
  scopeNote: string;
  purpose: string;
  availability: string;
  officialSourceUrl: string;
  officialSourceLabel: string;
  lastVerified: string;
}

export const EMERGENCY_CATEGORY_LABELS: Record<EmergencyCategory | 'all', string> = {
  all: 'All contacts',
  emergency: 'Police & Medical',
  women_safety: 'Women’s Safety',
  cyber_fraud: 'Cyber Fraud',
  legal_aid: 'Free Legal Aid',
  labour_consumer: 'Labour & Consumer',
  worker_support: 'Gig-Worker Support',
};

export const VERIFIED_EMERGENCY_CONTACTS: EmergencyContactItem[] = [
  {
    id: 'erss-112',
    name: 'National Emergency Response (ERSS)',
    number: '112',
    telHref: 'tel:112',
    category: 'emergency',
    scope: 'national',
    scopeNote: 'Pan-India (ERSS participating states & UTs)',
    purpose: 'Single all-in-one emergency line connecting you to Police, Fire, and Ambulance services immediately.',
    availability: '24x7 · Toll-free',
    officialSourceUrl: 'https://112.gov.in/',
    officialSourceLabel: 'ERSS 112 Official Portal',
    lastVerified: '2026-12-25',
  },
  {
    id: 'police-100',
    name: 'Police Control Room',
    number: '100',
    telHref: 'tel:100',
    category: 'emergency',
    scope: 'national',
    scopeNote: 'Pan-India (routes to local district police control room)',
    purpose: 'Direct police helpline for assault, physical threats, robbery, intimidation, or urgent danger.',
    availability: '24x7 · Toll-free',
    officialSourceUrl: 'https://112.gov.in/',
    officialSourceLabel: 'MHA / ERSS Reference',
    lastVerified: '2026-12-25',
  },
  {
    id: 'ambulance-108',
    name: 'Emergency Medical & Ambulance',
    number: '108',
    telHref: 'tel:108',
    category: 'emergency',
    scope: 'state_local',
    scopeNote: 'Available across most Indian states (use 112 if unavailable locally)',
    purpose: 'Emergency medical ambulance dispatch for road accidents, injuries, and disaster response.',
    availability: '24x7 · Toll-free',
    officialSourceUrl: 'https://112.gov.in/',
    officialSourceLabel: 'ERSS / State EMS',
    lastVerified: '2026-12-25',
  },
  {
    id: 'women-181',
    name: 'Women Helpline (24x7 Support)',
    number: '181',
    telHref: 'tel:181',
    category: 'women_safety',
    scope: 'national',
    scopeNote: 'Pan-India national support system',
    purpose: '24x7 crisis support, counselling, rescue referral, and legal assistance for women facing violence or abuse.',
    availability: '24x7 · Toll-free',
    officialSourceUrl: 'https://wcd.gov.in/',
    officialSourceLabel: 'Ministry of Women & Child Dev.',
    lastVerified: '2026-12-25',
  },
  {
    id: 'women-police-1091',
    name: 'Women Police Distress Helpline',
    number: '1091',
    telHref: 'tel:1091',
    category: 'women_safety',
    scope: 'state_local',
    scopeNote: 'State/city police-run distress desk',
    purpose: 'Dedicated police helpline for women experiencing harassment, stalking, or street distress during shifts.',
    availability: '24x7 (state police routing)',
    officialSourceUrl: 'https://112.gov.in/',
    officialSourceLabel: 'Police / ERSS Reference',
    lastVerified: '2026-12-25',
  },
  {
    id: 'cyber-1930',
    name: 'National Cyber Crime Helpline',
    number: '1930',
    telHref: 'tel:1930',
    category: 'cyber_fraud',
    scope: 'national',
    scopeNote: 'Pan-India (I4C / Ministry of Home Affairs)',
    purpose: 'Immediate reporting for UPI scams, fake customer payment fraud, phishing links, and account takeover.',
    availability: '24x7 · Toll-free',
    officialSourceUrl: 'https://cybercrime.gov.in/',
    officialSourceLabel: 'National Cyber Crime Portal',
    lastVerified: '2026-12-25',
  },
  {
    id: 'nalsa-15100',
    name: 'NALSA Free Legal Aid Helpline',
    number: '15100',
    telHref: 'tel:15100',
    category: 'legal_aid',
    scope: 'national',
    scopeNote: 'Connects to State / District Legal Services (SLSA / DLSA)',
    purpose: 'Free legal information, legal aid application help, and panel advocate referrals across languages.',
    availability: 'Toll-free · Multilingual',
    officialSourceUrl: 'https://nalsa.gov.in/',
    officialSourceLabel: 'NALSA Official Website',
    lastVerified: '2026-12-25',
  },
  {
    id: 'nch-1915',
    name: 'National Consumer Helpline (NCH)',
    number: '1915',
    telHref: 'tel:1915',
    category: 'labour_consumer',
    scope: 'national',
    scopeNote: 'Pan-India (Dept. of Consumer Affairs)',
    purpose: 'Register official grievance tickets for service deficiencies and unresolved platform complaints.',
    availability: 'Daily helpline hours',
    officialSourceUrl: 'https://consumerhelpline.gov.in/',
    officialSourceLabel: 'Consumer Helpline Portal',
    lastVerified: '2026-12-25',
  },
  {
    id: 'samadhan-labour',
    name: 'SAMADHAN Labour Grievance Portal',
    number: '011-23354722',
    telHref: 'tel:01123354722',
    category: 'labour_consumer',
    scope: 'national',
    scopeNote: 'Ministry of Labour & Employment (online portal + admin line)',
    purpose: 'Official digital portal for registering and tracking workplace disputes, wage complaints, and conciliation.',
    availability: 'Online portal 24x7',
    officialSourceUrl: 'https://samadhan.labour.gov.in/',
    officialSourceLabel: 'SAMADHAN Official Portal',
    lastVerified: '2026-12-25',
  },
  {
    id: 'ifat-support-1',
    name: 'IFAT — Indian Federation of App-Based Transport Workers',
    number: '+91-9642424799',
    telHref: 'tel:+919642424799',
    email: 'connectifat@outlook.com',
    category: 'worker_support',
    scope: 'national',
    scopeNote: 'National federation (HQ Mumbai; Hyderabad administrative desk)',
    purpose: 'Independent trade union federation assisting app-based delivery partners and cab/auto drivers with collective support.',
    availability: 'Volunteer / union hours',
    officialSourceUrl: 'https://www.ifat.in/',
    officialSourceLabel: 'IFAT Official Site',
    lastVerified: '2026-12-25',
  },
  {
    id: 'ifat-support-2',
    name: 'IFAT Secondary Support Desk',
    number: '+91-9177624678',
    telHref: 'tel:+919177624678',
    email: 'ifatunion21@gmail.com',
    category: 'worker_support',
    scope: 'national',
    scopeNote: 'National union federation support line',
    purpose: 'Alternate worker-union helpline for gig delivery and mobility workers seeking peer guidance and representation.',
    availability: 'Volunteer / union hours',
    officialSourceUrl: 'https://www.ifat.in/',
    officialSourceLabel: 'IFAT Official Site',
    lastVerified: '2026-12-25',
  },
];
