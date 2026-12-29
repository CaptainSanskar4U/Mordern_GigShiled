export type EvidenceCategory =
  | 'photo'
  | 'video'
  | 'audio'
  | 'screenshot'
  | 'document'
  | 'contract'
  | 'other';

export interface EvidenceCategoryMeta {
  id: EvidenceCategory;
  label: string;
  shortLabel: string;
  description: string;
}

export const EVIDENCE_CATEGORIES: EvidenceCategoryMeta[] = [
  {
    id: 'photo',
    label: 'Photos & images',
    shortLabel: 'Photo',
    description: 'Site photos, vehicle damage, delivery handoff, or ID notices.',
  },
  {
    id: 'video',
    label: 'Videos & recordings',
    shortLabel: 'Video',
    description: 'Dashcam clips, phone videos, or screen recordings of the incident.',
  },
  {
    id: 'audio',
    label: 'Audio & voice notes',
    shortLabel: 'Audio',
    description: 'Call recordings, voice notes, or recorded statements.',
  },
  {
    id: 'screenshot',
    label: 'Screenshots & chats',
    shortLabel: 'Screenshot',
    description: 'Text messages, WhatsApp/SMS chats, app alerts, or call logs.',
  },
  {
    id: 'document',
    label: 'Documents & PDFs',
    shortLabel: 'Document',
    description: 'Receipts, bills, payout slips, medical reports, or PDF files.',
  },
  {
    id: 'contract',
    label: 'Written records & contracts',
    shortLabel: 'Record',
    description: 'Partner terms, notices, emails, agreements, or written statements.',
  },
  {
    id: 'other',
    label: 'Other supporting files',
    shortLabel: 'Other file',
    description: 'Any other digital file, log, archive, or proof that helps.',
  },
];

export const EVIDENCE_CATEGORY_LABELS: Record<EvidenceCategory, string> = EVIDENCE_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item.shortLabel;
    return acc;
  },
  {} as Record<EvidenceCategory, string>
);

export const MAX_EVIDENCE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const MAX_EVIDENCE_FILES_PER_SUBMISSION = 20;

const SAFE_INLINE_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/avif',
]);

const SAFE_INLINE_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
]);

const SAFE_INLINE_AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/aac',
]);

export function getEvidencePreviewKind(mimeType: string): 'image' | 'video' | 'audio' | 'pdf' | 'file' {
  const mime = (mimeType || '').toLowerCase().split(';')[0].trim();
  if (SAFE_INLINE_IMAGE_TYPES.has(mime)) return 'image';
  if (SAFE_INLINE_VIDEO_TYPES.has(mime)) return 'video';
  if (SAFE_INLINE_AUDIO_TYPES.has(mime)) return 'audio';
  if (mime === 'application/pdf') return 'pdf';
  return 'file';
}

export function isInlinePreviewSafe(mimeType: string): boolean {
  return getEvidencePreviewKind(mimeType) !== 'file';
}

export function sanitizeFileName(rawName: string): string {
  const base = (rawName || 'evidence-file')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || 'evidence-file';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  if (!cleaned) return 'evidence-file';
  return cleaned.slice(0, 160);
}

export function detectEvidenceCategory(fileName: string, mimeType: string): EvidenceCategory {
  const lowerName = (fileName || '').toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();

  if (/screen\s*shot|screencap|whatsapp|chat|sms|call[-_\s]?log|inbox|notice/.test(lowerName)) {
    return 'screenshot';
  }
  if (/contract|agreement|terms|policy|mou|letter|affidavit|offer/.test(lowerName)) {
    return 'contract';
  }
  if (
    /receipt|bill|invoice|payout|ledger|slip|statement|challan|fir|report|doc/.test(lowerName) ||
    lowerMime === 'application/pdf' ||
    lowerMime.includes('wordprocessingml') ||
    lowerMime.includes('msword') ||
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('csv')
  ) {
    return 'document';
  }
  if (lowerMime.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif|bmp)$/.test(lowerName)) {
    return 'photo';
  }
  if (lowerMime.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|3gp)$/.test(lowerName)) {
    return 'video';
  }
  if (lowerMime.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac|amr|opus)$/.test(lowerName)) {
    return 'audio';
  }
  return 'other';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateEvidenceFileCandidate(input: {
  name: string;
  size: number;
  currentCount: number;
  maxCount?: number;
  maxBytes?: number;
}): string | null {
  const maxCount = input.maxCount ?? MAX_EVIDENCE_FILES_PER_SUBMISSION;
  const maxBytes = input.maxBytes ?? MAX_EVIDENCE_FILE_BYTES;
  if (input.currentCount >= maxCount) {
    return `You can attach up to ${maxCount} files at once. Remove one or upload extra files later inside the Evidence Vault.`;
  }
  if (input.size <= 0) {
    return `“${sanitizeFileName(input.name)}” is empty and cannot be uploaded.`;
  }
  if (input.size > maxBytes) {
    return `“${sanitizeFileName(input.name)}” is ${formatFileSize(input.size)}, which exceeds the ${formatFileSize(maxBytes)} limit per file.`;
  }
  return null;
}

export function formatBytesSummary(sizes: number[]): string {
  const total = sizes.reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
  return formatFileSize(total);
}
