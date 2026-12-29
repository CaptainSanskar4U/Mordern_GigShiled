export interface DossierEvidenceManifestItem {
  evidenceId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedAt: string;
  evidenceCategory: string;
}

export interface DossierLedgerRecord {
  dossierId: string;
  caseCode: string;
  platform?: string;
  issuedAt: string;
  manifestHash: string;
  evidenceCount: number;
  evidenceManifest: DossierEvidenceManifestItem[];
  auditSummary?: {
    tripCount: number;
    totalRecoverableShortfall: number;
  };
  signatureBase64?: string;
  keyId?: string;
  publicKeyPem?: string;
  logIndex?: number;
  entryHash?: string;
}

export type DossierVerifyStatus = 'verified_intact' | 'tampered_mismatch' | 'not_found';

export interface DossierVerificationResult {
  status: DossierVerifyStatus;
  dossierId?: string;
  caseCode?: string;
  issuedAt?: string;
  expectedHash?: string;
  providedHash?: string;
  matchedFile?: string;
  evidenceCount?: number;
  evidenceManifest?: DossierEvidenceManifestItem[];
  manifestHash?: string;
  signatureBase64?: string;
  keyId?: string;
  publicKeyPem?: string;
  logIndex?: number;
  entryHash?: string;
  message: string;
}

function attachProof(rec: DossierLedgerRecord) {
  return {
    manifestHash: rec.manifestHash,
    signatureBase64: rec.signatureBase64,
    keyId: rec.keyId,
    publicKeyPem: rec.publicKeyPem,
    logIndex: rec.logIndex,
    entryHash: rec.entryHash,
  };
}

/**
 * Produces a deterministic canonical JSON string for manifest hashing so
 * identical evidence sets always produce the exact same composite digest.
 */
export function buildCanonicalManifestPayload(params: {
  dossierId: string;
  caseCode: string;
  issuedAt: string;
  evidenceManifest: DossierEvidenceManifestItem[];
  payoutShortfall?: number;
}): string {
  const sortedEvidence = [...params.evidenceManifest]
    .sort((a, b) => a.sha256.localeCompare(b.sha256) || a.fileName.localeCompare(b.fileName))
    .map((e) => ({
      evidenceId: e.evidenceId,
      fileName: e.fileName,
      sizeBytes: e.sizeBytes,
      sha256: e.sha256.toLowerCase(),
      uploadedAt: e.uploadedAt,
    }));

  return JSON.stringify({
    dossierId: params.dossierId,
    caseCode: params.caseCode,
    issuedAt: params.issuedAt,
    payoutShortfall: params.payoutShortfall ?? null,
    evidence: sortedEvidence,
  });
}

/**
 * Computes SHA-256 hex digest using standard Web Crypto (works in Node 20+ and browsers).
 */
export async function sha256Hex(input: string | ArrayBuffer | Uint8Array): Promise<string> {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Pure verification comparator against ledger records.
 * Supports verifying by dossierId, composite manifestHash, or individual evidence file SHA-256.
 */
export function verifyAgainstLedger(
  ledger: DossierLedgerRecord[],
  query: { dossierId?: string; hash?: string }
): DossierVerificationResult {
  const cleanId = (query.dossierId || '').trim().toUpperCase();
  const cleanHash = (query.hash || '').trim().toLowerCase();

  if (cleanId) {
    const found = ledger.find((r) => r.dossierId.toUpperCase() === cleanId);
    if (!found) {
      return {
        status: 'not_found',
        dossierId: cleanId,
        providedHash: cleanHash || undefined,
        message: `No dossier matching ID "${cleanId}" exists in the GigShield verification ledger.`,
      };
    }

    if (!cleanHash) {
      return {
        status: 'verified_intact',
        dossierId: found.dossierId,
        caseCode: found.caseCode,
        issuedAt: found.issuedAt,
        expectedHash: found.manifestHash,
        evidenceCount: found.evidenceCount,
        evidenceManifest: found.evidenceManifest,
        ...attachProof(found),
        message: 'Dossier seal located in the signed transparency ledger. Drop any file or paste its SHA-256 hash to verify file-level integrity.',
      };
    }

    if (cleanHash === found.manifestHash.toLowerCase()) {
      return {
        status: 'verified_intact',
        dossierId: found.dossierId,
        caseCode: found.caseCode,
        issuedAt: found.issuedAt,
        expectedHash: found.manifestHash,
        providedHash: cleanHash,
        evidenceCount: found.evidenceCount,
        evidenceManifest: found.evidenceManifest,
        ...attachProof(found),
        message: 'Exact manifest SHA-256 match. This grievance dossier is intact and unmodified since issue.',
      };
    }

    const matchingFile = found.evidenceManifest.find((e) => e.sha256.toLowerCase() === cleanHash);
    if (matchingFile) {
      return {
        status: 'verified_intact',
        dossierId: found.dossierId,
        caseCode: found.caseCode,
        issuedAt: found.issuedAt,
        expectedHash: matchingFile.sha256,
        providedHash: cleanHash,
        matchedFile: matchingFile.fileName,
        evidenceCount: found.evidenceCount,
        evidenceManifest: found.evidenceManifest,
        ...attachProof(found),
        message: `Exact file match verified: "${matchingFile.fileName}" is unmodified and sealed inside ${found.dossierId}.`,
      };
    }

    return {
      status: 'tampered_mismatch',
      dossierId: found.dossierId,
      caseCode: found.caseCode,
      issuedAt: found.issuedAt,
      expectedHash: found.manifestHash,
      providedHash: cleanHash,
      evidenceCount: found.evidenceCount,
      evidenceManifest: found.evidenceManifest,
      ...attachProof(found),
      message: 'Hash mismatch detected. The provided fingerprint does not match the dossier manifest or any sealed evidence file in this dossier.',
    };
  }

  if (cleanHash) {
    if (!/^[a-f0-9]{64}$/.test(cleanHash)) {
      return {
        status: 'tampered_mismatch',
        providedHash: cleanHash,
        message: 'Invalid SHA-256 format. A valid fingerprint must contain exactly 64 hexadecimal characters.',
      };
    }

    const byManifest = ledger.find((r) => r.manifestHash.toLowerCase() === cleanHash);
    if (byManifest) {
      return {
        status: 'verified_intact',
        dossierId: byManifest.dossierId,
        caseCode: byManifest.caseCode,
        issuedAt: byManifest.issuedAt,
        expectedHash: byManifest.manifestHash,
        providedHash: cleanHash,
        evidenceCount: byManifest.evidenceCount,
        evidenceManifest: byManifest.evidenceManifest,
        ...attachProof(byManifest),
        message: `Exact manifest match found for dossier ${byManifest.dossierId}. Unmodified since issue.`,
      };
    }

    for (const rec of ledger) {
      const ev = rec.evidenceManifest.find((e) => e.sha256.toLowerCase() === cleanHash);
      if (ev) {
        return {
          status: 'verified_intact',
          dossierId: rec.dossierId,
          caseCode: rec.caseCode,
          issuedAt: rec.issuedAt,
          expectedHash: ev.sha256,
          providedHash: cleanHash,
          matchedFile: ev.fileName,
          evidenceCount: rec.evidenceCount,
          evidenceManifest: rec.evidenceManifest,
          ...attachProof(rec),
          message: `Exact evidence file match verified: "${ev.fileName}" is sealed inside dossier ${rec.dossierId}.`,
        };
      }
    }

    return {
      status: 'not_found',
      providedHash: cleanHash,
      message: 'This SHA-256 fingerprint does not match any dossier or evidence file in the verification ledger. If this file was previously sealed, it may have been altered.',
    };
  }

  return {
    status: 'not_found',
    message: 'Enter a dossier ID, paste a SHA-256 fingerprint, or drop an evidence file to verify integrity.',
  };
}
