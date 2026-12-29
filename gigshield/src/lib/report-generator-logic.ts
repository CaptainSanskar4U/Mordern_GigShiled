export type LetterType =
  | 'platform_grievance'
  | 'id_reinstatement_appeal'
  | 'payout_dispute'
  | 'false_complaint_rebuttal'
  | 'labour_authority_complaint'
  | 'police_written_complaint'
  | 'other';

export interface ReportAnswers {
  letterType?: LetterType;
  platform?: string;
  issueSummary?: string;
  incidentDate?: string;
  referenceIds?: string;
  evidenceDetails?: string;
  requestedAction?: string;
  recipient?: string;
  senderName?: string;
  senderEmail?: string;
  additionalDetails?: string;
}

export interface ReportDraft {
  id: string;
  ownerId: string;
  title: string;
  letterType: LetterType;
  platform: string;
  recipient: string;
  body: string;
  linkedCaseId?: string;
  answers: ReportAnswers;
  createdAt: string;
  updatedAt: string;
  provider: 'gemini' | 'local-template';
}

export const LETTER_TYPE_LABELS: Record<LetterType, string> = {
  platform_grievance: 'Platform grievance letter',
  id_reinstatement_appeal: 'ID reinstatement appeal',
  payout_dispute: 'Payout / deduction dispute',
  false_complaint_rebuttal: 'False complaint rebuttal',
  labour_authority_complaint: 'Labour authority complaint',
  police_written_complaint: 'Written safety / police complaint',
  other: 'Custom formal letter',
};

export interface ReportQuestionPrompt {
  field: keyof ReportAnswers;
  question: string;
  hint: string;
  required: boolean;
}

export const REPORT_QUESTIONS: ReportQuestionPrompt[] = [
  {
    field: 'letterType',
    question: 'What type of letter or complaint do you want to write?',
    hint: 'Choose the closest match so the tone and structure fit the recipient.',
    required: true,
  },
  {
    field: 'platform',
    question: 'Which gig-work platform or company is involved?',
    hint: 'Example: Swiggy, Zomato, Uber, Ola, Blinkit, Rapido, or Zepto.',
    required: true,
  },
  {
    field: 'issueSummary',
    question: 'What exactly happened and what is your grievance?',
    hint: 'Share factual details in order—who did what, where, and how it affected your work or pay.',
    required: true,
  },
  {
    field: 'incidentDate',
    question: 'When did this incident happen?',
    hint: 'Provide the exact date/time if known, or state the closest approximate date.',
    required: true,
  },
  {
    field: 'requestedAction',
    question: 'What specific action do you want taken?',
    hint: 'Example: reactivate ID, give written reason, release ₹1,200 payout, or formally log complaint.',
    required: true,
  },
  {
    field: 'referenceIds',
    question: 'Do you have any order IDs, trip IDs, transaction IDs, or ticket numbers?',
    hint: 'Enter them exactly as shown in the app, or write "None" if unavailable.',
    required: false,
  },
  {
    field: 'evidenceDetails',
    question: 'What supporting evidence, screenshots, or documents do you have?',
    hint: 'List files you can attach—never claim evidence you do not actually possess.',
    required: false,
  },
  {
    field: 'recipient',
    question: 'Who is the intended recipient of this letter?',
    hint: 'Example: Grievance Officer at Swiggy, Hub Manager, Labour Commissioner, or Police Station.',
    required: true,
  },
];

export function getMissingReportFields(answers: ReportAnswers): ReportQuestionPrompt[] {
  return REPORT_QUESTIONS.filter((q) => {
    if (!q.required) return false;
    const val = answers[q.field];
    return !val || String(val).trim().length < 2;
  });
}

export function buildDeterministicReportDraft(answers: ReportAnswers): {
  title: string;
  body: string;
} {
  const typeLabel = LETTER_TYPE_LABELS[answers.letterType || 'platform_grievance'] || 'Formal complaint';
  const platform = answers.platform?.trim() || '[Platform Name]';
  const recipient = answers.recipient?.trim() || `Grievance Officer, ${platform}`;
  const sender = answers.senderName?.trim() || '[Your Full Name]';
  const email = answers.senderEmail?.trim() || '[Your Email Address]';
  const dateStr = answers.incidentDate?.trim() || '[Date of Incident]';
  const refs = answers.referenceIds?.trim();
  const evidence = answers.evidenceDetails?.trim();
  const summary = answers.issueSummary?.trim() || '[Describe factual incident details here.]';
  const action =
    answers.requestedAction?.trim() ||
    'Please provide a written response reviewing this matter and explaining the resolution steps.';

  const today = new Date().toISOString().slice(0, 10);
  const title = `${typeLabel} — ${platform}`.slice(0, 120);

  const lines: string[] = [
    `Date: ${today}`,
    '',
    `To,`,
    recipient,
    '',
    `Subject: ${typeLabel} regarding ${platform}${refs && refs.toLowerCase() !== 'none' ? ` (Ref: ${refs})` : ''}`,
    '',
    `Respected Sir/Madam,`,
    '',
    `I am writing to formally place on record a ${typeLabel.toLowerCase()} concerning my work with ${platform}.`,
    '',
    `1. Incident Summary`,
    `Date / Time: ${dateStr}`,
    refs && refs.toLowerCase() !== 'none' ? `Reference ID(s): ${refs}` : 'Reference ID(s): Not provided',
    '',
    summary,
  ];

  if (answers.additionalDetails?.trim()) {
    lines.push('', `Additional Context:`, answers.additionalDetails.trim());
  }

  lines.push(
    '',
    `2. Supporting Evidence`,
    evidence && evidence.toLowerCase() !== 'none'
      ? `I have the following supporting records available to share upon request or attached with this letter: ${evidence}.`
      : 'No supporting files have been listed yet. I will preserve and share any relevant records if needed.',
    '',
    `3. Requested Action`,
    action,
    '',
    `I kindly request a written acknowledgment of this submission along with a ticket or complaint reference number so the matter can be tracked clearly.`,
    '',
    `Sincerely,`,
    sender,
    `Contact Email: ${email}`,
    '',
    `Note: Please review all dates, amounts, names, and reference numbers carefully before sending this document externally.`
  );

  return { title, body: lines.join('\n') };
}
