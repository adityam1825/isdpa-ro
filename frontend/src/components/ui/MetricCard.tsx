import clsx from 'clsx';
import type { ReactNode } from 'react';

interface MetricCardProps {
  label: string;
  value: string | number;
  sub?: string;
  icon: ReactNode;
  iconBg?: string;
  trend?: 'up' | 'down' | 'neutral';
  className?: string;
}

export function MetricCard({ label, value, sub, icon, iconBg = 'bg-primary-light', trend, className }: MetricCardProps) {
  return (
    <div className={clsx('bg-white rounded-card border border-border shadow-card p-4 flex items-center gap-4', className)}>
      <div className={clsx('flex items-center justify-center w-11 h-11 rounded-xl shrink-0', iconBg)}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-secondary-text truncate">{label}</p>
        <p className="text-xl font-bold text-primary-text leading-tight">{value}</p>
        {sub && <p className="text-xs text-secondary-text truncate">{sub}</p>}
      </div>
    </div>
  );
}
