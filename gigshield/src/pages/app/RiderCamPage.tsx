import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  FolderUp,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Play,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Unlock,
  Video,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadEvidenceBlobWithProgress } from '../../lib/evidence-upload';
import {
  clearAllClips,
  decryptClipBlob,
  deleteClip,
  disablePinLock,
  enablePinLock,
  estimateStorageUsage,
  getOrCreateDeviceKey,
  getVaultMeta,
  listEncryptedClips,
  purgeExpiredClips,
  renameClip,
  saveConsentAccepted,
  saveEncryptedClip,
  setRetentionPolicy,
  unlockWithPin,
  type RetentionPolicyDays,
  type RiderCamVaultMeta,
} from '../../lib/ridercam-vault';

interface ClipSummary {
  id: string;
  title: string;
  mimeType: string;
  durationSec: number;
  sizeBytes: number;
  createdAt: string;
  pinProtected: boolean;
}

interface CaseLite {
  id: string;
  caseNumber?: string;
  title?: string;
  platform?: string;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const RiderCamPage: React.FC = () => {
  const { authFetch, token, pushToast } = useApp();

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  const [meta, setMeta] = useState<RiderCamVaultMeta | null>(null);
  const [activeKey, setActiveKey] = useState<CryptoKey | null>(null);
  const [clips, setClips] = useState<ClipSummary[]>([]);
  const [storageInfo, setStorageInfo] = useState<{ usageBytes: number; quotaBytes: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Consent checkbox on initial gate
  const [consentChecked, setConsentChecked] = useState(false);

  // PIN UI state
  const [pinInput, setPinInput] = useState('');
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);

  // Recorder UI state
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [includeMic, setIncludeMic] = useState(true);
  const [clipTitleInput, setClipTitleInput] = useState('');
  const [savingClip, setSavingClip] = useState(false);

  // Preview modal (in-memory decrypted URL revoked on close)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewMime, setPreviewMime] = useState('video/webm');

  // Rename state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  // Confirm clear-all
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Explicit-consent Attach-to-Case modal
  const [attachClipId, setAttachClipId] = useState<string | null>(null);
  const [cases, setCases] = useState<CaseLite[]>([]);
  const [attachCaseId, setAttachCaseId] = useState('');
  const [uploadConsentChecked, setUploadConsentChecked] = useState(false);
  const [uploadingPct, setUploadingPct] = useState<number | null>(null);

  const stopStreamAndTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
  }, []);

  const refreshVault = useCallback(async () => {
    const [m, list, est] = await Promise.all([
      getVaultMeta(),
      listEncryptedClips(),
      estimateStorageUsage(),
    ]);
    setMeta(m);
    setClips(list);
    setStorageInfo(est);
    if (m.consentAcceptedAt && !m.pinEnabled) {
      const k = await getOrCreateDeviceKey();
      setActiveKey(k);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await refreshVault();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Local encrypted vault is unavailable in this browser.');
      } finally {
        setLoading(false);
      }
    })();
    return () => {
      stopStreamAndTimer();
    };
  }, [refreshVault, stopStreamAndTimer]);

  // Revoke decrypted preview object URL whenever it changes or closes
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleAcceptConsent = async () => {
    if (!consentChecked) return;
    try {
      const updated = await saveConsentAccepted();
      setMeta(updated);
      if (!updated.pinEnabled) {
        const key = await getOrCreateDeviceKey();
        setActiveKey(key);
      }
      pushToast('RiderCam enabled. All clips stay encrypted on this device.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not enable RiderCam.');
    }
  };

  const handleEnablePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.length < 4) {
      pushToast('Choose a PIN with at least 4 characters.', 'error');
      return;
    }
    setPinBusy(true);
    try {
      const key = await enablePinLock(pinInput);
      setActiveKey(key);
      setPinInput('');
      setShowPinSetup(false);
      await refreshVault();
      pushToast('PIN lock enabled for new recordings. Remember your PIN—it cannot be recovered.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not set PIN.', 'error');
    } finally {
      setPinBusy(false);
    }
  };

  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinBusy(true);
    try {
      const key = await unlockWithPin(pinInput);
      if (!key) {
        pushToast('Incorrect PIN. Please try again.', 'error');
      } else {
        setActiveKey(key);
        setPinInput('');
        pushToast('Encrypted vault unlocked.', 'success');
      }
    } finally {
      setPinBusy(false);
    }
  };

  const handleDisablePin = async () => {
    setPinBusy(true);
    try {
      await disablePinLock();
      const key = await getOrCreateDeviceKey();
      setActiveKey(key);
      await refreshVault();
      pushToast('PIN lock disabled. Device key will be used for new recordings.', 'info');
    } finally {
      setPinBusy(false);
    }
  };

  const handleStartRecording = async () => {
    if (!activeKey) {
      pushToast('Unlock the vault first before recording.', 'error');
      return;
    }
    setErrorMsg('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Camera recording is not supported on this browser. Try Chrome on Android or desktop.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: includeMic,
      });
      streamRef.current = stream;
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        await videoPreviewRef.current.play().catch(() => {});
      }

      const preferredTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      startTimeRef.current = Date.now();
      setElapsedSec(0);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) chunksRef.current.push(evt.data);
      };
      recorder.onstop = async () => {
        stopStreamAndTimer();
        setRecording(false);
        const duration = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' });
        chunksRef.current = [];
        if (blob.size === 0) return;
        setSavingClip(true);
        try {
          const title = clipTitleInput.trim() || `Shift clip ${new Date().toLocaleTimeString()}`;
          await saveEncryptedClip({
            title,
            blob,
            durationSec: duration,
            key: activeKey,
            pinProtected: Boolean(meta?.pinEnabled),
          });
          setClipTitleInput('');
          await refreshVault();
          pushToast('Clip encrypted with AES-256 and saved locally.', 'success');
        } catch (err) {
          pushToast(err instanceof Error ? err.message : 'Failed to encrypt clip.', 'error');
        } finally {
          setSavingClip(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start(1000);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 500);
    } catch (err) {
      stopStreamAndTimer();
      setErrorMsg(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera or microphone permission was denied. Enable it in your browser settings to record.'
          : 'Could not start camera. Make sure no other app is using it.'
      );
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handlePreviewClip = async (clip: ClipSummary) => {
    if (!activeKey) {
      pushToast('Unlock the vault first to preview this clip.', 'error');
      return;
    }
    try {
      const dec = await decryptClipBlob(clip.id, activeKey);
      if (!dec) {
        pushToast('Clip could not be found in local storage.', 'error');
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(dec.blob));
      setPreviewTitle(dec.title);
      setPreviewMime(dec.mimeType);
    } catch {
      pushToast(
        'Could not decrypt this clip with the current key (it may have been recorded under a different PIN state).',
        'error'
      );
    }
  };

  const handleOpenAttachModal = async (clipId: string) => {
    setAttachClipId(clipId);
    setUploadConsentChecked(false);
    setUploadingPct(null);
    try {
      const res = await authFetch('/api/v1/cases');
      const data = await res.json();
      if (res.ok) {
        const list: CaseLite[] = data.cases || [];
        setCases(list);
        setAttachCaseId(list[0]?.id || '');
      }
    } catch {
      pushToast('Could not load your cases.', 'error');
    }
  };

  const handleConfirmAttachToCase = async () => {
    if (!attachClipId || !attachCaseId || !uploadConsentChecked || !activeKey || !token) return;
    setUploadingPct(5);
    try {
      const dec = await decryptClipBlob(attachClipId, activeKey);
      if (!dec) throw new Error('Clip not found locally.');
      const ext = dec.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const safeName = `${dec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'ridercam-clip'}.${ext}`;
      const file = new File([dec.blob], safeName, { type: dec.mimeType });
      await uploadEvidenceBlobWithProgress({
        caseId: attachCaseId,
        file,
        token,
        category: 'video',
        notes: 'Uploaded from RiderCam local vault with explicit worker consent.',
        sourceLabel: 'RiderCam local vault',
        onProgress: (pct) => setUploadingPct(pct),
      });
      pushToast('Recording securely uploaded to your case evidence vault.', 'success');
      setAttachClipId(null);
      setUploadingPct(null);
    } catch (err) {
      setUploadingPct(null);
      pushToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    }
  };

  const handleRetentionChange = async (days: RetentionPolicyDays) => {
    const updated = await setRetentionPolicy(days);
    setMeta(updated);
    pushToast(
      days === 'manual' ? 'Manual clip retention selected.' : `Retention policy set to ${days} days.`,
      'info'
    );
  };

  const handlePurgeExpired = async () => {
    if (!meta) return;
    const removed = await purgeExpiredClips(meta.retentionDays);
    await refreshVault();
    pushToast(
      removed > 0 ? `Removed ${removed} expired clip(s).` : 'No clips were past the selected retention window.',
      'info'
    );
  };

  const handleClearAll = async () => {
    await clearAllClips();
    setConfirmClearAll(false);
    await refreshVault();
    pushToast('All local RiderCam clips wiped from this device.', 'info');
  };

  const usagePct =
    storageInfo && storageInfo.quotaBytes > 0
      ? Math.min(100, Math.round((storageInfo.usageBytes / storageInfo.quotaBytes) * 100))
      : 0;

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Opening encrypted local vault…</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">Evidence Camera</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Optional safety recorder locked on your phone. Nothing uploads unless you choose to attach it.
          </p>
        </div>
        {meta?.consentAcceptedAt && (
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--verified)] shrink-0">
            <ShieldCheck className="w-4 h-4" />
            <span>On-device encrypted only</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--sos)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--sos)] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Upfront Consent & Honest Limitations Gate */}
      {!meta?.consentAcceptedAt ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4 max-w-2xl">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-[var(--amber)] shrink-0" />
            <h2 className="font-display font-bold text-xl">Before you enable RiderCam</h2>
          </div>

          <ul className="space-y-2.5 text-sm text-[var(--ink)] list-disc pl-5 leading-relaxed">
            <li>
              <strong>Visible, voluntary recording only:</strong> RiderCam always displays a clear red <strong>REC</strong> indicator while active. It never records secretly or runs hidden capture.
            </li>
            <li>
              <strong>Android & browser limits:</strong> Mobile browsers pause or stop camera recording when the screen turns off, the phone locks, or you switch apps. Uninterrupted background recording cannot be guaranteed on every phone.
            </li>
            <li>
              <strong>Battery, heat & storage:</strong> Continuous video recording drains battery quickly, warms your phone, and uses local browser storage that clears if you wipe site data.
            </li>
            <li>
              <strong>Privacy & local laws:</strong> Be respectful of customer homes, bystanders, and private property. Only record when safe and lawful, and never escalate a conflict to keep filming.
            </li>
            <li>
              <strong>No automatic uploads:</strong> Recordings are encrypted with AES-256-GCM inside this device’s IndexedDB and leave your phone only if you explicitly choose <em>Attach to case</em>.
            </li>
          </ul>

          <label className="flex items-start gap-2.5 pt-2 cursor-pointer text-sm">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-1 accent-[#FF8500]"
            />
            <span>I understand these limitations and want to use RiderCam on a voluntary basis.</span>
          </label>

          <button
            type="button"
            disabled={!consentChecked}
            onClick={() => void handleAcceptConsent()}
            className="gs-btn-primary h-11 px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-4 h-4" />
            Enable RiderCam
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
          {/* Left: Recorder & Controls */}
          <div className="space-y-5">
            {meta.pinEnabled && !activeKey ? (
              <form
                onSubmit={handleUnlockPin}
                className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4 max-w-md"
              >
                <div className="flex items-center gap-2">
                  <Lock className="w-5 h-5 text-[var(--amber)]" />
                  <h2 className="font-display font-bold text-lg">Vault locked with PIN</h2>
                </div>
                <p className="text-xs text-[var(--muted)]">
                  Enter your RiderCam PIN to record new clips or decrypt saved local recordings.
                </p>
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter PIN"
                  autoComplete="off"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                />
                <button
                  type="submit"
                  disabled={pinBusy || pinInput.length < 4}
                  className="gs-btn-primary h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Unlock className="w-4 h-4" />
                  Unlock vault
                </button>
              </form>
            ) : (
              <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
                <div className="relative rounded-xl overflow-hidden bg-[#0B1220] aspect-video flex items-center justify-center">
                  <video
                    ref={videoPreviewRef}
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${recording ? 'opacity-100' : 'opacity-40'}`}
                  />
                  {!recording && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 text-[#D2DCEE]">
                      <Video className="w-9 h-9 mb-2 text-[#FFB84D]" />
                      <p className="text-sm font-semibold">Camera standby</p>
                      <p className="text-xs text-[#A7B1C2] mt-1">
                        Keep this screen open while recording. Clips encrypt immediately when stopped.
                      </p>
                    </div>
                  )}
                  {recording && (
                    <div
                      aria-live="polite"
                      className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-[#C8102E] text-white text-xs font-mono-data font-bold inline-flex items-center gap-2"
                    >
                      <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                      REC {formatDuration(elapsedSec)}
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={clipTitleInput}
                    onChange={(e) => setClipTitleInput(e.target.value)}
                    disabled={recording}
                    placeholder="Optional clip label (e.g. Gate altercation)"
                    className="flex-1 h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    disabled={recording}
                    onClick={() => setIncludeMic((v) => !v)}
                    className="h-10 px-3.5 rounded-xl border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {includeMic ? <Mic className="w-4 h-4 text-[var(--verified)]" /> : <MicOff className="w-4 h-4 text-[var(--muted)]" />}
                    <span>{includeMic ? 'Mic on' : 'Mic off'}</span>
                  </button>
                  {!recording ? (
                    <button
                      type="button"
                      disabled={savingClip}
                      onClick={() => void handleStartRecording()}
                      className="h-10 px-5 rounded-xl bg-[var(--sos)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Video className="w-4 h-4" />
                      {savingClip ? 'Encrypting…' : 'Start recording'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopRecording}
                      className="h-10 px-5 rounded-xl bg-[var(--navy)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Stop & encrypt
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                  Reminder: Keep GigShield visible on screen during capture. Browser recording may pause if you lock your phone or switch apps.
                </p>
              </section>
            )}

            {/* Encrypted Local Clip Library */}
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-semibold text-base">Local Encrypted Clips ({clips.length})</h2>
                <span className="text-[11px] font-mono-data text-[var(--muted)]">AES-256-GCM</span>
              </div>

              {clips.length === 0 ? (
                <p className="text-sm text-[var(--muted)] py-6 text-center">
                  No clips saved on this device yet. Recordings stay here privately unless you explicitly attach one to a case.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {clips.map((clip) => (
                    <li key={clip.id} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {renamingId === clip.id ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              await renameClip(clip.id, renameText);
                              setRenamingId(null);
                              await refreshVault();
                            }}
                            className="flex items-center gap-2"
                          >
                            <input
                              type="text"
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              className="h-8 px-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-xs flex-1"
                            />
                            <button type="submit" className="h-8 px-2.5 rounded-lg bg-[var(--navy)] text-white text-xs font-semibold cursor-pointer">
                              Save
                            </button>
                          </form>
                        ) : (
                          <>
                            <p className="text-sm font-semibold truncate">{clip.title}</p>
                            <p className="text-[11px] font-mono-data text-[var(--muted)] mt-0.5">
                              {formatDuration(clip.durationSec)} · {formatBytes(clip.sizeBytes)} ·{' '}
                              {new Date(clip.createdAt).toLocaleString()}
                              {clip.pinProtected ? ' · PIN encrypted' : ''}
                            </p>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handlePreviewClip(clip)}
                          className="h-8 px-2.5 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--card-subtle)]"
                        >
                          <Play className="w-3.5 h-3.5" /> Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(clip.id);
                            setRenameText(clip.title);
                          }}
                          className="h-8 px-2.5 rounded-lg border border-[var(--border)] text-xs font-semibold cursor-pointer hover:bg-[var(--card-subtle)]"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenAttachModal(clip.id)}
                          className="h-8 px-2.5 rounded-lg border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--card-subtle)]"
                        >
                          <FolderUp className="w-3.5 h-3.5" /> Attach to case
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${clip.title}`}
                          onClick={async () => {
                            await deleteClip(clip.id);
                            await refreshVault();
                            pushToast('Clip deleted from device.', 'info');
                          }}
                          className="h-8 px-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--sos)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Right: Security, Storage & Retention Controls */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[var(--amber)]" />
                <h3 className="font-display font-semibold text-sm">Vault Protection (PIN Lock)</h3>
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                {meta.pinEnabled
                  ? 'PIN lock is enabled. Your PIN derives the AES-256 key locally using PBKDF2 and is never stored.'
                  : 'Currently encrypted with a non-extractable device key. Add an optional PIN for extra protection.'}
              </p>

              {meta.pinEnabled ? (
                <button
                  type="button"
                  disabled={pinBusy}
                  onClick={() => void handleDisablePin()}
                  className="w-full h-9 rounded-xl border border-[var(--border-strong)] text-xs font-semibold cursor-pointer hover:bg-[var(--card-subtle)]"
                >
                  Disable PIN lock
                </button>
              ) : showPinSetup ? (
                <form onSubmit={handleEnablePin} className="space-y-2">
                  <input
                    type="password"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="New PIN (4+ characters)"
                    autoComplete="new-password"
                    className="w-full h-9 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={pinBusy || pinInput.length < 4}
                      className="flex-1 h-9 rounded-xl gs-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Save PIN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPinSetup(false);
                        setPinInput('');
                      }}
                      className="h-9 px-3 rounded-xl border border-[var(--border)] text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPinSetup(true)}
                  className="w-full h-9 rounded-xl border border-[var(--border-strong)] text-xs font-semibold cursor-pointer hover:bg-[var(--card-subtle)]"
                >
                  Enable optional PIN lock
                </button>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[var(--muted)]" />
                <h3 className="font-display font-semibold text-sm">Storage & Retention</h3>
              </div>

              {storageInfo && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono-data text-[var(--muted)]">
                    <span>Used: {formatBytes(storageInfo.usageBytes)}</span>
                    <span>Quota: {formatBytes(storageInfo.quotaBytes)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--surface)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--amber)]"
                      style={{ width: `${Math.max(storageInfo.usageBytes > 0 ? 2 : 0, usagePct)}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="rc-retention" className="text-xs font-semibold block">
                  Clip retention window
                </label>
                <select
                  id="rc-retention"
                  value={meta.retentionDays}
                  onChange={(e) => void handleRetentionChange(e.target.value as RetentionPolicyDays)}
                  className="w-full h-9 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs text-[var(--ink)]"
                >
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="manual">Manual only (keep until deleted)</option>
                </select>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void handlePurgeExpired()}
                  className="w-full h-9 rounded-xl border border-[var(--border-strong)] text-xs font-semibold cursor-pointer hover:bg-[var(--card-subtle)]"
                >
                  Clean expired clips
                </button>
                {confirmClearAll ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleClearAll()}
                      className="flex-1 h-9 rounded-xl bg-[var(--sos)] text-white text-xs font-bold cursor-pointer"
                    >
                      Confirm wipe all
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="h-9 px-3 rounded-xl border border-[var(--border)] text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={clips.length === 0}
                    onClick={() => setConfirmClearAll(true)}
                    className="w-full h-9 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--sos)] cursor-pointer disabled:opacity-40"
                  >
                    Clear all local clips
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* In-memory decrypted preview modal */}
      {previewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ridercam-preview-title"
          onClick={() => {
            URL.revokeObjectURL(previewUrl);
            setPreviewUrl(null);
          }}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--card)] border border-[var(--border-strong)] rounded-2xl max-w-2xl w-full p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="ridercam-preview-title" className="font-display font-semibold text-base truncate">{previewTitle}</h2>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
                className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewMime.startsWith('audio/') ? (
              <audio src={previewUrl} controls className="w-full" />
            ) : (
              <video src={previewUrl} controls autoPlay className="w-full rounded-xl max-h-[65vh] bg-black" />
            )}
            <p className="text-[11px] text-[var(--muted)]">
              Decrypted in browser memory only. Closing this preview wipes the temporary playback URL.
            </p>
          </div>
        </div>
      )}

      {/* Explicit-consent Attach-to-Case modal */}
      {attachClipId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ridercam-attach-title"
          onClick={() => setAttachClipId(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--card)] border border-[var(--border-strong)] rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="ridercam-attach-title" className="font-display font-bold text-lg">Attach clip to a case</h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setAttachClipId(null)}
                className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cases.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">
                Create an incident case first under <strong>New Report</strong> before attaching recordings.
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="attach-case-select" className="text-xs font-semibold block">
                    Choose target case
                  </label>
                  <select
                    id="attach-case-select"
                    value={attachCaseId}
                    onChange={(e) => setAttachCaseId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                  >
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {(c.caseNumber ? `${c.caseNumber} · ` : '') + (c.title || c.platform || 'Untitled case')}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uploadConsentChecked}
                    onChange={(e) => setUploadConsentChecked(e.target.checked)}
                    className="mt-0.5 accent-[#FF8500]"
                  />
                  <span>
                    I explicitly consent to uploading this local recording into the selected GigShield case evidence vault.
                  </span>
                </label>

                {uploadingPct !== null && (
                  <p className="text-xs font-mono-data text-[var(--muted)]">Uploading… {uploadingPct}%</p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAttachClipId(null)}
                    className="h-9 px-3.5 rounded-xl border border-[var(--border)] text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!uploadConsentChecked || uploadingPct !== null}
                    onClick={() => void handleConfirmAttachToCase()}
                    className="gs-btn-primary h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Upload to case vault
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
