import { z } from 'zod';

export const LanguageSchema = z.enum(['en', 'hi', 'mr']);
export type Language = z.infer<typeof LanguageSchema>;

export const CertaintySchema = z.enum(['verified', 'you_said', 'ai_reading', 'unknown']);
export type CertaintyLevel = z.infer<typeof CertaintySchema>;

export const CaseCategorySchema = z.enum([
  'false_complaint',
  'id_suspended',
  'payment_withheld',
  'assault_threat',
  'other',
]);
export type CaseCategory = z.infer<typeof CaseCategorySchema>;

export const CaseStatusSchema = z.enum(['draft', 'filed', 'escalated', 'resolved']);
export type CaseStatus = z.infer<typeof CaseStatusSchema>;

export const RegisterSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(140),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  displayName: z.string().trim().max(60, 'Name must be 60 characters or fewer.').optional(),
  language: LanguageSchema.optional(),
});

export const PasswordLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(140),
  password: z.string().min(1, 'Enter your password.').max(128),
});

export const UpdateCaseStatusSchema = z.object({
  status: CaseStatusSchema,
});

export const IntakeMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().trim().min(1).max(3000),
  at: z.string().optional(),
});

export const CreateCaseSchema = z.object({
  category: CaseCategorySchema,
  title: z.string().trim().min(4, 'Add a short title (at least 4 characters).').max(140),
  summary: z.string().trim().min(10, 'Describe what happened in a few words.').max(4000),
  incidentDate: z.string().trim().max(40).optional(),
  incidentTime: z.string().trim().max(40).optional(),
  location: z.string().trim().max(180).optional(),
  platform: z.string().trim().max(80).optional(),
  orderOrTripId: z.string().trim().max(60).optional(),
  impact: z.string().trim().max(240).optional(),
  intakeTranscript: z.array(IntakeMessageSchema).max(40).optional(),
  language: LanguageSchema.default('en'),
  source: z.enum(['form', 'voice', 'typed', 'ai_chat']).default('form'),
});

export const AgentChatRequestSchema = z.object({
  message: z.string().trim().min(2, 'Ask a question or share an update.').max(2000),
  language: LanguageSchema.default('en'),
});

export const ActionPlanToggleSchema = z.object({
  done: z.boolean(),
});

export const EvidenceCategorySchema = z.enum([
  'photo',
  'video',
  'audio',
  'screenshot',
  'document',
  'contract',
  'other',
]);
export type EvidenceCategoryType = z.infer<typeof EvidenceCategorySchema>;

export const DocumentAskSchema = z.object({
  question: z.string().trim().min(2, 'Enter a question about this document.').max(1000),
  language: LanguageSchema.default('en'),
});

export const LinkVaultDocumentSchema = z.object({
  caseId: z.string().trim().min(2).max(100),
  evidenceId: z.string().trim().min(2).max(100),
});

export const LetterTypeSchema = z.enum([
  'platform_grievance',
  'id_reinstatement_appeal',
  'payout_dispute',
  'false_complaint_rebuttal',
  'labour_authority_complaint',
  'police_written_complaint',
  'other',
]);

export const ReportAnswersSchema = z.object({
  letterType: LetterTypeSchema.optional(),
  platform: z.string().trim().max(100).optional(),
  issueSummary: z.string().trim().max(4000).optional(),
  incidentDate: z.string().trim().max(120).optional(),
  referenceIds: z.string().trim().max(300).optional(),
  evidenceDetails: z.string().trim().max(1600).optional(),
  requestedAction: z.string().trim().max(1000).optional(),
  recipient: z.string().trim().max(240).optional(),
  senderName: z.string().trim().max(100).optional(),
  senderEmail: z.string().trim().max(140).optional(),
  additionalDetails: z.string().trim().max(4000).optional(),
  language: LanguageSchema.default('en'),
});

export const UpdateReportDraftSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  body: z.string().trim().min(10).max(20000).optional(),
  recipient: z.string().trim().max(240).optional(),
});

export const SaveReportToCaseSchema = z.object({
  caseId: z.string().trim().min(2).max(100),
});

export const PayoutTripRowSchema = z.object({
  id: z.string().trim().min(1).max(80),
  tripId: z.string().trim().min(1).max(80),
  date: z.string().trim().min(1).max(40),
  distanceKm: z.number().finite().min(0).max(1000),
  baseFarePaid: z.number().finite().min(0).max(100000),
  surgePaid: z.number().finite().min(0).max(100000),
  incentivePaid: z.number().finite().min(0).max(100000),
  deductionAmount: z.number().finite().min(0).max(100000),
  netPaid: z.number().finite().min(-100000).max(200000),
  notes: z.string().trim().max(300).optional(),
});

export const PayoutRateAssumptionsSchema = z.object({
  minBaseFare: z.number().finite().min(0).max(10000),
  perKmRate: z.number().finite().min(0).max(1000),
  expectedSurgeBonus: z.number().finite().min(0).max(10000),
  incentiveTargetTrips: z.number().int().min(0).max(1000),
  incentiveBonusAmount: z.number().finite().min(0).max(50000),
  maxDeductionPerTrip: z.number().finite().min(0).max(10000),
});

export const SavePayoutAuditSchema = z.object({
  title: z.string().trim().min(2).max(140),
  platform: z.string().trim().min(1).max(80),
  periodLabel: z.string().trim().max(80).optional(),
  caseId: z.string().trim().max(100).optional(),
  sourceFileName: z.string().trim().max(140).optional(),
  rows: z.array(PayoutTripRowSchema).min(1).max(500),
  assumptions: PayoutRateAssumptionsSchema,
});

export const ExtractPayoutTextSchema = z.object({
  rawText: z.string().trim().min(5, 'Paste CSV or statement text.').max(100000),
  platform: z.string().trim().max(80).optional(),
});

export const VerifyDossierQuerySchema = z.object({
  dossierId: z.string().trim().max(80).optional(),
  hash: z.string().trim().max(128).optional(),
});

export const SchedulerUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  intervalMinutes: z.number().int().min(5).max(1440).optional(),
});

export const VoiceExtractResponseSchema = z.object({
  transcript: z.string(),
  detectedLanguage: z.enum(['en', 'hi', 'mr', 'mixed']).default('en'),
  category: CaseCategorySchema.optional(),
  platform: z.string().max(80).optional(),
  incidentDate: z.string().max(40).optional(),
  incidentTime: z.string().max(40).optional(),
  location: z.string().max(180).optional(),
  orderOrTripId: z.string().max(60).optional(),
  impact: z.string().max(240).optional(),
  title: z.string().max(140).optional(),
  summary: z.string().max(4000).optional(),
});

