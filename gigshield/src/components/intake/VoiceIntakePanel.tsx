import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Mic,
  Square,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { t } from '../../lib/i18n';
import type { CaseCategory } from '../../lib/validators';

export interface VoiceExtractionPayload {
  transcript: string;
  detectedLanguage: 'en' | 'hi' | 'mr' | 'mixed';
  category?: CaseCategory;
  platform?: string;
  incidentDate?: string;
  incidentTime?: string;
  location?: string;
  orderOrTripId?: string;
  impact?: string;
  title?: string;
  summary?: string;
  warning?: string;
}

interface VoiceIntakePanelProps {
  onApplyExtraction: (data: VoiceExtractionPayload) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function langLabel(code: string): string {
  if (code === 'hi') return 'Hindi';
  if (code === 'mr') return 'Marathi';
  if (code === 'mixed') return 'Code-switched (HI/MR/EN)';
  return 'English';
}

export const VoiceIntakePanel: React.FC<VoiceIntakePanelProps> = ({ onApplyExtraction }) => {
  const { authFetch, lang, pushToast } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastResult, setLastResult] = useState<VoiceExtractionPayload | null>(null);
  const [appliedCount, setAppliedCount] = useState(0);

  const stopTimerAndTracks = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore cleanup stop errors
      }
      stopTimerAndTracks();
    };
  }, []);

  const uploadAndExtract = async (blob: Blob, mimeType: string) => {
    setProcessing(true);
    setErrorMsg('');
    try {
      const cleanMime = (mimeType || blob.type || 'audio/webm').split(';')[0].trim();
      const res = await authFetch('/api/v1/intake/voice', {
        method: 'POST',
        headers: {
          'Content-Type': cleanMime || 'audio/webm',
          'X-Audio-Type': cleanMime || 'audio/webm',
          'X-Preferred-Lang': lang,
        },
        body: blob,
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data?.error?.message || 'Could not process the audio recording.';
        setErrorMsg(msg);
        return;
      }
      const payload = data as VoiceExtractionPayload;
      setLastResult(payload);

      let filled = 0;
      if (payload.category) filled += 1;
      if (payload.platform) filled += 1;
      if (payload.incidentDate) filled += 1;
      if (payload.incidentTime) filled += 1;
      if (payload.location) filled += 1;
      if (payload.orderOrTripId) filled += 1;
      if (payload.impact) filled += 1;
      if (payload.title) filled += 1;
      if (payload.summary) filled += 1;
      setAppliedCount(filled);

      onApplyExtraction(payload);
      pushToast(`Auto-filled ${filled} field${filled === 1 ? '' : 's'} from your ${langLabel(payload.detectedLanguage)} recording.`, 'success');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Network error while transcribing voice clip.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const startRecording = async () => {
    setErrorMsg('');
    setLastResult(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Audio recording is not available in this browser. Upload a voice note file instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = mimeCandidate ? new MediaRecorder(stream, { mimeType: mimeCandidate }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeCandidate || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: finalMime });
        stopTimerAndTracks();
        setRecording(false);
        if (audioBlob.size < 250) {
          setErrorMsg('Recording was too short. Please speak for at least 2 seconds.');
          return;
        }
        void uploadAndExtract(audioBlob, finalMime);
      };

      recorder.start(250);
      setRecording(true);
      setElapsedSec(0);
      timerRef.current = setInterval(() => {
        setElapsedSec((prev) => {
          if (prev >= 119) {
            try {
              recorder.stop();
            } catch {
              // ignore
            }
            return 120;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      stopTimerAndTracks();
      setRecording(false);
      setErrorMsg('Microphone permission denied or unavailable. You can upload an audio clip instead.');
    }
  };

  const stopRecording = () => {
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      } else {
        stopTimerAndTracks();
        setRecording(false);
      }
    } catch {
      stopTimerAndTracks();
      setRecording(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setLastResult(null);
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Audio file must be under 10 MB.');
      e.target.value = '';
      return;
    }
    void uploadAndExtract(file, file.type || 'audio/webm');
    e.target.value = '';
  };

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FF8500]/12 text-[#FF8500] flex items-center justify-center shrink-0">
            <Mic className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base sm:text-lg leading-tight">
              {t(lang, 'voice.title')}
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5 leading-relaxed">
              {t(lang, 'voice.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!recording ? (
            <button
              type="button"
              disabled={processing}
              onClick={() => void startRecording()}
              className="gs-btn-primary h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {processing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{processing ? 'Transcribing…' : 'Start Recording'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="h-10 px-4 rounded-xl bg-[var(--sos)] text-[var(--sos-ink)] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span className="font-mono-data">Stop · {formatDuration(elapsedSec)}</span>
            </button>
          )}

          <button
            type="button"
            disabled={recording || processing}
            onClick={() => fileInputRef.current?.click()}
            className="h-10 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--card-subtle)] disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload audio</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </div>

      {recording && (
        <div className="rounded-xl border border-[var(--sos)]/40 bg-[var(--sos)]/8 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--sos)]">
            Listening — mention platform, date, city, order ID, and rupee loss if known.
          </span>
          <span className="font-mono-data text-[var(--muted)]">Max 02:00</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--sos)]/40 bg-[var(--sos)]/8 px-3.5 py-2.5 text-xs text-[var(--sos)] flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {lastResult && (
        <div className="rounded-2xl border border-[var(--verified)]/40 bg-[var(--surface)] p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--verified)]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Filled {appliedCount} form fields · Detected {langLabel(lastResult.detectedLanguage)}</span>
            </span>
            <span className="font-mono-data text-[10px] text-[var(--muted)] uppercase">Review before submitting</span>
          </div>
          <p className="text-[var(--ink)] leading-relaxed border-l-2 border-[var(--border-strong)] pl-3">
            {lastResult.transcript}
          </p>
          {lastResult.warning && (
            <p className="text-[var(--amber)] font-medium">{lastResult.warning}</p>
          )}
        </div>
      )}
    </section>
  );
};
