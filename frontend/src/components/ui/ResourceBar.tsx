import clsx from 'clsx';
import type { ReactNode } from 'react';

interface ResourceBarProps {
  label: string;
  value: number;
  total: number;
  unit?: string;
  pct: number;
  icon: ReactNode;
  iconBg?: string;
  threshold?: number;
}

export function ResourceBar({ label, value, total, unit = '', pct, icon, iconBg = 'bg-primary-light', threshold }: ResourceBarProps) {
  const warn = threshold !== undefined && pct >= threshold;
  const crit = pct >= 90;
  const barColor = crit ? 'bg-danger' : warn ? 'bg-orange' : 'bg-primary';
  const textColor = crit ? 'text-danger' : warn ? 'text-orange' : 'text-success';

  return (
    <div className="flex items-start gap-3">
      <div className={clsx('flex items-center justify-center w-10 h-10 rounded-xl shrink-0', iconBg)}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-medium text-secondary-text">{label}</span>
          <span className={clsx('text-xs font-semibold', textColor)}>{pct.toFixed(1)}%</span>
        </div>
        <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
          <div
            className={clsx('h-2 rounded-full transition-all duration-500', barColor)}
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
        <div className="flex items-center justify-between mt-1">
          <span className="text-xs text-secondary-text">{value.toFixed(1)} {unit}</span>
          <span className="text-xs text-secondary-text">/ {total.toFixed(1)} {unit}</span>
        </div>
      </div>
    </div>
  );
}
