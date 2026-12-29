// On-device encrypted RiderCam clip vault backed by WebCrypto AES-256-GCM + IndexedDB.
// No recording ever leaves the browser unless the worker explicitly consents and attaches it to a case.

const DB_NAME = 'gigshield-ridercam-vault-v1';
const DB_VERSION = 1;
const STORE_CLIPS = 'clips';
const STORE_META = 'meta';

export type RetentionPolicyDays = '7' | '30' | '90' | 'manual';

export interface StoredClipRecord {
  id: string;
  title: string;
  mimeType: string;
  durationSec: number;
  sizeBytes: number;
  createdAt: string;
  iv: ArrayBuffer;
  cipherBlob: ArrayBuffer;
  pinProtected: boolean;
}

export interface RiderCamVaultMeta {
  id: 'settings';
  consentAcceptedAt?: string;
  retentionDays: RetentionPolicyDays;
  pinEnabled: boolean;
  pinSalt?: ArrayBuffer;
  pinVerifyIv?: ArrayBuffer;
  pinVerifyCipher?: ArrayBuffer;
  deviceKey?: CryptoKey;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CLIPS)) {
        db.createObjectStore(STORE_CLIPS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open local encrypted vault.'));
  });
}

function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      })
  );
}

function idbPut<T>(storeName: string, value: T): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

function idbDelete(storeName: string, key: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve((req.result as T[]) || []);
        req.onerror = () => reject(req.error);
      })
  );
}

async function generateDeviceKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function derivePinKey(pin: string, salt: ArrayBuffer): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 120_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function getVaultMeta(): Promise<RiderCamVaultMeta> {
  const existing = await idbGet<RiderCamVaultMeta>(STORE_META, 'settings');
  if (existing) return existing;
  const fresh: RiderCamVaultMeta = {
    id: 'settings',
    retentionDays: '30',
    pinEnabled: false,
  };
  await idbPut(STORE_META, fresh);
  return fresh;
}

export async function saveConsentAccepted(): Promise<RiderCamVaultMeta> {
  const meta = await getVaultMeta();
  const updated: RiderCamVaultMeta = { ...meta, consentAcceptedAt: new Date().toISOString() };
  await idbPut(STORE_META, updated);
  return updated;
}

export async function setRetentionPolicy(days: RetentionPolicyDays): Promise<RiderCamVaultMeta> {
  const meta = await getVaultMeta();
  const updated: RiderCamVaultMeta = { ...meta, retentionDays: days };
  await idbPut(STORE_META, updated);
  return updated;
}

export async function getOrCreateDeviceKey(): Promise<CryptoKey> {
  const meta = await getVaultMeta();
  if (meta.deviceKey) return meta.deviceKey;
  const key = await generateDeviceKey();
  await idbPut(STORE_META, { ...meta, deviceKey: key });
  return key;
}

export async function enablePinLock(pin: string): Promise<CryptoKey> {
  if (pin.length < 4) throw new Error('PIN must be at least 4 characters.');
  const meta = await getVaultMeta();
  const salt = crypto.getRandomValues(new Uint8Array(16)).buffer;
  const key = await derivePinKey(pin, salt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const checkPlain = new TextEncoder().encode('gigshield-ridercam-ok');
  const verifyCipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, checkPlain);
  await idbPut(STORE_META, {
    ...meta,
    pinEnabled: true,
    pinSalt: salt,
    pinVerifyIv: iv.buffer,
    pinVerifyCipher: verifyCipher,
  });
  return key;
}

export async function unlockWithPin(pin: string): Promise<CryptoKey | null> {
  const meta = await getVaultMeta();
  if (!meta.pinEnabled || !meta.pinSalt || !meta.pinVerifyIv || !meta.pinVerifyCipher) return null;
  try {
    const key = await derivePinKey(pin, meta.pinSalt);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(meta.pinVerifyIv) },
      key,
      meta.pinVerifyCipher
    );
    const decoded = new TextDecoder().decode(plain);
    return decoded === 'gigshield-ridercam-ok' ? key : null;
  } catch {
    return null;
  }
}

export async function disablePinLock(): Promise<void> {
  const meta = await getVaultMeta();
  const updated: RiderCamVaultMeta = {
    ...meta,
    pinEnabled: false,
    pinSalt: undefined,
    pinVerifyIv: undefined,
    pinVerifyCipher: undefined,
  };
  await idbPut(STORE_META, updated);
}

export async function saveEncryptedClip(input: {
  title: string;
  blob: Blob;
  durationSec: number;
  key: CryptoKey;
  pinProtected: boolean;
}): Promise<StoredClipRecord> {
  const raw = await input.blob.arrayBuffer();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBlob = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, input.key, raw);
  const record: StoredClipRecord = {
    id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: input.title.trim().slice(0, 90) || 'RiderCam clip',
    mimeType: input.blob.type || 'video/webm',
    durationSec: Math.max(1, Math.round(input.durationSec)),
    sizeBytes: input.blob.size,
    createdAt: new Date().toISOString(),
    iv: iv.buffer,
    cipherBlob,
    pinProtected: input.pinProtected,
  };
  await idbPut(STORE_CLIPS, record);
  return record;
}

export async function listEncryptedClips(): Promise<Omit<StoredClipRecord, 'cipherBlob' | 'iv'>[]> {
  const all = await idbGetAll<StoredClipRecord>(STORE_CLIPS);
  return all
    .map(({ cipherBlob: _c, iv: _i, ...meta }) => meta)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function decryptClipBlob(id: string, key: CryptoKey): Promise<{ blob: Blob; title: string; mimeType: string } | null> {
  const rec = await idbGet<StoredClipRecord>(STORE_CLIPS, id);
  if (!rec) return null;
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(rec.iv) }, key, rec.cipherBlob);
  return {
    blob: new Blob([plain], { type: rec.mimeType }),
    title: rec.title,
    mimeType: rec.mimeType,
  };
}

export async function renameClip(id: string, newTitle: string): Promise<void> {
  const rec = await idbGet<StoredClipRecord>(STORE_CLIPS, id);
  if (!rec) return;
  rec.title = newTitle.trim().slice(0, 90) || rec.title;
  await idbPut(STORE_CLIPS, rec);
}

export async function deleteClip(id: string): Promise<void> {
  await idbDelete(STORE_CLIPS, id);
}

export async function purgeExpiredClips(days: RetentionPolicyDays): Promise<number> {
  if (days === 'manual') return 0;
  const maxAgeMs = Number(days) * 24 * 60 * 60 * 1000;
  const cutoff = Date.now() - maxAgeMs;
  const all = await idbGetAll<StoredClipRecord>(STORE_CLIPS);
  let removed = 0;
  for (const clip of all) {
    if (new Date(clip.createdAt).getTime() < cutoff) {
      await idbDelete(STORE_CLIPS, clip.id);
      removed += 1;
    }
  }
  return removed;
}

export async function clearAllClips(): Promise<void> {
  const all = await idbGetAll<StoredClipRecord>(STORE_CLIPS);
  for (const clip of all) {
    await idbDelete(STORE_CLIPS, clip.id);
  }
}

export async function estimateStorageUsage(): Promise<{ usageBytes: number; quotaBytes: number } | null> {
  if (!navigator.storage?.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    return { usageBytes: est.usage || 0, quotaBytes: est.quota || 0 };
  } catch {
    return null;
  }
}
