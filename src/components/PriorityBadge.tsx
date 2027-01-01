import type { PriorityLevel } from '../types';

const STYLES: Record<PriorityLevel, { label: string; badge: string; dot: string }> = {
  critical: {
    label: 'Critical',
    badge:
      'border-rose-200 bg-rose-100 text-rose-800 dark:border-rose-900 dark:bg-rose-950/80 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  high: {
    label: 'High',
    badge:
      'border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-900 dark:bg-amber-950/80 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  normal: {
    label: 'Normal',
    badge:
      'border-sky-200 bg-sky-100 text-sky-800 dark:border-sky-900 dark:bg-sky-950/80 dark:text-sky-300',
    dot: 'bg-sky-500',
  },
};

export function PriorityBadge({ priority }: { priority?: PriorityLevel }) {
  const cfg = STYLES[priority ?? 'normal'] ?? STYLES.normal;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase ${cfg.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}
