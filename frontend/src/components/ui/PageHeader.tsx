import type { ReactNode } from 'react';
import { RunSelector } from './RunSelector';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  icon?: ReactNode;
  iconBg?: string;
  showRunSelector?: boolean;
}

export function PageHeader({ title, subtitle, action, icon, iconBg = 'bg-primary-light', showRunSelector = true }: PageHeaderProps) {
  return (
    <div className="mb-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4">
          {icon && (
            <div className={`flex items-center justify-center w-11 h-11 rounded-xl shrink-0 ${iconBg}`}>
              {icon}
            </div>
          )}
          <div>
            <h1 className="text-xl font-bold text-primary-text">{title}</h1>
            {subtitle && <p className="text-sm text-secondary-text mt-0.5">{subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {showRunSelector && <RunSelector />}
          {action}
        </div>
      </div>
    </div>
  );
}
