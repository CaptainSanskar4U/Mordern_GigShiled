import { detectUrgentDanger } from './case-logic';
import { EVIDENCE_CATEGORY_LABELS, formatFileSize, type EvidenceCategory } from './evidence-logic';
import type { CaseCategory } from './validators';

export interface IntakeExtractedFacts {
  category: CaseCategory;
  title?: string;
  platform?: string;
  incidentDate?: string;
  incidentTime?: string;
  location?: string;
  orderOrTripId?: string;
  impact?: string;
  summary: string;
  urgentDanger: boolean;
}

export interface IntakeMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: string;
}

export interface AssignedAgent {
  id: string;
  name: string;
  specialty: string;
  badge: string;
  mission: string;
  assignedAt: string;
}

export interface EvidenceReviewItem {
  evidenceId: string;
  fileName: string;
  category: EvidenceCategory;
  strength: 'strong' | 'supporting' | 'needs_context';
  interpretation: string;
  howToUse: string;
}

export interface CaseRiskItem {
  title: string;
  severity: 'high' | 'medium' | 'low';
  explanation: string;
}

export interface GuidanceItem {
  action: string;
  why: string;
}

export interface ActionPlanStep {
  id: string;
  stepNum: number;
  title: string;
  detail: string;
  priority: 'now' | 'soon' | 'later';
  done: boolean;
  completedAt?: string;
}

export interface YoutubeVideoRecommendation {
  title: string;
  channel?: string;
  url: string;
  reason: string;
  isDirectVideo: boolean;
}

export interface CaseAnalysis {
  executiveSummary: string;
  plainSummary: string;
  evidenceReview: EvidenceReviewItem[];
  keyFacts: Array<{ label: string; value: string; certainty: 'verified' | 'you_said' | 'ai_reading' }>;
  missingInfo: string[];
  risks: CaseRiskItem[];
  doList: GuidanceItem[];
  avoidList: GuidanceItem[];
  actionPlan: ActionPlanStep[];
  youtubeVideos?: YoutubeVideoRecommendation[];
  analyzedAt: string;
  analysisVersion: number;
  provider: 'gemini' | 'local-demo';
  evidenceCountAtAnalysis: number;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  suggestReanalyze?: boolean;
  at: string;
}

const SPECIALIST_BY_CATEGORY: Record<CaseCategory, Omit<AssignedAgent, 'assignedAt'>> = {
  false_complaint: {
    id: 'agent-dispute',
    name: 'Dispute & Fairness Specialist',
    specialty: 'False complaints & account flags',
    badge: 'Dispute Specialist',
    mission:
      'Focuses on reconstructing handoff proof, spotting contradictions in allegations, preserving appeal deadlines, and drafting calm factual rebuttals.',
  },
  id_suspended: {
    id: 'agent-reinstatement',
    name: 'Account Reinstatement Specialist',
    specialty: 'ID blocks & deactivation appeals',
    badge: 'Reinstatement Specialist',
    mission:
      'Helps demand a written reason, verify notice timelines, assemble supporting records, and prepare a clear reinstatement appeal.',
  },
  payment_withheld: {
    id: 'agent-payout',
    name: 'Earnings & Payout Specialist',
    specialty: 'Withheld pay, deductions & penalties',
    badge: 'Payout Specialist',
    mission:
      'Reconciles completed trips against deductions, flags missing ledger items, and structures a clear written payout inquiry.',
  },
  assault_threat: {
    id: 'agent-safety',
    name: 'Safety & Response Specialist',
    specialty: 'Threats, assault & urgent protection',
    badge: 'Safety Specialist',
    mission:
      'Prioritises immediate personal safety, emergency records, medical documentation, and safe official reporting without confrontation.',
  },
  other: {
    id: 'agent-general',
    name: 'Case Strategy Specialist',
    specialty: 'Structured incident analysis & guidance',
    badge: 'Case Specialist',
    mission:
      'Organises facts chronologically, evaluates your uploaded evidence, highlights risks and gaps, and guides your next safe steps.',
  },
};

export function assignSpecialistAgent(category: CaseCategory, nowIso = new Date().toISOString()): AssignedAgent {
  const base = SPECIALIST_BY_CATEGORY[category] || SPECIALIST_BY_CATEGORY.other;
  return { ...base, assignedAt: nowIso };
}

export function extractFactsFromText(
  text: string,
  prev?: Partial<IntakeExtractedFacts>
): IntakeExtractedFacts {
  const lower = text.toLowerCase();
  const urgent = Boolean(prev?.urgentDanger) || detectUrgentDanger(text);

  let category: CaseCategory = prev?.category || 'other';
  if (urgent) category = 'assault_threat';
  else if (category === 'other' || /suspend|block|deactivat|id band|आयडी बंद/.test(lower)) {
    if (/suspend|block|deactivat|id band|आयडी बंद|account closed|terminat/.test(lower)) {
      category = 'id_suspended';
    } else if (/pay|payout|withheld|deduct|penalty|unpaid|salary|money|पैसा|पेमेंट|पैसे|रुपये/.test(lower)) {
      category = 'payment_withheld';
    } else if (/false|fake|missing|complaint|accused|wrongly|jhoot|झूठ|खोटी/.test(lower)) {
      category = 'false_complaint';
    }
  }

  const platformMatch = text.match(
    /\b(zomato|swiggy|uber|ola|rapido|blinkit|zepto|instamart|porter|dunzo|amazon|flipkart|bigbasket|urban company|shadowfax|demo food app|food app|delivery app|ride app|cab app)\b/i
  );
  const dateMatch = text.match(
    /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*(?:\s+\d{4})?|yesterday|today|this morning|last night|last week|कल|आज)\b/i
  );
  const timeMatch = text.match(/\b(\d{1,2}:\d{2}\s*(?:am|pm)?|\d{1,2}\s*(?:am|pm)|morning|afternoon|evening|night)\b/i);
  const orderMatch = text.match(
    /\b(?:order|trip|ride|ticket|ref|reference|complaint|id)\s*(?:#|no\.?|number|:)?\s*([a-z]{0,4}-?\d[a-z0-9-]{2,15})\b/i
  );
  const locMatch = text.match(/(?:\bin\s+|\bat\s+|\bnear\s+)([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2})/);
  const impactMatch = text.match(
    /((?:₹|rs\.?|inr)\s?[\d,]+|blocked from working|lost\s+[^.,;]+|cannot log ?in|account (?:blocked|suspended)|no payout|unpaid\s+[^.,;]+)/i
  );

  const combinedSummary = prev?.summary
    ? `${prev.summary} ${text.trim()}`.trim().slice(0, 2000)
    : text.trim().slice(0, 2000);

  return {
    category,
    title: prev?.title,
    platform: prev?.platform || platformMatch?.[1],
    incidentDate: prev?.incidentDate || dateMatch?.[1],
    incidentTime: prev?.incidentTime || timeMatch?.[1],
    location: prev?.location || locMatch?.[1],
    orderOrTripId: prev?.orderOrTripId || orderMatch?.[1],
    impact: prev?.impact || impactMatch?.[1],
    summary: combinedSummary,
    urgentDanger: urgent,
  };
}

export function getMissingIntakeFields(facts: IntakeExtractedFacts): string[] {
  const missing: string[] = [];
  if (facts.summary.trim().length < 25) missing.push('what_happened');
  if (!facts.platform) missing.push('platform');
  if (!facts.incidentDate) missing.push('date');
  if (!facts.location && !facts.orderOrTripId) missing.push('context');
  if (!facts.impact) missing.push('impact');
  return missing;
}

export function calculateIntakeCompleteness(facts: IntakeExtractedFacts): number {
  let score = 0;
  if (facts.summary.trim().length >= 25) score += 25;
  else if (facts.summary.trim().length >= 8) score += 12;
  if (facts.category !== 'other') score += 15;
  if (facts.platform) score += 20;
  if (facts.incidentDate) score += 15;
  if (facts.location || facts.orderOrTripId) score += 10;
  if (facts.impact) score += 15;
  return Math.min(100, score);
}

export interface IntakeTurnResponse {
  assistantReply: string;
  extracted: IntakeExtractedFacts;
  missingFields: string[];
  completeness: number;
  readyForEvidence: boolean;
  suggestedReplies: string[];
  provider: 'gemini' | 'local-demo';
}

export function runDeterministicIntakeTurn(
  userMessage: string,
  currentFacts: Partial<IntakeExtractedFacts> | undefined,
  turnCount: number
): IntakeTurnResponse {
  const extracted = extractFactsFromText(userMessage, currentFacts);
  const missingFields = getMissingIntakeFields(extracted);
  const completeness = calculateIntakeCompleteness(extracted);

  if (extracted.urgentDanger) {
    return {
      assistantReply:
        'Your safety comes first. If you are in immediate danger right now, please call 112 or tap the red Open SOS button immediately. Once you are in a safe place, share when this happened and whether anyone witnessed it—or move directly to upload any photos or records you already have.',
      extracted,
      missingFields,
      completeness,
      readyForEvidence: true,
      suggestedReplies: ['I am safe now', 'Move to upload evidence'],
      provider: 'local-demo',
    };
  }

  let assistantReply = '';
  let suggestedReplies: string[] = [];

  if (missingFields.includes('what_happened')) {
    assistantReply =
      'I’m here to help you organise this step by step. Could you tell me in a bit more detail what happened from start to finish?';
    suggestedReplies = [
      'A customer filed a false complaint against me',
      'My account ID was suspended without warning',
      'My payout or incentive was deducted unfairly',
    ];
  } else if (missingFields.includes('platform')) {
    assistantReply =
      'Thank you for explaining that. Which platform or app were you working on when this happened (for example, Swiggy, Zomato, Uber, Ola, or another company)?';
    suggestedReplies = ['Swiggy / Zomato', 'Uber / Ola / Rapido', 'Demo Food App'];
  } else if (missingFields.includes('date')) {
    assistantReply =
      'Got it. When did this happen? Even an approximate date and time (like “yesterday at 9:10 AM”) helps keep the timeline clear.';
    suggestedReplies = ['Today morning', 'Yesterday evening', 'Last week'];
  } else if (missingFields.includes('impact') && turnCount < 5) {
    assistantReply =
      'How has this affected you so far? For example, is your ID blocked from working, was a specific amount deducted, or did you receive a formal notice?';
    suggestedReplies = [
      'My ID is blocked from working',
      '₹1,500 was deducted from my payout',
      'I got a warning notice on the app',
    ];
  } else if (missingFields.includes('context') && turnCount < 5) {
    assistantReply =
      'Last quick detail: do you have the order/trip ID or the city/area where this took place? If you don’t remember it, that’s completely fine.';
    suggestedReplies = ['I have the order/trip ID', 'I don’t remember the exact ID', 'Ready to upload evidence'];
  } else {
    assistantReply =
      'Thank you — I now have a clear picture of what happened. Next, please upload any evidence you have (videos, audio recordings, screenshots, images, PDFs, written records, or anything else). Sharing evidence is optional, and once you submit, I’ll create your case and assign a specialised AI Case Agent to analyse everything and guide your next steps.';
    suggestedReplies = [];
  }

  const readyForEvidence =
    missingFields.length === 0 ||
    completeness >= 75 ||
    (turnCount >= 4 && extracted.summary.trim().length >= 25);

  return {
    assistantReply,
    extracted,
    missingFields,
    completeness,
    readyForEvidence,
    suggestedReplies,
    provider: 'local-demo',
  };
}

export interface AnalysisEvidenceInput {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  evidenceCategory: EvidenceCategory;
  notes?: string;
  textSnippet?: string;
}

export function buildPlainIncidentExplanation(input: {
  category: CaseCategory;
  summary: string;
  platform?: string;
  incidentDate?: string;
  incidentTime?: string;
  location?: string;
  orderOrTripId?: string;
  impact?: string;
  evidenceCount: number;
}): string {
  const whoPlatform = input.platform ? `while working with ${input.platform}` : 'during your gig work';
  const when = input.incidentDate
    ? ` on ${input.incidentDate}${input.incidentTime ? ` around ${input.incidentTime}` : ''}`
    : '';
  const where = input.location ? ` in ${input.location}` : '';
  const ref = input.orderOrTripId ? ` (order/trip #${input.orderOrTripId})` : '';

  const categoryPlain: Record<CaseCategory, string> = {
    false_complaint: 'you reported facing an unfair or false complaint',
    id_suspended: 'you reported that your work ID or account was blocked or suspended',
    payment_withheld: 'you reported that part of your earnings, payout, or incentive was withheld or deducted',
    assault_threat: 'you reported facing a threat, harassment, or safety incident',
    other: 'you reported a workplace incident that needs a clear record',
  };

  const impactLine = input.impact
    ? ` Right now, the main effect on you is: ${input.impact}.`
    : ' Keeping everything written down protects your side of the story.';

  const proofLine =
    input.evidenceCount > 0
      ? ` You have already saved ${input.evidenceCount} supporting file${input.evidenceCount === 1 ? '' : 's'}, which helps back up your timeline.`
      : ' Adding screenshots, messages, receipts, or recordings later will make your complaint much easier to review.';

  return `In simple terms, ${categoryPlain[input.category] || categoryPlain.other} ${whoPlatform}${when}${where}${ref}.${impactLine}${proofLine}`;
}

export function isVerifiedYoutubeVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id);
    }
    if (host === 'youtube.com') {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') || '';
        return /^[a-zA-Z0-9_-]{11}$/.test(v);
      }
      const shortMatch = parsed.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
      return Boolean(shortMatch);
    }
    return false;
  } catch {
    return false;
  }
}

export function normalizeYoutubeVideoUrl(rawUrl: string): string | null {
  if (!isVerifiedYoutubeVideoUrl(rawUrl)) return null;
  const parsed = new URL(rawUrl.trim());
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    return `https://www.youtube.com/watch?v=${id}`;
  }
  if (parsed.pathname === '/watch') {
    const v = parsed.searchParams.get('v') || '';
    return `https://www.youtube.com/watch?v=${v}`;
  }
  const shortMatch = parsed.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{11})/);
  if (shortMatch) {
    return `https://www.youtube.com/watch?v=${shortMatch[1]}`;
  }
  return null;
}

export function buildYoutubeSearchRecommendations(input: {
  category: CaseCategory;
  platform?: string;
  location?: string;
}): YoutubeVideoRecommendation[] {
  const plat = (input.platform || '').trim();
  const isGenericPlatform = !plat || /sample|demo|other/i.test(plat);
  const platLabel = isGenericPlatform ? 'delivery gig app' : plat;
  const makeSearchUrl = (q: string) =>
    `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;

  const categoryQueries: Record<CaseCategory, YoutubeVideoRecommendation[]> = {
    false_complaint: [
      {
        title: `How to appeal a false customer complaint on ${platLabel}`,
        channel: 'YouTube Search',
        url: makeSearchUrl(`how to appeal false customer complaint ${platLabel} india step by step`),
        reason: `Walks through writing a calm, factual response to dispute unfair ratings or complaints on ${platLabel}.`,
        isDirectVideo: false,
      },
      {
        title: 'How to escalate unresolved complaints to the Grievance Officer (India)',
        channel: 'YouTube Search',
        url: makeSearchUrl('how to file grievance officer complaint online india consumer helpline NCH'),
        reason: 'Explains how to file a formal ticket and save your complaint number if app support ignores you.',
        isDirectVideo: false,
      },
    ],
    id_suspended: [
      {
        title: `How to reactivate a suspended or blocked ${platLabel} partner ID`,
        channel: 'YouTube Search',
        url: makeSearchUrl(`how to reactivate suspended blocked ${platLabel} partner id india`),
        reason: `Shows the exact in-app appeal flow, email wording, and hub visit steps used to request ID reinstatement.`,
        isDirectVideo: false,
      },
      {
        title: 'How to file a written appeal email for gig worker ID deactivation',
        channel: 'YouTube Search',
        url: makeSearchUrl('gig worker account deactivated appeal email complaint process india'),
        reason: 'Covers what dates, order IDs, and screenshots to attach so reviewers understand your case clearly.',
        isDirectVideo: false,
      },
    ],
    payment_withheld: [
      {
        title: `How to complain about withheld payout or penalty on ${platLabel}`,
        channel: 'YouTube Search',
        url: makeSearchUrl(`${platLabel} payout withheld deduction complaint process india`),
        reason: `Guides you on raising a payout discrepancy ticket and asking for an itemised deduction breakdown.`,
        isDirectVideo: false,
      },
      {
        title: 'How to file a labour or unpaid wages complaint online in India (Samadhan)',
        channel: 'YouTube Search',
        url: makeSearchUrl('how to file unpaid salary wages complaint online india samadhan portal'),
        reason: 'Explains free official channels when repeated app support tickets do not resolve withheld earnings.',
        isDirectVideo: false,
      },
    ],
    assault_threat: [
      {
        title: 'How to file a police complaint / e-FIR safely in India',
        channel: 'YouTube Search',
        url: makeSearchUrl('how to file online police complaint e-FIR india step by step'),
        reason: 'Explains how to report threats or assault through official police portals and keep your acknowledgment slip.',
        isDirectVideo: false,
      },
      {
        title: 'How to preserve call logs, CCTV, and medical proof for a complaint',
        channel: 'YouTube Search',
        url: makeSearchUrl('how to save evidence screenshots medical report police complaint india'),
        reason: 'Shows how to keep original timestamps and records intact before visiting a station or legal aid desk.',
        isDirectVideo: false,
      },
    ],
    other: [
      {
        title: `How to raise a formal complaint with ${platLabel} support`,
        channel: 'YouTube Search',
        url: makeSearchUrl(`how to raise formal complaint ${platLabel} grievance india`),
        reason: 'Step-by-step walkthrough of raising a tracked complaint and getting a written ticket ID.',
        isDirectVideo: false,
      },
      {
        title: 'How to file a complaint on National Consumer Helpline (1915) / e-Jagriti',
        channel: 'YouTube Search',
        url: makeSearchUrl('how to file complaint national consumer helpline 1915 online india'),
        reason: 'Useful official escalation guide if direct support replies are slow or unsatisfactory.',
        isDirectVideo: false,
      },
    ],
  };

  const sharedTips: YoutubeVideoRecommendation[] = [
    {
      title: 'How to organize screenshots, chats & PDFs to file a strong complaint',
      channel: 'YouTube Search',
      url: makeSearchUrl('how to prepare evidence screenshots pdf file complaint properly india'),
      reason: 'Helps you arrange dates, order IDs, and proof in the order reviewers expect to read them.',
      isDirectVideo: false,
    },
    {
      title: 'How to get free legal aid guidance in India (NALSA / DLSA 15100)',
      channel: 'YouTube Search',
      url: makeSearchUrl('how to get free legal aid NALSA 15100 india online'),
      reason: 'Shows how to contact free government legal aid if your issue needs formal legal assistance.',
      isDirectVideo: false,
    },
  ];

  return [...(categoryQueries[input.category] || categoryQueries.other), ...sharedTips].slice(0, 4);
}

export function extractVerifiedYoutubeVideos(
  groundedSources: Array<{ url: string; title?: string; reason?: string }>,
  fallback: YoutubeVideoRecommendation[],
  maxItems = 4
): YoutubeVideoRecommendation[] {
  const seen = new Set<string>();
  const verified: YoutubeVideoRecommendation[] = [];

  for (const src of groundedSources) {
    if (!src?.url) continue;
    const normalized = normalizeYoutubeVideoUrl(src.url);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    verified.push({
      title: (src.title || 'Helpful YouTube guide').replace(/\s*-\s*YouTube$/i, '').trim() || 'Helpful YouTube guide',
      channel: 'YouTube',
      url: normalized,
      reason: src.reason?.trim() || 'Found by reviewing your case details and complaint category.',
      isDirectVideo: true,
    });
    if (verified.length >= maxItems) break;
  }

  if (verified.length >= 2) {
    return verified;
  }

  const combined = [...verified];
  for (const fb of fallback) {
    if (combined.length >= maxItems) break;
    if (!seen.has(fb.url)) {
      seen.add(fb.url);
      combined.push(fb);
    }
  }
  return combined;
}

export function buildDeterministicCaseAnalysis(input: {
  caseCode: string;
  title: string;
  category: CaseCategory;
  summary: string;
  incidentDate?: string;
  incidentTime?: string;
  location?: string;
  platform?: string;
  orderOrTripId?: string;
  impact?: string;
  urgentDanger: boolean;
  evidence: AnalysisEvidenceInput[];
  agent: AssignedAgent;
  previousSteps?: ActionPlanStep[];
  analysisVersion?: number;
}): CaseAnalysis {
  const nowIso = new Date().toISOString();
  const prevDone = new Map((input.previousSteps || []).map((s) => [s.id, s]));

  const evidenceReview: EvidenceReviewItem[] = input.evidence.map((ev) => {
    const catLabel = EVIDENCE_CATEGORY_LABELS[ev.evidenceCategory] || 'Supporting file';
    const noteCtx = ev.notes ? ` Your note says: “${ev.notes}”.` : '';
    const textCtx = ev.textSnippet
      ? ` Text preview detected (${ev.textSnippet.slice(0, 120).replace(/\s+/g, ' ')}…).`
      : '';

    let strength: EvidenceReviewItem['strength'] = 'supporting';
    let howToUse = 'Include as supporting context when explaining the timeline.';

    if (ev.evidenceCategory === 'screenshot' || ev.evidenceCategory === 'contract') {
      strength = 'strong';
      howToUse = 'Cite this item directly in your written grievance or appeal to corroborate exact wording and timestamps.';
    } else if (ev.evidenceCategory === 'video' || ev.evidenceCategory === 'audio') {
      strength = 'strong';
      howToUse = 'Preserve the unedited original file and reference the key timestamp moment in your summary.';
    } else if (ev.evidenceCategory === 'document') {
      strength = 'strong';
      howToUse = 'Attach this copy to substantiate dates, amounts, notices, or deductions.';
    } else if (ev.evidenceCategory === 'other') {
      strength = 'needs_context';
      howToUse = 'Add a short note explaining how this file connects to the incident before sharing externally.';
    }

    return {
      evidenceId: ev.id,
      fileName: ev.fileName,
      category: ev.evidenceCategory,
      strength,
      interpretation: `${catLabel} (${formatFileSize(ev.sizeBytes)}) safely attached with integrity hash.${noteCtx}${textCtx}`,
      howToUse,
    };
  });

  const keyFacts: CaseAnalysis['keyFacts'] = [
    { label: 'Case reference', value: input.caseCode, certainty: 'verified' },
    { label: 'Assigned specialist', value: input.agent.name, certainty: 'verified' },
    { label: 'Incident summary', value: input.summary, certainty: 'you_said' },
  ];
  if (input.platform) keyFacts.push({ label: 'Platform / company', value: input.platform, certainty: 'you_said' });
  if (input.incidentDate) {
    keyFacts.push({
      label: 'Date & time',
      value: `${input.incidentDate}${input.incidentTime ? ` at ${input.incidentTime}` : ''}`,
      certainty: 'you_said',
    });
  }
  if (input.location) keyFacts.push({ label: 'Location', value: input.location, certainty: 'you_said' });
  if (input.orderOrTripId) keyFacts.push({ label: 'Order / trip reference', value: input.orderOrTripId, certainty: 'you_said' });
  if (input.impact) keyFacts.push({ label: 'Reported impact', value: input.impact, certainty: 'you_said' });

  const missingInfo: string[] = [];
  if (!input.incidentDate) missingInfo.push('Exact date and approximate time of the incident.');
  if (!input.platform) missingInfo.push('Official platform or company name involved.');
  if (!input.orderOrTripId) missingInfo.push('Specific order ID, trip ID, or support ticket number (if applicable).');
  if (input.evidence.length === 0) {
    missingInfo.push('No supporting files are attached yet—adding screenshots, notices, audio, or receipts will noticeably strengthen your case.');
  } else {
    const hasScreenshotOrDoc = input.evidence.some(
      (e) => e.evidenceCategory === 'screenshot' || e.evidenceCategory === 'document' || e.evidenceCategory === 'contract'
    );
    if (!hasScreenshotOrDoc) {
      missingInfo.push('Written notice screenshot or official payout/status record from inside the app.');
    }
  }

  const risks: CaseRiskItem[] = [];
  if (input.urgentDanger || input.category === 'assault_threat') {
    risks.push({
      title: 'Immediate personal safety risk',
      severity: 'high',
      explanation: 'Any threat, assault, or intimidation should be handled through official emergency channels (112) rather than confronting the other party.',
    });
  }
  if (input.category === 'id_suspended' || input.category === 'false_complaint') {
    risks.push({
      title: 'Appeal window could expire',
      severity: 'high',
      explanation: 'Platforms often limit appeal windows (sometimes 3–7 days). Waiting too long or sending emotional replies without proof can reduce your chances.',
    });
  }
  if (input.evidence.length === 0) {
    risks.push({
      title: 'Unverified timeline without proof',
      severity: 'medium',
      explanation: 'Accounts rely on written records. Capturing app screenshots before they disappear protects your version of events.',
    });
  }
  risks.push({
    title: 'Over-sharing private personal details',
    severity: 'low',
    explanation: 'Unredacted phone numbers, home addresses, or ID documents should only be shared when officially required and after your own review.',
  });

  const doList: GuidanceItem[] =
    input.category === 'assault_threat'
      ? [
          { action: 'Ensure you are physically safe and dial 112 if danger continues.', why: 'Personal safety always takes priority over app records or payouts.' },
          { action: 'Save any photos, medical slips, call logs, or witness contacts immediately.', why: 'Early documentation is far harder to dispute later.' },
          { action: 'Write down exact times, location, and events while fresh in memory.', why: 'Consistent timelines help police or legal aid review your matter faster.' },
        ]
      : input.category === 'payment_withheld'
        ? [
            { action: 'Download or screenshot the weekly payout ledger and deduction message.', why: 'Written numbers establish the exact shortfall you are questioning.' },
            { action: 'Send a calm, concise written request asking for an itemised breakdown.', why: 'Forces a documented reply instead of generic automated responses.' },
            { action: 'Keep every ticket ID and response screenshot in this case file.', why: 'Creates a verifiable trail if you need to escalate or consult legal aid.' },
          ]
        : [
            { action: 'Save screenshots of the notice, completed trip/order screen, and any related chats.', why: 'App history can vanish or reset after account restrictions.' },
            { action: 'Request the specific written reason and appeal deadline through the official channel.', why: 'You can only answer an allegation effectively once you know what was claimed.' },
            { action: 'Keep all communication factual, polite, and tied to your attached proof.', why: 'Calm, structured appeals are easier for reviewers to uphold.' },
          ];

  const avoidList: GuidanceItem[] = [
    { action: 'Do not confront customers, merchants, or supervisors aggressively or threaten them online.', why: 'Heated messages or posts can be used against your account or create legal risk.' },
    { action: 'Do not edit, crop out timestamps, or alter original evidence files.', why: 'Keep originals intact (and save redacted copies separately) so integrity hashes stay trustworthy.' },
    { action: 'Do not share your app password, verification codes, or banking PIN with anyone claiming to help.', why: 'No genuine support team or tool needs your password or private codes to review a case.' },
    { action: 'Do not delay recording your official ticket or reference number once you contact support.', why: 'Without a reference ID, it is much harder to prove you responded within the deadline.' },
  ];

  const rawSteps: Array<Omit<ActionPlanStep, 'done' | 'completedAt'>> = [
    {
      id: 'step-1',
      stepNum: 1,
      title: input.urgentDanger ? 'Confirm personal safety & call 112 if needed' : 'Review & confirm all extracted facts',
      detail: input.urgentDanger
        ? 'If any threat remains active, use SOS / 112 immediately and move to a safe public place.'
        : 'Check the Key Facts and Executive Summary above to ensure dates, platform name, and incident details match what happened.',
      priority: 'now',
    },
    {
      id: 'step-2',
      stepNum: 2,
      title: input.evidence.length > 0 ? 'Verify attached evidence & fill missing gaps' : 'Upload key screenshots or records',
      detail:
        input.evidence.length > 0
          ? `You have ${input.evidence.length} file(s) attached. Check the Missing Information list above and add anything else inside Evidence Vault.`
          : 'Open the Evidence Vault tab to attach notice screenshots, order IDs, audio/video clips, PDFs, text messages, or payout slips.',
      priority: 'now',
    },
    {
      id: 'step-3',
      stepNum: 3,
      title: 'Protect private details before sharing externally',
      detail: 'Keep unedited originals safely in your vault, and redact third-party phone numbers or unrelated IDs on any copy you send outward.',
      priority: 'soon',
    },
    {
      id: 'step-4',
      stepNum: 4,
      title: 'Prepare a calm, factual written statement',
      detail: 'Ask your AI Case Agent below to help structure a short, clear message citing exact dates, references, and attached evidence.',
      priority: 'soon',
    },
    {
      id: 'step-5',
      stepNum: 5,
      title: 'Submit through the official channel & save proof',
      detail: 'Send your message yourself through the platform’s official help portal or email, then screenshot the confirmation and ticket number.',
      priority: 'later',
    },
    {
      id: 'step-6',
      stepNum: 6,
      title: 'Upload replies & update your AI Case Agent',
      detail: 'Add any reply screenshots to Evidence Vault, tell your agent what happened, and run Re-analyse to keep your plan current.',
      priority: 'later',
    },
  ];

  const actionPlan: ActionPlanStep[] = rawSteps.map((s) => {
    const existing = prevDone.get(s.id);
    return {
      ...s,
      done: Boolean(existing?.done),
      completedAt: existing?.completedAt,
    };
  });

  const executiveSummary =
    input.evidence.length > 0
      ? `As your ${input.agent.name}, I reviewed ${input.caseCode}${input.platform ? ` regarding ${input.platform}` : ''} along with ${input.evidence.length} uploaded evidence file${input.evidence.length === 1 ? '' : 's'}. You have a structured starting record—follow the priority steps below to address ${missingInfo.length > 0 ? 'the remaining gaps' : 'your formal appeal'} calmly and safely.`
      : `As your ${input.agent.name}, I reviewed ${input.caseCode}${input.platform ? ` regarding ${input.platform}` : ''}. No evidence files are attached yet, so your strongest immediate move is collecting and uploading screenshots, notices, or records before submitting your appeal.`;

  const plainSummary = buildPlainIncidentExplanation({
    category: input.category,
    summary: input.summary,
    platform: input.platform,
    incidentDate: input.incidentDate,
    incidentTime: input.incidentTime,
    location: input.location,
    orderOrTripId: input.orderOrTripId,
    impact: input.impact,
    evidenceCount: input.evidence.length,
  });

  const youtubeVideos = buildYoutubeSearchRecommendations({
    category: input.category,
    platform: input.platform,
    location: input.location,
  });

  return {
    executiveSummary,
    plainSummary,
    evidenceReview,
    keyFacts,
    missingInfo,
    risks,
    doList,
    avoidList,
    actionPlan,
    youtubeVideos,
    analyzedAt: nowIso,
    analysisVersion: input.analysisVersion ?? 1,
    provider: 'local-demo',
    evidenceCountAtAnalysis: input.evidence.length,
  };
}

export function buildDeterministicAgentReply(input: {
  message: string;
  agent: AssignedAgent;
  caseCode: string;
  platform?: string;
  evidenceCount: number;
  analysis?: CaseAnalysis;
}): { reply: string; suggestReanalyze: boolean } {
  const lower = input.message.toLowerCase();
  const pendingSteps = (input.analysis?.actionPlan || []).filter((s) => !s.done);
  const nextStep = pendingSteps[0];

  if (detectUrgentDanger(input.message)) {
    return {
      reply:
        'Please pause everything and prioritise your physical safety. If you are threatened or hurt right now, dial 112 or tap the red SOS button immediately. Only return to this case file once you are completely safe.',
      suggestReanalyze: true,
    };
  }

  if (/upload|added|new file|attached|screenshot|video|audio|pdf|evidence/.test(lower)) {
    return {
      reply: `Great move keeping your records together. You currently have ${input.evidenceCount} file${input.evidenceCount === 1 ? '' : 's'} attached to ${input.caseCode}. Click “Re-analyse case” above so I can review the updated evidence list and adjust your action plan.`,
      suggestReanalyze: true,
    };
  }

  if (/reply|responded|rejected|denied|no answer|escalat/.test(lower)) {
    return {
      reply: `Thank you for the update on ${input.caseCode}. Upload a screenshot of the reply inside Evidence Vault and note the exact date. Avoid sending an immediate emotional response—let's keep everything factual and consider free legal aid or formal grievance escalation if the response lacks written reasons.`,
      suggestReanalyze: true,
    };
  }

  if (/next|what should i do|help|step|plan|now/.test(lower)) {
    if (nextStep) {
      return {
        reply: `Right now, focus on Step ${nextStep.stepNum}: **${nextStep.title}**. ${nextStep.detail} Once you complete it, mark the checkbox so I can track your progress.`,
        suggestReanalyze: false,
      };
    }
    return {
      reply: `You have completed every current action step in ${input.caseCode}! Keep monitoring for written responses and log any new messages or evidence here so I can update your strategy.`,
      suggestReanalyze: false,
    };
  }

  if (/avoid|mistake|don't|dont|risk/.test(lower)) {
    const topAvoid = input.analysis?.avoidList?.[0];
    return {
      reply: topAvoid
        ? `The most important mistake to avoid right now: ${topAvoid.action} Why? ${topAvoid.why}`
        : 'Keep all original evidence unedited, avoid confronting anyone directly, and never share passwords or verification codes.',
      suggestReanalyze: false,
    };
  }

  return {
    reply: `I’ve noted that update for ${input.caseCode}${input.platform ? ` (${input.platform})` : ''} as your ${input.agent.name}. ${nextStep ? `Your current priority step is Step ${nextStep.stepNum}: ${nextStep.title}.` : 'Your action plan is up to date.'} If this new detail changes your timeline or adds new proof, tap “Re-analyse case” so I can refresh your analysis.`,
    suggestReanalyze: input.message.trim().length > 25,
  };
}
