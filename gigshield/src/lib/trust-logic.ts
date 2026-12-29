import { sha256Hex } from './dossier-logic';

export type TransparencyEntryType =
  | 'dossier_issued'
  | 'policy_diff_recorded'
  | 'payout_audit_sealed';

export interface TransparencyLogEntry {
  index: number;
  entryType: TransparencyEntryType;
  refId: string;
  summary: string;
  payloadHash: string;
  prevEntryHash: string;
  entryHash: string;
  signatureBase64: string;
  keyId: string;
  issuedAt: string;
}

export interface ChainAuditResult {
  intact: boolean;
  checkedCount: number;
  brokenAtIndex?: number;
  reason?: string;
  latestEntryHash: string;
  signatureVerification: 'verified' | 'unsupported_browser' | 'failed';
}

export interface SignedProofBundle {
  bundleVersion: 1;
  exportedAt: string;
  dossierId: string;
  caseCode: string;
  manifestHash: string;
  signatureBase64: string;
  keyId: string;
  publicKeyPem: string;
  logIndex?: number;
  logEntry?: TransparencyLogEntry;
  evidenceManifest: Array<{
    evidenceId: string;
    fileName: string;
    sizeBytes: number;
    sha256: string;
    uploadedAt: string;
    evidenceCategory: string;
  }>;
  verificationGuide: string;
}

export const GENESIS_PREV_HASH = '0'.repeat(64);

/**
 * Deterministic canonical string covered by both `entryHash` and the Ed25519 signature.
 */
export function buildCanonicalLogPayload(entry: {
  index: number;
  entryType: TransparencyEntryType;
  refId: string;
  payloadHash: string;
  prevEntryHash: string;
  issuedAt: string;
}): string {
  return JSON.stringify({
    index: entry.index,
    entryType: entry.entryType,
    refId: entry.refId,
    payloadHash: entry.payloadHash.toLowerCase(),
    prevEntryHash: entry.prevEntryHash.toLowerCase(),
    issuedAt: entry.issuedAt,
  });
}

function pemSpkiToBytes(pem: string): Uint8Array {
  const clean = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Verifies an Ed25519 signature over a UTF-8 string using standard Web Crypto
 * (supported in Node 20+, modern Chromium, Firefox, Safari 17+).
 */
export async function verifyEd25519SignatureWebCrypto(params: {
  publicKeyPem: string;
  message: string;
  signatureBase64: string;
}): Promise<'verified' | 'failed' | 'unsupported_browser'> {
  if (!globalThis.crypto?.subtle) return 'unsupported_browser';
  try {
    const keyBytes = pemSpkiToBytes(params.publicKeyPem);
    const sigBytes = base64ToBytes(params.signatureBase64);
    const msgBytes = new TextEncoder().encode(params.message);

    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'spki',
      toArrayBuffer(keyBytes),
      { name: 'Ed25519' },
      false,
      ['verify']
    );

    const ok = await globalThis.crypto.subtle.verify(
      { name: 'Ed25519' },
      cryptoKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(msgBytes)
    );
    return ok ? 'verified' : 'failed';
  } catch (err) {
    // Older browsers throw NotSupportedError for Ed25519 in SubtleCrypto
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotSupportedError') return 'unsupported_browser';
    return 'failed';
  }
}

/**
 * Independently audits the entire hash-chained transparency log in-memory
 * (works identically on server and browser client).
 */
export async function verifyTransparencyChain(
  entries: TransparencyLogEntry[],
  publicKeyPem?: string
): Promise<ChainAuditResult> {
  if (entries.length === 0) {
    return {
      intact: true,
      checkedCount: 0,
      latestEntryHash: GENESIS_PREV_HASH,
      signatureVerification: publicKeyPem ? 'verified' : 'unsupported_browser',
    };
  }

  let expectedPrev = GENESIS_PREV_HASH;
  let sigStatus: ChainAuditResult['signatureVerification'] = publicKeyPem
    ? 'verified'
    : 'unsupported_browser';

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry.index !== i) {
      return {
        intact: false,
        checkedCount: i + 1,
        brokenAtIndex: entry.index,
        reason: `Sequence gap detected: expected entry #${i}, found #${entry.index}.`,
        latestEntryHash: entry.entryHash,
        signatureVerification: 'failed',
      };
    }

    if (entry.prevEntryHash.toLowerCase() !== expectedPrev.toLowerCase()) {
      return {
        intact: false,
        checkedCount: i + 1,
        brokenAtIndex: entry.index,
        reason: `Previous-hash link broken at entry #${entry.index}. An earlier record may have been altered or deleted.`,
        latestEntryHash: entry.entryHash,
        signatureVerification: 'failed',
      };
    }

    const canonical = buildCanonicalLogPayload(entry);
    const recomputedHash = await sha256Hex(canonical);
    if (recomputedHash.toLowerCase() !== entry.entryHash.toLowerCase()) {
      return {
        intact: false,
        checkedCount: i + 1,
        brokenAtIndex: entry.index,
        reason: `Entry digest mismatch at #${entry.index}. Stored payload no longer matches its recorded SHA-256 hash.`,
        latestEntryHash: entry.entryHash,
        signatureVerification: 'failed',
      };
    }

    if (publicKeyPem) {
      const check = await verifyEd25519SignatureWebCrypto({
        publicKeyPem,
        message: entry.entryHash,
        signatureBase64: entry.signatureBase64,
      });
      if (check === 'failed') {
        return {
          intact: false,
          checkedCount: i + 1,
          brokenAtIndex: entry.index,
          reason: `Ed25519 signature invalid at entry #${entry.index}. This record was not signed by the published public key.`,
          latestEntryHash: entry.entryHash,
          signatureVerification: 'failed',
        };
      }
      if (check === 'unsupported_browser') {
        sigStatus = 'unsupported_browser';
      }
    }

    expectedPrev = entry.entryHash;
  }

  return {
    intact: true,
    checkedCount: entries.length,
    latestEntryHash: expectedPrev,
    signatureVerification: sigStatus,
  };
}

export function buildProofBundleJson(params: {
  dossierId: string;
  caseCode: string;
  manifestHash: string;
  signatureBase64: string;
  keyId: string;
  publicKeyPem: string;
  logIndex?: number;
  logEntry?: TransparencyLogEntry;
  evidenceManifest: SignedProofBundle['evidenceManifest'];
}): SignedProofBundle {
  return {
    bundleVersion: 1,
    exportedAt: new Date().toISOString(),
    dossierId: params.dossierId,
    caseCode: params.caseCode,
    manifestHash: params.manifestHash,
    signatureBase64: params.signatureBase64,
    keyId: params.keyId,
    publicKeyPem: params.publicKeyPem,
    logIndex: params.logIndex,
    logEntry: params.logEntry,
    evidenceManifest: params.evidenceManifest,
    verificationGuide:
      'Verify the Ed25519 signature over manifestHash (UTF-8 hex string) using publicKeyPem (SPKI PEM). Optionally verify logEntry.entryHash and prevEntryHash linkage against the public transparency log at /verify.',
  };
}
