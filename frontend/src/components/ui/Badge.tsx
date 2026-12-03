import clsx from 'clsx';

type Variant = 'critical' | 'high' | 'medium' | 'low' | 'success' | 'warning' | 'info' | 'default' | 'orange';

const VARIANT_STYLES: Record<Variant, string> = {
  critical: 'bg-danger-light text-danger',
  high:     'bg-orange-light text-orange',
  medium:   'bg-primary-light text-primary',
  low:      'bg-muted text-secondary-text',
  success:  'bg-success-light text-success',
  warning:  'bg-orange-light text-orange',
  info:     'bg-primary-light text-primary',
  default:  'bg-muted text-secondary-text',
  orange:   'bg-orange-light text-orange',
};

export function Badge({ label, variant = 'default', className }: { label: string; variant?: Variant; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold', VARIANT_STYLES[variant], className)}>
      {label}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const v: Variant = priority === 'critical' ? 'critical' : priority === 'high' ? 'high' : priority === 'medium' ? 'medium' : 'low';
  return <Badge label={priority.toUpperCase()} variant={v} />;
}

export function ActionBadge({ action }: { action: string }) {
  const styles: Record<string, string> = {
    transmit:  'bg-success-light text-success',
    process:   'bg-primary-light text-primary',
    compress:  'bg-orange-light text-orange',
    store:     'bg-muted text-secondary-text',
    defer:     'bg-muted text-secondary-text',
    downgrade: 'bg-orange-light text-orange',
    summarize: 'bg-primary-light text-primary',
    discard:   'bg-danger-light text-danger',
  };
  return (
    <span className={clsx('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase', styles[action] ?? 'bg-muted text-secondary-text')}>
      {action}
    </span>
  );
}
