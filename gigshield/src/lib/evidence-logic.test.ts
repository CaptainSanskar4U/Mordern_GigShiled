import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectEvidenceCategory,
  formatFileSize,
  getEvidencePreviewKind,
  isInlinePreviewSafe,
  MAX_EVIDENCE_FILE_BYTES,
  sanitizeFileName,
  validateEvidenceFileCandidate,
} from './evidence-logic';

test('detectEvidenceCategory accurately classifies all 7 evidence types', () => {
  assert.equal(detectEvidenceCategory('Screenshot_20261220_WhatsApp.png', 'image/png'), 'screenshot');
  assert.equal(detectEvidenceCategory('call-log-order.jpg', 'image/jpeg'), 'screenshot');
  assert.equal(detectEvidenceCategory('partner_agreement_2026.pdf', 'application/pdf'), 'contract');
  assert.equal(detectEvidenceCategory('fuel-bill-dec.pdf', 'application/pdf'), 'document');
  assert.equal(detectEvidenceCategory('delivery_spot.jpg', 'image/jpeg'), 'photo');
  assert.equal(detectEvidenceCategory('ridercam_clip.mp4', 'video/mp4'), 'video');
  assert.equal(detectEvidenceCategory('voice_note.m4a', 'audio/mp4'), 'audio');
  assert.equal(detectEvidenceCategory('gps_export.gpx', 'application/octet-stream'), 'other');
});

test('sanitizeFileName strips path traversal and unsafe characters', () => {
  assert.equal(sanitizeFileName('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFileName('C:\\Users\\demo\\call<log>.png'), 'call_log_.png');
  assert.equal(sanitizeFileName('...hidden'), 'hidden');
  assert.equal(sanitizeFileName(''), 'evidence-file');
});

test('isInlinePreviewSafe blocks executable content like SVG and HTML', () => {
  assert.equal(isInlinePreviewSafe('image/png'), true);
  assert.equal(isInlinePreviewSafe('image/jpeg'), true);
  assert.equal(isInlinePreviewSafe('video/mp4'), true);
  assert.equal(isInlinePreviewSafe('audio/mpeg'), true);
  assert.equal(isInlinePreviewSafe('application/pdf'), true);
  assert.equal(isInlinePreviewSafe('image/svg+xml'), false);
  assert.equal(isInlinePreviewSafe('text/html'), false);
  assert.equal(isInlinePreviewSafe('application/javascript'), false);
  assert.equal(getEvidencePreviewKind('image/svg+xml'), 'file');
  assert.equal(getEvidencePreviewKind('image/webp'), 'image');
});

test('validateEvidenceFileCandidate enforces empty, max size, and max count limits', () => {
  assert.equal(validateEvidenceFileCandidate({ name: 'photo.jpg', size: 2048, currentCount: 0 }), null);
  assert.match(validateEvidenceFileCandidate({ name: 'empty.pdf', size: 0, currentCount: 0 }) || '', /empty/i);
  assert.match(
    validateEvidenceFileCandidate({ name: 'huge.mp4', size: MAX_EVIDENCE_FILE_BYTES + 1, currentCount: 0 }) || '',
    /exceeds/i
  );
  assert.match(
    validateEvidenceFileCandidate({ name: 'extra.jpg', size: 1024, currentCount: 20, maxCount: 20 }) || '',
    /up to 20/i
  );
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(248120), '242 KB');
  assert.equal(formatFileSize(3 * 1024 * 1024), '3.0 MB');
});
