import type { CaseCategory } from './validators';

export const CASE_CATEGORY_LABELS: Record<CaseCategory, string> = {
  false_complaint: 'False complaint',
  id_suspended: 'ID suspended',
  payment_withheld: 'Payment withheld',
  assault_threat: 'Assaulted or threatened',
  other: 'Other issue',
};

const URGENT_DANGER_PATTERNS = [
  /\bassault(ed|ing)?\b/i,
  /\bhit me\b/i,
  /\bbeat(en|ing)?\b/i,
  /\battack(ed|ing)?\b/i,
  /\bthreat(en|ened|s)?\b/i,
  /\bknife\b/i,
  /\bweapon\b/i,
  /\bkill\b/i,
  /\bbleed(ing)?\b/i,
  /\bhospital\b/i,
  /\binjur(y|ed)\b/i,
  /\bpolice\b/i,
  /\bharass(ed|ment)\b/i,
  /\bunsafe\b/i,
  /मारपीट|हमला|धमकी|चाकू|खतरा|मारा|पीटा|बचाओ|पुलिस/,
  /मारहाण|हल्ला|धमकी|चाकू|धोका|मारले|वाचवा|पोलीस/,
];

/**
 * Rule-based safety check that ALWAYS runs alongside any AI model.
 * Safety comes before AI, forms, and animation.
 */
export function detectUrgentDanger(text: string): boolean {
  if (!text || !text.trim()) return false;
  return URGENT_DANGER_PATTERNS.some((rx) => rx.test(text));
}
