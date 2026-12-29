import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildCanonicalLogPayload,
  GENESIS_PREV_HASH,
  type TransparencyEntryType,
  type TransparencyLogEntry,
} from '../src/lib/trust-logic';

export interface Ed25519KeyInfo {
  keyId: string;
  publicKeyPem: string;
  privateKeyObj: crypto.KeyObject;
  publicKeyObj: crypto.KeyObject;
}

const STORAGE_BASE_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'gigshield-local-storage')
  : path.resolve(process.cwd(), '.local-storage');
const ED25519_PRIV_PATH = path.join(STORAGE_BASE_DIR, 'ed25519-private.pem');

let cachedKey: Ed25519KeyInfo | null = null;

function ensureDir() {
  if (!fs.existsSync(STORAGE_BASE_DIR)) {
    fs.mkdirSync(STORAGE_BASE_DIR, { recursive: true });
  }
}

/**
 * Loads or generates the server's Ed25519 signing keypair:
 * - Prefers `process.env.ED25519_PRIVATE_KEY_PEM` (newlines escaped as `\n` supported).
 * - Otherwise persists `.local-storage/ed25519-private.pem` (gitignored, mode 0600)
 *   so previously signed dossiers remain verifiable across restarts during judging.
 */
export function getEd25519KeyPair(): Ed25519KeyInfo {
  if (cachedKey) return cachedKey;

  let privateKeyObj: crypto.KeyObject;
  const fromEnv = process.env.ED25519_PRIVATE_KEY_PEM?.replace(/\\n/g, '\n').trim();
  if (fromEnv && fromEnv.includes('BEGIN PRIVATE KEY')) {
    privateKeyObj = crypto.createPrivateKey(fromEnv);
  } else {
    ensureDir();
    if (fs.existsSync(ED25519_PRIV_PATH)) {
      const pem = fs.readFileSync(ED25519_PRIV_PATH, 'utf8');
      privateKeyObj = crypto.createPrivateKey(pem);
    } else {
      const pair = crypto.generateKeyPairSync('ed25519');
      const privPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
      fs.writeFileSync(ED25519_PRIV_PATH, privPem, { mode: 0o600 });
      privateKeyObj = pair.privateKey;
    }
  }

  const publicKeyObj = crypto.createPublicKey(privateKeyObj);
  const publicKeyPem = publicKeyObj.export({ type: 'spki', format: 'pem' }).toString();
  const keyId = crypto
    .createHash('sha256')
    .update(publicKeyPem)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();

  cachedKey = { keyId, publicKeyPem, privateKeyObj, publicKeyObj };
  return cachedKey;
}

export function signMessageEd25519(message: string): {
  signatureBase64: string;
  keyId: string;
  publicKeyPem: string;
} {
  const { privateKeyObj, keyId, publicKeyPem } = getEd25519KeyPair();
  const signature = crypto.sign(null, Buffer.from(message, 'utf8'), privateKeyObj);
  return {
    signatureBase64: signature.toString('base64'),
    keyId,
    publicKeyPem,
  };
}

export function createChainedLogEntry(
  existingLog: TransparencyLogEntry[],
  params: {
    entryType: TransparencyEntryType;
    refId: string;
    payloadHash: string;
    summary: string;
    issuedAt?: string;
  }
): TransparencyLogEntry {
  const index = existingLog.length;
  const prevEntryHash =
    index === 0 ? GENESIS_PREV_HASH : existingLog[index - 1].entryHash;
  const issuedAt = params.issuedAt || new Date().toISOString();

  const canonical = buildCanonicalLogPayload({
    index,
    entryType: params.entryType,
    refId: params.refId,
    payloadHash: params.payloadHash,
    prevEntryHash,
    issuedAt,
  });

  const entryHash = crypto.createHash('sha256').update(canonical).digest('hex');
  const signed = signMessageEd25519(entryHash);

  return {
    index,
    entryType: params.entryType,
    refId: params.refId,
    summary: params.summary,
    payloadHash: params.payloadHash.toLowerCase(),
    prevEntryHash,
    entryHash,
    signatureBase64: signed.signatureBase64,
    keyId: signed.keyId,
    issuedAt,
  };
}
