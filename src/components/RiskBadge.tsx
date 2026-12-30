import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { RiskLevel } from '../types';

const RISK_STYLES: Record<RiskLevel, { text: string; bar: string; label: string; Icon: typeof Info }> = {
  LOW: {
    text: 'text-emerald-400',
    bar: 'bg-emerald-500',
    label: 'Low risk',
    Icon: CheckCircle2,
  },
  MEDIUM: {
    text: 'text-amber-400',
    bar: 'bg-amber-500',
    label: 'Medium risk',
    Icon: Info,
  },
  HIGH: {
    text: 'text-orange-400',
    bar: 'bg-orange-500',
    label: 'High risk',
    Icon: AlertTriangle,
  },
  CRITICAL: {
    text: 'text-red-400',
    bar: 'bg-red-500',
    label: 'Critical risk',
    Icon: AlertOctagon,
  },
};

export function RiskIndicator({ level, compact = false }: { level: RiskLevel; compact?: boolean }) {
  const cfg = RISK_STYLES[level] ?? RISK_STYLES.LOW;
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${cfg.text} ${compact ? 'text-xs' : 'text-sm'}`}>
      <Icon className={compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} aria-hidden="true" />
      <span>{level}</span>
    </span>
  );
}

export function getRiskBarColor(level: RiskLevel): string {
  return (RISK_STYLES[level] ?? RISK_STYLES.LOW).bar;
}

export function getRiskTextColor(level: RiskLevel): string {
  return (RISK_STYLES[level] ?? RISK_STYLES.LOW).text;
}

export function formatScanType(type: string): string {
  switch (type) {
    case 'scam':
      return 'Scam message';
    case 'cyberbullying':
      return 'Cyberbullying';
    case 'url':
      return 'Website URL';
    case 'qr':
      return 'QR code';
    case 'image':
      return 'Screenshot OCR';
    default:
      return type;
  }
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
