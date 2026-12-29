import type { CaseCategory } from './validators';

export type CaseStatus = 'draft' | 'filed' | 'escalated' | 'resolved';

export const CASE_STATUS_ORDER: CaseStatus[] = ['draft', 'filed', 'escalated', 'resolved'];

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  draft: 'Draft',
  filed: 'Filed',
  escalated: 'Escalated',
  resolved: 'Resolved',
};

const APPEAL_WINDOW_DAYS: Record<CaseCategory, number> = {
  false_complaint: 7,
  id_suspended: 7,
  payment_withheld: 15,
  assault_threat: 3,
  other: 14,
};

export interface SlaInfo {
  deadlineIso: string;
  windowDays: number;
  daysRemaining: number;
  urgency: 'nominal' | 'warning' | 'overdue' | 'closed';
  label: string;
}

export function getAppealWindowDays(category: CaseCategory): number {
  return APPEAL_WINDOW_DAYS[category] ?? 10;
}

export function computeCaseSla(params: {
  category: CaseCategory;
  status: CaseStatus;
  incidentDate?: string;
  createdAt: string;
  nowMs?: number;
}): SlaInfo {
  const windowDays = getAppealWindowDays(params.category);
  const anchorRaw =
    params.incidentDate && /^\d{4}-\d{2}-\d{2}/.test(params.incidentDate.trim())
      ? `${params.incidentDate.trim().slice(0, 10)}T23:59:59.000Z`
      : params.createdAt;

  const anchorMs = Number.isFinite(Date.parse(anchorRaw)) ? Date.parse(anchorRaw) : Date.parse(params.createdAt);
  const safeAnchorMs = Number.isFinite(anchorMs) ? anchorMs : Date.now();
  const deadlineMs = safeAnchorMs + windowDays * 24 * 60 * 60 * 1000;
  const nowMs = params.nowMs ?? Date.now();
  const daysRemaining = Math.ceil((deadlineMs - nowMs) / (24 * 60 * 60 * 1000));

  if (params.status === 'resolved') {
    return {
      deadlineIso: new Date(deadlineMs).toISOString(),
      windowDays,
      daysRemaining,
      urgency: 'closed',
      label: 'Case resolved',
    };
  }

  if (daysRemaining < 0) {
    return {
      deadlineIso: new Date(deadlineMs).toISOString(),
      windowDays,
      daysRemaining,
      urgency: 'overdue',
      label: `${Math.abs(daysRemaining)}d past typical ${windowDays}d appeal window`,
    };
  }

  if (daysRemaining <= 2) {
    return {
      deadlineIso: new Date(deadlineMs).toISOString(),
      windowDays,
      daysRemaining,
      urgency: 'warning',
      label: daysRemaining === 0 ? 'Appeal window ends today' : `${daysRemaining}d left in appeal window`,
    };
  }

  return {
    deadlineIso: new Date(deadlineMs).toISOString(),
    windowDays,
    daysRemaining,
    urgency: 'nominal',
    label: `${daysRemaining}d left (${windowDays}d appeal window)`,
  };
}

export function normalizePlatformMatch(name?: string): string {
  if (!name) return '';
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function matchPolicyAlertsToPlatform<
  T extends { platformId: string; platformName: string; severity: 'high' | 'medium' | 'low' }
>(platformName: string | undefined, alerts: T[]): T[] {
  const normCase = normalizePlatformMatch(platformName);
  if (!normCase) return [];
  return alerts.filter((alert) => {
    const pId = normalizePlatformMatch(alert.platformId);
    const pName = normalizePlatformMatch(alert.platformName);
    return (
      (pId && (normCase.includes(pId) || pId.includes(normCase))) ||
      (pName && (normCase.includes(pName) || pName.includes(normCase)))
    );
  });
}

export function canTransitionCaseStatus(_from: CaseStatus, to: CaseStatus): boolean {
  return CASE_STATUS_ORDER.includes(to);
}
