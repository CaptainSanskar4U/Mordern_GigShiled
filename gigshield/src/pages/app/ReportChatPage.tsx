import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Film,
  FolderPlus,
  Hash,
  HelpCircle,
  Loader2,
  MapPin,
  MessageSquareText,
  Mic,
  MicOff,
  Paperclip,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { assignSpecialistAgent } from '../../lib/ai-agent-logic';
import { CASE_CATEGORY_LABELS, detectUrgentDanger } from '../../lib/case-logic';
import { uploadEvidenceBlobWithProgress } from '../../lib/evidence-upload';
import type { CaseCategory } from '../../lib/validators';
import {
  EvidenceUploader,
  revokeStagedItem,
  type StagedEvidenceItem,
} from '../../components/evidence/EvidenceUploader';
import {
  VoiceIntakePanel,
  type VoiceExtractionPayload,
} from '../../components/intake/VoiceIntakePanel';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const CATEGORY_OPTIONS: Array<{
  id: CaseCategory;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'false_complaint',
    label: 'False complaint',
    hint: 'Wrongly accused of missing item, rude behaviour, or fake rating.',
    icon: Scale,
  },
  {
    id: 'id_suspended',
    label: 'ID suspended',
    hint: 'Work account blocked, deactivated, or locked without clear reason.',
    icon: Ban,
  },
  {
    id: 'payment_withheld',
    label: 'Payment withheld',
    hint: 'Missing payout, unfair penalty, deduction, or unpaid incentive.',
    icon: Wallet,
  },
  {
    id: 'assault_threat',
    label: 'Assaulted or threatened',
    hint: 'Harassment, intimidation, physical danger, or abusive behaviour.',
    icon: ShieldAlert,
  },
  {
    id: 'other',
    label: 'Other issue',
    hint: 'Any other workplace, app, merchant, or customer incident.',
    icon: HelpCircle,
  },
];

const QUICK_PLATFORMS = ['Swiggy', 'Zomato', 'Uber', 'Ola', 'Rapido', 'Blinkit', 'Zepto', 'Other'];

const QUICK_IMPACTS = [
  'My ID is blocked from working',
  'Payout or incentive was deducted',
  'I received a warning notice',
  'I lost trips / earnings today',
  'I felt unsafe or threatened',
];

const EVIDENCE_PROMPTS = [
  { icon: Film, title: 'Videos & recordings', desc: 'Dashcam clips, phone videos, or screen recordings.' },
  { icon: Mic, title: 'Audio & voice notes', desc: 'Call recordings, voice notes, or recorded statements.' },
  { icon: Camera, title: 'Photos & images', desc: 'Scene photos, damage, delivery handoff, or ID notices.' },
  { icon: MessageSquareText, title: 'Screenshots & chats', desc: 'Text messages, WhatsApp/SMS chats, alerts, or call logs.' },
  { icon: FileText, title: 'Documents & PDFs', desc: 'Receipts, bills, payout slips, notices, or medical PDFs.' },
  { icon: FolderPlus, title: 'Written records & other files', desc: 'Emails, contracts, notes, logs, or any other proof.' },
];

type ReportPhase = 'form' | 'evidence' | 'submitting';

export const ReportChatPage: React.FC = () => {
  const { authFetch, token, lang, navigate, pushToast } = useApp();

  const [phase, setPhase] = useState<ReportPhase>('form');
  const [category, setCategory] = useState<CaseCategory>('false_complaint');
  const [platform, setPlatform] = useState('');
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [incidentDate, setIncidentDate] = useState('');
  const [incidentTime, setIncidentTime] = useState('');
  const [location, setLocation] = useState('');
  const [orderOrTripId, setOrderOrTripId] = useState('');
  const [impact, setImpact] = useState('');
  const [description, setDescription] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState('');

  const [stagedEvidence, setStagedEvidence] = useState<StagedEvidenceItem[]>([]);
  const [submittingStep, setSubmittingStep] = useState('');
  const [submittingStage, setSubmittingStage] = useState(0);
  const [submitError, setSubmitError] = useState('');

  const recogRef = useRef<SpeechRecognitionInstance | null>(null);
  const stagedRef = useRef<StagedEvidenceItem[]>([]);

  useEffect(() => {
    stagedRef.current = stagedEvidence;
  }, [stagedEvidence]);

  useEffect(() => {
    return () => {
      stagedRef.current.forEach(revokeStagedItem);
      try {
        recogRef.current?.stop();
      } catch {}
    };
  }, []);

  // Auto-suggest an editable incident title until the user edits it manually
  useEffect(() => {
    if (titleTouched) return;
    const label = CASE_CATEGORY_LABELS[category] || 'Incident report';
    const plat = platform.trim();
    setTitle(plat ? `${label} — ${plat}` : label);
  }, [category, platform, titleTouched]);

  const urgentDanger = useMemo(
    () => category === 'assault_threat' || detectUrgentDanger(`${title} ${impact} ${description}`),
    [category, title, impact, description]
  );

  const completionPct = useMemo(() => {
    let score = 0;
    if (category) score += 15;
    if (platform.trim().length >= 2) score += 20;
    if (incidentDate.trim()) score += 15;
    if (location.trim().length >= 2 || orderOrTripId.trim().length >= 2) score += 10;
    if (impact.trim().length >= 3) score += 15;
    if (description.trim().length >= 20) score += 25;
    else if (description.trim().length >= 8) score += 10;
    return Math.min(100, score);
  }, [category, platform, incidentDate, location, orderOrTripId, impact, description]);

  const previewSpecialist = assignSpecialistAgent(category);

  const toggleVoice = () => {
    setMicNote('');
    if (listening) {
      recogRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setMicNote('Voice typing is not supported in this browser. Type your details instead.');
      return;
    }
    try {
      const recog = new Ctor();
      recog.lang = lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN';
      recog.interimResults = true;
      recog.continuous = false;
      const baseText = description.trim();
      recog.onresult = (ev) => {
        let transcript = '';
        for (let i = 0; i < ev.results.length; i += 1) {
          transcript += ev.results[i][0]?.transcript || '';
        }
        const merged = [baseText, transcript.trim()].filter(Boolean).join(' ');
        setDescription(merged);
      };
      recog.onerror = () => {
        setMicNote('Microphone unavailable or permission denied.');
        setListening(false);
      };
      recog.onend = () => setListening(false);
      recogRef.current = recog;
      recog.start();
      setListening(true);
    } catch {
      setMicNote('Could not start microphone.');
    }
  };

  const handleApplyVoiceExtraction = (payload: VoiceExtractionPayload) => {
    if (payload.category) setCategory(payload.category);
    if (payload.platform) setPlatform(payload.platform);
    if (payload.incidentDate) setIncidentDate(payload.incidentDate);
    if (payload.incidentTime) setIncidentTime(payload.incidentTime);
    if (payload.location) setLocation(payload.location);
    if (payload.orderOrTripId) setOrderOrTripId(payload.orderOrTripId);
    if (payload.impact) setImpact(payload.impact);
    if (payload.title) {
      setTitle(payload.title);
      setTitleTouched(true);
    }
    if (payload.summary) setDescription(payload.summary);
    setFormErrors({});
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};
    if (!platform.trim()) {
      errs.platform = 'Select or enter the platform or company involved.';
    }
    if (title.trim().length < 4) {
      errs.title = 'Enter a short title (at least 4 characters).';
    }
    if (!incidentDate.trim()) {
      errs.incidentDate = 'Choose the date (or closest estimate) when this happened.';
    }
    if (description.trim().length < 15) {
      errs.description = 'Please share a brief description of what happened (at least 15 characters).';
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleProceedToEvidence = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!validateForm()) {
      pushToast('Please fill in the highlighted required fields.', 'error');
      return;
    }
    setPhase('evidence');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSubmitAndAssign = async () => {
    setSubmitError('');
    const summaryText = description.trim();
    if (summaryText.length < 10) {
      setSubmitError('Please go back to the form and describe what happened first.');
      return;
    }

    const derivedTitle =
      title.trim() ||
      `${CASE_CATEGORY_LABELS[category] || 'Incident report'}${platform.trim() ? ` — ${platform.trim()}` : ''}`.slice(
        0,
        120
      );

    const structuredEntry = [
      `Issue: ${CASE_CATEGORY_LABELS[category] || category}`,
      platform.trim() ? `Platform: ${platform.trim()}` : '',
      incidentDate ? `Date: ${incidentDate}${incidentTime ? ` at ${incidentTime}` : ''}` : '',
      location.trim() ? `Location: ${location.trim()}` : '',
      orderOrTripId.trim() ? `Order/Trip ID: ${orderOrTripId.trim()}` : '',
      impact.trim() ? `Impact: ${impact.trim()}` : '',
      `Details: ${summaryText}`,
    ]
      .filter(Boolean)
      .join('\n');

    setPhase('submitting');
    setSubmittingStage(1);
    setSubmittingStep('Creating your private case file…');

    try {
      const createRes = await authFetch('/api/v1/cases', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title: derivedTitle,
          summary: summaryText,
          incidentDate: incidentDate || undefined,
          incidentTime: incidentTime || undefined,
          location: location.trim() || undefined,
          platform: platform.trim() || undefined,
          orderOrTripId: orderOrTripId.trim() || undefined,
          impact: impact.trim() || undefined,
          intakeTranscript: [
            {
              role: 'user',
              text: structuredEntry,
              at: new Date().toISOString(),
            },
          ],
          language: lang,
          source: 'form',
        }),
      });
      const createData = await createRes.json();
      if (!createRes.ok) {
        setPhase('evidence');
        setSubmitError(createData?.error?.message || 'Could not create your case.');
        return;
      }

      const caseId = createData.case.id as string;

      // Upload every attached evidence file with real progress + SHA-256 verification
      setSubmittingStage(2);
      const pendingFiles = stagedEvidence.filter((it) => it.status !== 'done');
      for (let idx = 0; idx < pendingFiles.length; idx += 1) {
        const item = pendingFiles[idx];
        setSubmittingStep(`Encrypting & uploading evidence (${idx + 1}/${pendingFiles.length}): ${item.fileName}…`);
        setStagedEvidence((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, status: 'uploading', progress: 5 } : it))
        );
        try {
          await uploadEvidenceBlobWithProgress({
            caseId,
            file: item.file,
            category: item.category,
            notes: item.notes,
            sha256: item.sha256,
            token: token || '',
            onProgress: (pct) => {
              setStagedEvidence((prev) =>
                prev.map((it) => (it.id === item.id ? { ...it, progress: pct } : it))
              );
            },
          });
          setStagedEvidence((prev) =>
            prev.map((it) => (it.id === item.id ? { ...it, status: 'done', progress: 100 } : it))
          );
        } catch {
          setStagedEvidence((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? { ...it, status: 'error', error: 'Upload failed — you can re-add it inside Evidence Vault.' }
                : it
            )
          );
        }
      }

      setSubmittingStage(3);
      setSubmittingStep(`Assigning ${previewSpecialist.name}…`);
      await new Promise((r) => setTimeout(r, 350));

      setSubmittingStage(4);
      setSubmittingStep('Analysing your case, finding helpful videos & preparing your plan…');
      await authFetch(`/api/v1/cases/${encodeURIComponent(caseId)}/analyze`, {
        method: 'POST',
      });

      stagedEvidence.forEach(revokeStagedItem);
      pushToast(`Case created and assigned to ${previewSpecialist.name}.`, 'success');
      navigate(`/cases/${caseId}`, { replace: true });
    } catch {
      setPhase('evidence');
      setSubmitError('Network error while submitting your case. Please try again.');
    }
  };

  const stepItems = [
    { num: 1, label: 'Email Login', done: true, active: false },
    { num: 2, label: 'Incident Form', done: phase !== 'form', active: phase === 'form' },
    { num: 3, label: 'Upload All Evidence', done: phase === 'submitting', active: phase === 'evidence' },
    { num: 4, label: 'Assign AI Agent', done: false, active: phase === 'submitting' },
  ];

  const summaryRows = [
    { label: 'Category', value: CASE_CATEGORY_LABELS[category] || 'Not set' },
    { label: 'Platform', value: platform.trim() },
    { label: 'Date / time', value: [incidentDate, incidentTime].filter(Boolean).join(' · ') },
    { label: 'Location', value: location.trim() },
    { label: 'Order / trip ID', value: orderOrTripId.trim() },
    { label: 'Impact', value: impact.trim() },
  ];

  return (
    <div className="space-y-6">
      {/* Clear 4-stage intake progress bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
              {phase === 'form'
                ? 'Report an Issue'
                : phase === 'evidence'
                  ? 'Add Your Proof'
                  : 'Preparing Your Case Summary'}
            </h1>
            <p className="text-sm text-[var(--muted)] mt-0.5">
              {phase === 'form'
                ? 'Speak what happened above, or fill in the simple steps below.'
                : phase === 'evidence'
                  ? 'Attach any photos, screenshots, voice notes, or receipts that support your report.'
                  : 'Saving your details safely and preparing your next steps.'}
            </p>
          </div>
          {phase === 'form' && (
            <span className="text-xs font-mono-data text-[var(--muted)]">
              Form {completionPct}% complete
            </span>
          )}
        </div>

        <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2" aria-label="Reporting progress">
          {stepItems.map((s) => (
            <li
              key={s.num}
              className={`rounded-xl border px-3 py-2 flex items-center gap-2 text-xs font-semibold ${
                s.active
                  ? 'border-[#FF8500] bg-[#FF8500]/10 text-[var(--ink)]'
                  : s.done
                    ? 'border-[var(--verified)]/35 bg-[var(--verified)]/6 text-[var(--verified)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)]'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  s.active
                    ? 'bg-[#FF8500] text-white'
                    : s.done
                      ? 'bg-[var(--verified)] text-white'
                      : 'bg-[var(--border)] text-[var(--muted)]'
                }`}
              >
                {s.done ? <Check className="w-3 h-3" /> : s.num}
              </span>
              <span className="truncate">{s.label}</span>
            </li>
          ))}
        </ol>
      </div>

      {/* Urgent danger SOS banner */}
      {urgentDanger && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--sos)] bg-[var(--sos)]/10 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[var(--sos)] shrink-0 mt-0.5" />
            <div className="text-sm">
              <div className="font-bold text-[var(--sos)]">Immediate safety alert</div>
              <p className="text-[var(--ink)]/90">
                If you are in danger right now, dial <strong>112</strong> or open Emergency SOS before completing this form.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/sos')}
            className="h-10 px-4 rounded-xl bg-[var(--sos)] text-[var(--sos-ink)] text-xs font-bold cursor-pointer"
          >
            Open SOS (112)
          </button>
        </div>
      )}

      {/* PHASE 1 (Step 2): Structured Automated Guided Form */}
      {phase === 'form' && (
        <div className="space-y-5">
          <VoiceIntakePanel onApplyExtraction={handleApplyVoiceExtraction} />
          <form onSubmit={handleProceedToEvidence} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-5">
            {/* Section 1: Issue type & platform */}
            <section className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#FF8500] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <h2 className="font-display font-bold text-lg">What kind of issue happened?</h2>
                  <p className="text-xs text-[var(--muted)]">Choose the option that best matches your situation.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {CATEGORY_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = category === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCategory(opt.id)}
                      aria-pressed={active}
                      className={`text-left rounded-2xl border p-3.5 transition-colors cursor-pointer space-y-1.5 ${
                        active
                          ? 'border-[#FF8500] bg-[#FF8500]/10'
                          : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--ink)]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            active ? 'bg-[#FF8500] text-white' : 'bg-[var(--card)] text-[var(--ink)] border border-[var(--border)]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        {active && <CheckCircle2 className="w-4 h-4 text-[#FF8500]" />}
                      </div>
                      <div className="font-semibold text-sm">{opt.label}</div>
                      <p className="text-[11px] text-[var(--muted)] leading-snug">{opt.hint}</p>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-[var(--border)]">
                <label htmlFor="incident-platform" className="block text-sm font-semibold">
                  Platform or company <span className="text-[var(--sos)]">*</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {QUICK_PLATFORMS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setPlatform(p === 'Other' ? '' : p);
                        setFormErrors((prev) => ({ ...prev, platform: '' }));
                      }}
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        platform.trim().toLowerCase() === p.toLowerCase()
                          ? 'border-[#FF8500] bg-[#FF8500]/12 text-[#FF8500]'
                          : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--ink)]/50'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <input
                  id="incident-platform"
                  type="text"
                  value={platform}
                  onChange={(e) => {
                    setPlatform(e.target.value);
                    setFormErrors((prev) => ({ ...prev, platform: '' }));
                  }}
                  placeholder="Type app or company name (e.g., Swiggy, Zomato, Uber)"
                  className={`w-full h-11 px-3.5 rounded-xl border bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500] ${
                    formErrors.platform ? 'border-[var(--sos)]' : 'border-[var(--border-strong)]'
                  }`}
                />
                {formErrors.platform && <p className="text-xs text-[var(--sos)] font-medium">{formErrors.platform}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="incident-title" className="block text-sm font-semibold">
                  Case title <span className="text-xs font-normal text-[var(--muted)]">(auto-suggested, editable)</span>
                </label>
                <input
                  id="incident-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitleTouched(true);
                    setTitle(e.target.value);
                    setFormErrors((prev) => ({ ...prev, title: '' }));
                  }}
                  placeholder="Short headline for your case"
                  className={`w-full h-11 px-3.5 rounded-xl border bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500] ${
                    formErrors.title ? 'border-[var(--sos)]' : 'border-[var(--border-strong)]'
                  }`}
                />
                {formErrors.title && <p className="text-xs text-[var(--sos)] font-medium">{formErrors.title}</p>}
              </div>
            </section>

            {/* Section 2: When, where & impact */}
            <section className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#FF8500] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                  2
                </span>
                <div>
                  <h2 className="font-display font-bold text-lg">When, where & what was affected?</h2>
                  <p className="text-xs text-[var(--muted)]">These facts build your accurate complaint timeline.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="incident-date" className="flex items-center gap-1.5 text-sm font-semibold">
                    <Calendar className="w-4 h-4 text-[#FF8500]" />
                    <span>Date of incident <span className="text-[var(--sos)]">*</span></span>
                  </label>
                  <input
                    id="incident-date"
                    type="date"
                    value={incidentDate}
                    onChange={(e) => {
                      setIncidentDate(e.target.value);
                      setFormErrors((prev) => ({ ...prev, incidentDate: '' }));
                    }}
                    className={`w-full h-11 px-3.5 rounded-xl border bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500] ${
                      formErrors.incidentDate ? 'border-[var(--sos)]' : 'border-[var(--border-strong)]'
                    }`}
                  />
                  {formErrors.incidentDate && (
                    <p className="text-xs text-[var(--sos)] font-medium">{formErrors.incidentDate}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="incident-time" className="flex items-center gap-1.5 text-sm font-semibold">
                    <Clock className="w-4 h-4 text-[var(--muted)]" />
                    <span>Approximate time <span className="text-xs font-normal text-[var(--muted)]">(optional)</span></span>
                  </label>
                  <input
                    id="incident-time"
                    type="time"
                    value={incidentTime}
                    onChange={(e) => setIncidentTime(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="incident-location" className="flex items-center gap-1.5 text-sm font-semibold">
                    <MapPin className="w-4 h-4 text-[var(--muted)]" />
                    <span>City / area / location <span className="text-xs font-normal text-[var(--muted)]">(optional)</span></span>
                  </label>
                  <input
                    id="incident-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., Kothrud, Pune"
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="incident-order-id" className="flex items-center gap-1.5 text-sm font-semibold">
                    <Hash className="w-4 h-4 text-[var(--muted)]" />
                    <span>Order / trip / ticket ID <span className="text-xs font-normal text-[var(--muted)]">(optional)</span></span>
                  </label>
                  <input
                    id="incident-order-id"
                    type="text"
                    value={orderOrTripId}
                    onChange={(e) => setOrderOrTripId(e.target.value)}
                    placeholder="e.g., ORD-4821 or ticket number"
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500]"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label htmlFor="incident-impact" className="block text-sm font-semibold">
                  How has this affected you? <span className="text-xs font-normal text-[var(--muted)]">(optional)</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {QUICK_IMPACTS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setImpact(item)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer text-left ${
                        impact === item
                          ? 'border-[#FF8500] bg-[#FF8500]/12 text-[#FF8500]'
                          : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--ink)]/50'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <input
                  id="incident-impact"
                  type="text"
                  value={impact}
                  onChange={(e) => setImpact(e.target.value)}
                  placeholder="Or write exact impact (e.g., ₹1,200 deducted from weekly payout)"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500]"
                />
              </div>
            </section>

            {/* Section 3: Full description */}
            <section className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-[#FF8500] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div>
                    <h2 className="font-display font-bold text-lg">
                      Describe what happened <span className="text-[var(--sos)]">*</span>
                    </h2>
                    <p className="text-xs text-[var(--muted)]">Type in simple words or tap the microphone to dictate.</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={toggleVoice}
                  aria-label={listening ? 'Stop voice dictation' : 'Use voice typing'}
                  className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    listening
                      ? 'bg-[var(--sos)] text-[var(--sos-ink)]'
                      : 'border border-[var(--border-strong)] bg-[var(--surface)] text-[#FF8500] hover:border-[#FF8500]'
                  }`}
                >
                  {listening ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{listening ? 'Stop speaking' : 'Voice type'}</span>
                </button>
              </div>

              {micNote && (
                <p className="text-xs text-[var(--muted)] flex items-center gap-1">
                  <MicOff className="w-3.5 h-3.5" /> {micNote}
                </p>
              )}

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs text-[var(--muted)] space-y-1">
                <div className="font-semibold text-[var(--ink)] flex items-center gap-1.5">
                  <ClipboardList className="w-3.5 h-3.5 text-[#FF8500]" />
                  <span>Helpful details to include:</span>
                </div>
                <ul className="list-disc pl-5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5">
                  <li>What started the incident</li>
                  <li>What you did step by step</li>
                  <li>What the customer, merchant, or app said</li>
                  <li>Any witness, notice, or proof you have</li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <textarea
                  id="incident-description"
                  rows={5}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setFormErrors((prev) => ({ ...prev, description: '' }));
                  }}
                  placeholder={
                    listening
                      ? 'Listening… speak clearly about what happened from start to finish.'
                      : 'Explain what happened from start to finish in your own words…'
                  }
                  className={`w-full py-3 px-3.5 rounded-xl border bg-[var(--surface)] text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-[#FF8500] ${
                    formErrors.description ? 'border-[var(--sos)]' : 'border-[var(--border-strong)]'
                  }`}
                />
                <div className="flex items-center justify-between gap-2 text-xs">
                  {formErrors.description ? (
                    <span className="text-[var(--sos)] font-medium">{formErrors.description}</span>
                  ) : (
                    <span className="text-[var(--muted)]">Your details stay private inside your account.</span>
                  )}
                  <span className="font-mono-data text-[var(--muted)] shrink-0">
                    {description.trim().length} chars
                  </span>
                </div>
              </div>
            </section>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--muted)]">
                Next step: attach optional photos, screenshots, videos, audio clips, PDFs, or written records.
              </p>
              <button
                type="submit"
                className="gs-btn-primary h-12 px-6 rounded-xl font-display font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Paperclip className="w-4 h-4" />
                <span>Continue to Upload All Evidence</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Automated Case Summary Sidebar */}
          <aside className="lg:col-span-4 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4 lg:sticky lg:top-20">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-[#FF8500]">
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Case details checklist</span>
                </span>
                <span className="font-mono-data">{completionPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--border)] overflow-hidden">
                <div
                  className="h-full bg-[#FF8500] transition-all duration-300"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>

            <dl className="space-y-2.5 text-xs pt-1">
              {summaryRows.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-3">
                  <dt className="text-[var(--muted)] shrink-0">{row.label}</dt>
                  <dd
                    className={`text-right font-semibold break-words ${
                      row.value ? 'text-[var(--ink)]' : 'text-[var(--muted)] font-normal'
                    }`}
                  >
                    {row.value || 'Not added yet'}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="pt-3 border-t border-[var(--border)] space-y-1.5">
              <div className="text-[11px] font-mono-data uppercase tracking-wider text-[var(--muted)]">
                Assigned specialist match
              </div>
              <div className="text-sm font-bold">{previewSpecialist.name}</div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">{previewSpecialist.specialty}</p>
            </div>
          </aside>
        </form>
        </div>
      )}

      {/* PHASE 2 (Step 3): Dedicated FULL-SCREEN Upload All Evidence Step */}
      {phase === 'evidence' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FF8500]">
                  <Paperclip className="w-4 h-4" />
                  <span>Step 3 · Evidence Collection</span>
                </div>
                <h2 className="font-display font-bold text-xl">
                  Attach every piece of evidence you have
                </h2>
                <p className="text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
                  Before assigning <strong>{previewSpecialist.name}</strong>, upload all relevant files below. Evidence is <strong>optional</strong>, but helps strengthen your AI specialist’s analysis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhase('form')}
                className="h-9 px-3.5 rounded-xl border border-[var(--border-strong)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--surface)]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to incident form</span>
              </button>
            </div>

            {/* Explicit checklist of all 6 evidence categories */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {EVIDENCE_PROMPTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-lg bg-[#FF8500]/12 text-[#FF8500] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-xs sm:text-sm">{item.title}</div>
                      <p className="text-[11px] text-[var(--muted)] mt-0.5 leading-snug">{item.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <EvidenceUploader
            items={stagedEvidence}
            onChange={setStagedEvidence}
            heading="Upload All Supporting Evidence"
            compact={true}
          />

          {submitError && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--sos)]/40 bg-[var(--sos)]/8 p-4 text-sm text-[var(--sos)] font-medium"
            >
              {submitError}
            </div>
          )}

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
              <ShieldCheck className="w-4 h-4 text-[var(--verified)] shrink-0" />
              <span>
                {stagedEvidence.length > 0
                  ? `${stagedEvidence.length} file${stagedEvidence.length === 1 ? '' : 's'} ready to encrypt and send to your assigned AI specialist.`
                  : 'No files attached yet — you can submit now and upload files later inside Evidence Vault.'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => setPhase('form')}
                className="h-12 px-5 rounded-xl border border-[var(--border-strong)] text-sm font-semibold cursor-pointer hover:bg-[var(--surface)]"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleSubmitAndAssign}
                className="gs-btn-primary h-12 px-6 rounded-xl font-display font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Submit Case & Assign AI Agent</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PHASE 3 (Step 4): Automatic Case Creation & Specialist AI Agent Assignment */}
      {phase === 'submitting' && (
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-8 sm:p-12 max-w-2xl mx-auto text-center space-y-6">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FF8500]/12 text-[#FF8500] flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-2xl">Setting up your specialist case workspace</h2>
            <p className="text-sm text-[var(--muted)]">{submittingStep}</p>
          </div>

          <ol className="text-left max-w-md mx-auto space-y-2.5 text-sm pt-2">
            {[
              { id: 1, label: 'Creating private case record' },
              {
                id: 2,
                label:
                  stagedEvidence.length > 0
                    ? `Encrypting & uploading ${stagedEvidence.length} evidence file${stagedEvidence.length === 1 ? '' : 's'}`
                    : 'Preparing your Evidence Vault',
              },
              { id: 3, label: `Assigning ${previewSpecialist.name}` },
              { id: 4, label: 'Running deep case analysis & finding help videos' },
            ].map((item) => {
              const done = submittingStage > item.id;
              const active = submittingStage === item.id;
              return (
                <li
                  key={item.id}
                  className={`rounded-xl border px-4 py-3 flex items-center gap-3 ${
                    active
                      ? 'border-[#FF8500] bg-[#FF8500]/8 font-semibold'
                      : done
                        ? 'border-[var(--verified)]/30 bg-[var(--verified)]/6 text-[var(--verified)]'
                        : 'border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : active ? (
                    <Loader2 className="w-4 h-4 shrink-0 animate-spin text-[#FF8500]" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-current shrink-0 opacity-40" />
                  )}
                  <span>{item.label}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
};
