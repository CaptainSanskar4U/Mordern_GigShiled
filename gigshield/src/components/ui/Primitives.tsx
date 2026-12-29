import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  HelpCircle,
  Sparkles,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import type { CertaintyLevel } from '../../lib/validators';

export const GigShieldLogo: React.FC<{
  variant?: 'full' | 'reversed' | 'mono';
  className?: string;
}> = ({ variant = 'full', className = '' }) => {
  const strokeMain =
    variant === 'reversed' ? '#F2F5FA' : variant === 'mono' ? 'currentColor' : '#132A4A';
  const strokeRoute = variant === 'mono' ? 'currentColor' : variant === 'reversed' ? '#FFB84D' : '#F2A93B';
  const textMain = variant === 'reversed' ? 'text-[#F2F5FA]' : 'text-[var(--ink)]';

  return (
    <span className={`inline-flex items-center gap-2 select-none whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="30"
        height="34"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M32 6L52 14V30C52 44.5 43.2 53.5 32 58C20.8 53.5 12 44.5 12 30V14L32 6Z"
          stroke={strokeMain}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M22 25H34C38.4 25 40 28 40 31C40 35 36.8 38 32 38H28C24.8 38 23 40 23 42.5C23 44.5 24.8 46 27 46H37"
          stroke={strokeRoute}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="38" cy="46" r="3.8" fill={strokeRoute} />
      </svg>
      <span className={`font-display font-bold text-[1.2rem] tracking-tight ${textMain}`}>
        Gig<span className={variant === 'reversed' ? 'text-[#FFB84D]' : 'text-[#C87D0E] dark:text-[#FFB84D]'}>Shield</span>
      </span>
    </span>
  );
};

export const CertaintyLabel: React.FC<{ level: CertaintyLevel }> = ({ level }) => {
  const config: Record<CertaintyLevel, { label: string; icon: React.ReactNode; cls: string }> = {
    verified: {
      label: 'Verified',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      cls: 'text-[var(--verified)]',
    },
    you_said: {
      label: 'You said',
      icon: <UserCheck className="w-3.5 h-3.5" />,
      cls: 'text-[var(--ink)]',
    },
    ai_reading: {
      label: 'AI reading',
      icon: <Sparkles className="w-3.5 h-3.5" />,
      cls: 'text-[#8C5600] dark:text-[#FFB84D]',
    },
    unknown: {
      label: 'Unknown',
      icon: <HelpCircle className="w-3.5 h-3.5" />,
      cls: 'text-[var(--muted)]',
    },
  };
  const c = config[level];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${c.cls}`}>
      {c.icon}
      <span>{c.label}</span>
    </span>
  );
};

export const DemoTag: React.FC<{ label?: string }> = ({ label = 'Sample' }) => (
  <span className="inline-flex items-center gap-1 text-[11px] font-semibold font-mono-data uppercase tracking-wide text-[#8C5600] dark:text-[#FFB84D]">
    {label}
  </span>
);

export const EmptyState: React.FC<{
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, body, actionLabel, onAction }) => (
  <div className="border border-dashed border-[var(--border-strong)] rounded-2xl p-8 text-center bg-[var(--card)]">
    <FileText className="w-8 h-8 mx-auto text-[var(--muted)] mb-3" />
    <h3 className="font-display font-semibold text-lg text-[var(--ink)]">{title}</h3>
    <p className="text-[var(--muted)] text-sm mt-1 max-w-md mx-auto">{body}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="gs-btn-primary mt-5 min-h-[46px] px-6 rounded-xl font-semibold text-sm cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  nextStep?: string;
  onRetry?: () => void;
}> = ({ title = 'Something went wrong', message, nextStep, onRetry }) => (
  <div
    role="alert"
    className="border border-[var(--sos)]/40 bg-[var(--sos)]/5 rounded-2xl p-5 flex items-start gap-3"
  >
    <AlertCircle className="w-5 h-5 text-[var(--sos)] shrink-0 mt-0.5" />
    <div className="flex-1">
      <div className="font-semibold text-[var(--ink)]">{title}</div>
      <p className="text-sm text-[var(--ink)]/85 mt-1">{message}</p>
      {nextStep && <p className="text-xs text-[var(--muted)] mt-1">{nextStep}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 min-h-[42px] px-4 rounded-lg border border-[var(--border-strong)] text-sm font-semibold hover:bg-[var(--card-subtle)] cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  </div>
);

export const OfflineNotice: React.FC = () => (
  <div className="bg-[#132A4A] text-[#F2F5FA] px-4 py-2 text-xs font-medium flex items-center justify-center gap-2">
    <WifiOff className="w-4 h-4 text-[#FFB84D]" />
    <span>You are offline. Emergency SOS (112) and local notes still work.</span>
  </div>
);
