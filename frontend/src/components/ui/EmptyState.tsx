import type { ReactNode } from 'react';
import { Satellite } from 'lucide-react';

interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title = 'No data', description = 'Start a simulation to see data here.', icon, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-primary-light mb-4">
        {icon ?? <Satellite size={24} className="text-primary" />}
      </div>
      <p className="text-sm font-semibold text-primary-text mb-1">{title}</p>
      <p className="text-xs text-secondary-text max-w-xs">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
