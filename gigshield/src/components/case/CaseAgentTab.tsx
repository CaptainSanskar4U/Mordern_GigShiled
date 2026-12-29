import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  Paperclip,
  PlaySquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  XCircle,
  Youtube,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  AgentChatMessage,
  AssignedAgent,
  CaseAnalysis,
} from '../../lib/ai-agent-logic';
import { EVIDENCE_CATEGORY_LABELS } from '../../lib/evidence-logic';
import { CertaintyLabel } from '../ui/Primitives';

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

export interface AgentCaseSlice {
  id: string;
  caseCode: string;
  evidence: Array<{ id: string; fileName: string }>;
  assignedAgent?: AssignedAgent;
  agentAnalysis?: CaseAnalysis;
  agentChat?: AgentChatMessage[];
  analysisOutdated?: boolean;
}

export const CaseAgentTab: React.FC<{
  record: AgentCaseSlice;
  onCaseUpdated: (updated: any) => void;
  onOpenEvidenceTab: () => void;
}> = ({ record, onCaseUpdated, onOpenEvidenceTab }) => {
  const { authFetch, lang, pushToast } = useApp();
  const [analyzing, setAnalyzing] = useState(false);
  const [refreshingVideos, setRefreshingVideos] = useState(false);
  const [togglingStepId, setTogglingStepId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState('');

  const agent = record.assignedAgent;
  const analysis = record.agentAnalysis;
  const chat = record.agentChat || [];
  const videos = analysis?.youtubeVideos || [];

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const prevChatLenRef = useRef<number>(chat.length);
  const recogRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (chat.length > prevChatLenRef.current && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
    prevChatLenRef.current = chat.length;
  }, [chat.length]);

  useEffect(() => {
    return () => {
      try {
        recogRef.current?.stop();
      } catch {}
    };
  }, []);

  const runReanalyze = async () => {
    setAnalyzing(true);
    try {
      const res = await authFetch(`/api/v1/cases/${encodeURIComponent(record.id)}/analyze`, {
        method: 'POST',
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast(d?.error?.message || 'Could not run case analysis.', 'error');
        return;
      }
      onCaseUpdated(d.case);
      pushToast(`Case analysis v${d.analysis.analysisVersion} updated.`, 'success');
    } catch {
      pushToast('Server unreachable. Try again when online.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const refreshVideos = async () => {
    setRefreshingVideos(true);
    try {
      const res = await authFetch(`/api/v1/cases/${encodeURIComponent(record.id)}/videos`, {
        method: 'POST',
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast(d?.error?.message || 'Could not refresh YouTube videos.', 'error');
        return;
      }
      onCaseUpdated(d.case);
      pushToast('Updated recommended complaint-filing videos.', 'success');
    } catch {
      pushToast('Server unreachable. Try again when online.', 'error');
    } finally {
      setRefreshingVideos(false);
    }
  };

  const toggleStep = async (stepId: string, nextDone: boolean) => {
    setTogglingStepId(stepId);
    try {
      const res = await authFetch(
        `/api/v1/cases/${encodeURIComponent(record.id)}/action-plan/${encodeURIComponent(stepId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ done: nextDone }),
        }
      );
      const d = await res.json();
      if (!res.ok) {
        pushToast(d?.error?.message || 'Could not update step.', 'error');
        return;
      }
      onCaseUpdated(d.case);
    } finally {
      setTogglingStepId(null);
    }
  };

  const sendChat = async (override?: string) => {
    const text = (override ?? chatInput).trim();
    if (!text || sendingChat) return;
    setChatInput('');
    setSendingChat(true);
    try {
      const res = await authFetch(`/api/v1/cases/${encodeURIComponent(record.id)}/agent-chat`, {
        method: 'POST',
        body: JSON.stringify({ message: text, language: lang }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast(d?.error?.message || 'Could not reach your AI agent.', 'error');
        return;
      }
      onCaseUpdated(d.case);
    } catch {
      pushToast('Could not send message right now.', 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const toggleVoice = () => {
    setMicNote('');
    if (listening) {
      recogRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setMicNote('Voice typing is not supported in this browser.');
      return;
    }
    try {
      const recog = new Ctor();
      recog.lang = lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN';
      recog.interimResults = true;
      recog.continuous = false;
      recog.onresult = (ev) => {
        let str = '';
        for (let i = 0; i < ev.results.length; i += 1) {
          str += ev.results[i][0]?.transcript || '';
        }
        setChatInput(str.trim());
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

  const steps = analysis?.actionPlan || [];
  const doneCount = steps.filter((s) => s.done).length;
  const pct = steps.length > 0 ? Math.round((doneCount / steps.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* 1. Assigned Specialist Banner */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#FF8500]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Assigned AI Specialist</span>
              </span>
              {analysis && (
                <span className="font-mono-data text-[var(--muted)]">
                  · v{analysis.analysisVersion} · {analysis.provider === 'gemini' ? 'Live Gemini AI' : 'Local Demo AI'}
                </span>
              )}
            </div>
            <h2 className="font-display font-bold text-2xl">
              {agent?.name || 'Case Strategy Specialist'}
            </h2>
            <p className="text-sm text-[var(--muted)] max-w-2xl leading-relaxed">
              {agent?.mission || 'Dedicated to analysing your incident details, reviewing evidence, and guiding your next steps.'}
            </p>
          </div>

          <button
            type="button"
            onClick={runReanalyze}
            disabled={analyzing}
            className={`h-11 px-5 rounded-xl font-semibold text-xs inline-flex items-center gap-2 cursor-pointer shrink-0 disabled:opacity-60 ${
              record.analysisOutdated
                ? 'bg-[#FF8500] text-white hover:bg-[#e57700]'
                : 'border border-[var(--border-strong)] bg-[var(--surface)] hover:border-[var(--ink)]'
            }`}
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            <span>{analyzing ? 'Analysing…' : 'Re-analyse case & evidence'}</span>
          </button>
        </div>

        {record.analysisOutdated && (
          <div className="rounded-xl border border-[#C87D0E]/40 bg-[#C87D0E]/10 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">
              Your evidence list changed since the last analysis. Re-analyse so your specialist incorporates every file.
            </span>
          </div>
        )}

        {steps.length > 0 && (
          <div className="pt-2 border-t border-[var(--border)]">
            <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
              <span>Guided action plan progress</span>
              <span className="font-mono-data">
                {doneCount} / {steps.length} steps complete ({pct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--border)] overflow-hidden">
              <div
                className="h-full bg-[var(--verified)] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {!analysis ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center space-y-3">
          <p className="text-sm text-[var(--muted)]">Run your specialist’s first deep analysis to generate a personalised action plan.</p>
          <button type="button" onClick={runReanalyze} disabled={analyzing} className="gs-btn-primary h-11 px-6 rounded-xl text-sm font-semibold cursor-pointer">
            {analyzing ? 'Analysing…' : 'Start analysis'}
          </button>
        </div>
      ) : (
        <>
          {/* 2. Executive Summary */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-2">
            <div className="text-xs font-mono-data uppercase tracking-wider text-[var(--muted)]">Executive summary</div>
            <p className="text-sm sm:text-base leading-relaxed">{analysis.executiveSummary}</p>
            <p className="text-[11px] text-[var(--muted)] pt-1">
              Last analysed {new Date(analysis.analyzedAt).toLocaleString()} across {analysis.evidenceCountAtAnalysis} evidence file{analysis.evidenceCountAtAnalysis === 1 ? '' : 's'}. AI guidance is informational only, not legal advice.
            </p>
          </div>

          {/* 3. Simple Explanation & Case Chatbox — Directly BELOW Executive Summary */}
          <section
            id="case-simple-chatbox"
            className="rounded-3xl border border-[#FF8500]/35 bg-[var(--card)] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--border)] bg-[#FF8500]/6 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <MessageCircle className="w-5 h-5 text-[#FF8500] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display font-bold text-lg">
                    What happened (in simple terms) & Case Chat
                  </h3>
                  <p className="text-xs text-[var(--muted)]">
                    A clear, jargon-free explanation of {record.caseCode} — ask follow-up questions anytime below.
                  </p>
                </div>
              </div>
            </div>

            <div
              ref={chatScrollRef}
              className="p-4 sm:p-5 space-y-3 max-h-[360px] overflow-y-auto"
            >
              {/* Highlighted plain-language opening bubble */}
              <div className="flex justify-start">
                <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-[#FF8500]/35 bg-[#FF8500]/10 px-4 py-3.5 text-sm leading-relaxed space-y-1">
                  <div className="text-[11px] font-mono-data uppercase tracking-wider font-bold text-[#FF8500]">
                    Simple explanation
                  </div>
                  <p className="text-[var(--ink)]">{analysis.plainSummary}</p>
                </div>
              </div>

              {chat.map((m) => (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                      m.role === 'user'
                        ? 'bg-[var(--navy)] text-white rounded-br-md'
                        : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--ink)] rounded-bl-md'
                    }`}
                  >
                    <div className="space-y-1.5">
                      {m.text.split('\n').map((rawLine, li) => {
                        const line = rawLine.trim();
                        if (!line) return <div key={li} className="h-1" />;
                        const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
                        const bulletMatch = line.match(/^[-*]\s+(.*)$/);
                        const renderInline = (str: string) =>
                          str.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                            part.startsWith('**') && part.endsWith('**') ? (
                              <strong key={idx}>{part.slice(2, -2)}</strong>
                            ) : (
                              <React.Fragment key={idx}>{part}</React.Fragment>
                            )
                          );
                        if (headingMatch) {
                          return (
                            <div key={li} className="font-semibold text-[var(--ink)] pt-1">
                              {renderInline(headingMatch[1])}
                            </div>
                          );
                        }
                        if (bulletMatch) {
                          return (
                            <div key={li} className="flex items-start gap-2 pl-1">
                              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-current opacity-50 shrink-0" />
                              <span>{renderInline(bulletMatch[1])}</span>
                            </div>
                          );
                        }
                        return <div key={li}>{renderInline(line)}</div>;
                      })}
                    </div>
                    {m.suggestReanalyze && m.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={runReanalyze}
                        disabled={analyzing}
                        className="text-xs font-semibold text-[#FF8500] inline-flex items-center gap-1 cursor-pointer hover:underline"
                      >
                        <RefreshCw className="w-3 h-3" /> Re-analyse case now
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {sendingChat && (
                <div className="flex justify-start">
                  <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] px-4 py-2.5 text-xs text-[var(--muted)] inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Thinking…</span>
                  </div>
                </div>
              )}
            </div>

            <div className="px-4 sm:px-5 pb-3 flex flex-wrap gap-2">
              {[
                'Explain what happened simply',
                'What should I do next?',
                'What mistakes should I avoid?',
                'I got a reply from the platform',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendChat(prompt)}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium hover:border-[#FF8500] cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <div className="p-3 sm:p-4 border-t border-[var(--border)] bg-[var(--surface)]/70 space-y-1.5">
              {micNote && (
                <p className="text-xs text-[var(--muted)] flex items-center gap-1 px-1">
                  <MicOff className="w-3.5 h-3.5" /> {micNote}
                </p>
              )}
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={toggleVoice}
                  aria-label={listening ? 'Stop voice input' : 'Speak question'}
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 cursor-pointer ${
                    listening
                      ? 'bg-[var(--sos)] text-[var(--sos-ink)]'
                      : 'bg-[var(--card)] border border-[var(--border-strong)] text-[#FF8500]'
                  }`}
                >
                  {listening ? <Square className="w-4 h-4" /> : <Mic className="w-5 h-5" />}
                </button>
                <input
                  id="agent-chat-input"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      sendChat();
                    }
                  }}
                  placeholder="Ask in simple terms about your case or next step…"
                  className="flex-1 h-11 px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8500]"
                />
                <button
                  type="button"
                  onClick={() => sendChat()}
                  disabled={sendingChat || !chatInput.trim()}
                  aria-label="Send question to AI Case Agent"
                  className="w-11 h-11 rounded-xl bg-[#FF8500] text-white flex items-center justify-center shrink-0 cursor-pointer hover:bg-[#e57700] disabled:opacity-45"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>

          {/* 4. Interactive Step-by-Step Action Plan */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-xl">Step-by-step action plan</h3>
              <span className="text-xs font-mono-data text-[var(--muted)]">Check off each step as you go</span>
            </div>
            <div className="space-y-3">
              {analysis.actionPlan.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  disabled={togglingStepId === step.id}
                  onClick={() => toggleStep(step.id, !step.done)}
                  className={`w-full text-left rounded-2xl border p-4 flex items-start gap-3.5 transition-colors cursor-pointer disabled:opacity-60 ${
                    step.done
                      ? 'border-[var(--verified)]/35 bg-[var(--verified)]/6'
                      : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--ink)]'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                      step.done
                        ? 'bg-[var(--verified)] border-[var(--verified)] text-white'
                        : 'border-[var(--border-strong)] bg-[var(--card)]'
                    }`}
                  >
                    {step.done && <Check className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`font-semibold text-sm ${step.done ? 'line-through text-[var(--muted)]' : ''}`}>
                        Step {step.stepNum}: {step.title}
                      </span>
                      <span
                        className={`text-[10px] font-mono-data uppercase font-bold ${
                          step.priority === 'now'
                            ? 'text-[#FF8500]'
                            : step.priority === 'soon'
                              ? 'text-[var(--ink)]'
                              : 'text-[var(--muted)]'
                        }`}
                      >
                        {step.priority}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted)] leading-relaxed">{step.detail}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 5. What to Do vs What to Avoid (with WHY) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[var(--verified)]/30 bg-[var(--card)] p-5 space-y-3">
              <div className="flex items-center gap-2 font-display font-bold text-lg text-[var(--verified)]">
                <CheckCircle2 className="w-5 h-5" />
                <span>What to do (and why)</span>
              </div>
              <ul className="space-y-3 text-sm">
                {analysis.doList.map((item, idx) => (
                  <li key={idx} className="pb-3 border-b border-[var(--border)] last:border-0 last:pb-0">
                    <div className="font-semibold leading-snug">{item.action}</div>
                    <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                      <strong className="text-[var(--ink)]">Why:</strong> {item.why}
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-[var(--sos)]/30 bg-[var(--card)] p-5 space-y-3">
              <div className="flex items-center gap-2 font-display font-bold text-lg text-[var(--sos)]">
                <XCircle className="w-5 h-5" />
                <span>What to avoid (and why)</span>
              </div>
              <ul className="space-y-3 text-sm">
                {analysis.avoidList.map((item, idx) => (
                  <li key={idx} className="pb-3 border-b border-[var(--border)] last:border-0 last:pb-0">
                    <div className="font-semibold leading-snug">{item.action}</div>
                    <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                      <strong className="text-[var(--ink)]">Why:</strong> {item.why}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 6. Evidence Review & Interpretation */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-xl">
                Evidence review ({analysis.evidenceReview.length})
              </h3>
              <button
                type="button"
                onClick={onOpenEvidenceTab}
                className="text-xs font-semibold text-[#FF8500] inline-flex items-center gap-1 cursor-pointer hover:underline"
              >
                <Paperclip className="w-3.5 h-3.5" /> Add or manage evidence
              </button>
            </div>
            {analysis.evidenceReview.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">
                No files were attached during analysis. Add screenshots, audio, video, PDFs, or text records in Evidence Vault, then click Re-analyse.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {analysis.evidenceReview.map((ev) => (
                  <div
                    key={ev.evidenceId}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono-data uppercase text-[var(--muted)]">
                          {EVIDENCE_CATEGORY_LABELS[ev.category] || 'Supporting file'}
                        </div>
                        <div className="font-semibold text-sm text-[var(--ink)] break-all mt-0.5">
                          {ev.fileName}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-mono-data uppercase font-bold shrink-0 ${
                          ev.strength === 'strong'
                            ? 'text-[var(--verified)]'
                            : ev.strength === 'needs_context'
                              ? 'text-[#C87D0E]'
                              : 'text-[var(--muted)]'
                        }`}
                      >
                        {ev.strength.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[var(--ink)]/90 leading-relaxed">{ev.interpretation}</p>
                    <p className="text-[var(--muted)] leading-relaxed">
                      <strong className="text-[var(--ink)]">How to use:</strong> {ev.howToUse}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 7. Risks + Missing Info + Key Facts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
              <div className="flex items-center gap-2 font-display font-bold text-lg">
                <ShieldAlert className="w-5 h-5 text-[#C87D0E]" />
                <span>Potential risks</span>
              </div>
              <div className="space-y-2.5 text-xs">
                {analysis.risks.map((r, idx) => (
                  <div key={idx} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm">{r.title}</span>
                      <span
                        className={`font-mono-data uppercase text-[10px] font-bold ${
                          r.severity === 'high'
                            ? 'text-[var(--sos)]'
                            : r.severity === 'medium'
                              ? 'text-[#C87D0E]'
                              : 'text-[var(--muted)]'
                        }`}
                      >
                        {r.severity}
                      </span>
                    </div>
                    <p className="text-[var(--muted)] leading-relaxed">{r.explanation}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-display font-bold text-lg">
                  <AlertTriangle className="w-5 h-5 text-[#FF8500]" />
                  <span>Missing information</span>
                </div>
                {analysis.missingInfo.length === 0 ? (
                  <p className="text-xs text-[var(--verified)] font-medium">All essential incident fields appear to be present.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs text-[var(--muted)] list-disc pl-4 leading-relaxed">
                    {analysis.missingInfo.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-3 border-t border-[var(--border)] space-y-2">
                <div className="text-xs font-mono-data uppercase tracking-wider text-[var(--muted)]">Key facts</div>
                <div className="space-y-2 text-xs">
                  {analysis.keyFacts.map((f, i) => (
                    <div key={i} className="flex items-start justify-between gap-3">
                      <span className="text-[var(--muted)] shrink-0">{f.label}</span>
                      <div className="text-right space-y-0.5 min-w-0">
                        <div className="font-semibold break-words">{f.value}</div>
                        <CertaintyLabel level={f.certainty} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 8. Very Bottom: AI-Reviewed YouTube Help Videos */}
          <section
            id="case-youtube-videos"
            className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 max-w-2xl">
                <div className="w-10 h-10 rounded-xl bg-red-600/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                  <Youtube className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-xl">
                    Recommended YouTube Videos: How to File Your Complaint Properly
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
                    Your AI agent reviewed {record.caseCode} and selected relevant YouTube guides to help you understand how to file a clear, properly documented complaint.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={refreshVideos}
                disabled={refreshingVideos}
                className="h-10 px-4 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--ink)] disabled:opacity-60 shrink-0"
              >
                {refreshingVideos ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{refreshingVideos ? 'Searching…' : 'Refresh videos'}</span>
              </button>
            </div>

            {videos.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">
                No videos loaded yet. Tap “Refresh videos” so your AI agent searches for guides tailored to this case.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {videos.map((vid, idx) => (
                  <a
                    key={`${vid.url}-${idx}`}
                    href={vid.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col justify-between gap-3 hover:border-red-500/60 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono-data uppercase tracking-wider">
                        <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-bold">
                          <PlaySquare className="w-3.5 h-3.5" />
                          <span>{vid.isDirectVideo ? 'Direct YouTube Video' : 'YouTube Video Search'}</span>
                        </span>
                        <span className="text-[var(--muted)]">{vid.isDirectVideo ? (vid.channel || 'YouTube') : 'Topic guide'}</span>
                      </div>
                      <h4 className="font-display font-bold text-sm sm:text-base leading-snug group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors">
                        {vid.title}
                      </h4>
                      <p className="text-xs text-[var(--muted)] leading-relaxed">{vid.reason}</p>
                    </div>

                    <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-xs font-semibold text-[#FF8500]">
                      <span>{vid.isDirectVideo ? 'Watch on YouTube' : 'Search on YouTube'}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </div>
                  </a>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
