import clsx from 'clsx';
import type { ReactNode, ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'success' | 'ghost' | 'outline';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary:   'bg-primary text-white hover:bg-blue-700 shadow-sm',
  secondary: 'bg-muted text-primary-text hover:bg-border',
  danger:    'bg-danger text-white hover:bg-red-600 shadow-sm',
  success:   'bg-success text-white hover:bg-emerald-700 shadow-sm',
  ghost:     'text-secondary-text hover:bg-muted hover:text-primary-text',
  outline:   'border border-border text-primary-text hover:bg-muted',
};

const SIZE: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'px-4 py-2 text-sm rounded-btn gap-2',
  lg: 'px-5 py-2.5 text-sm rounded-btn gap-2',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', children, loading, icon, className, disabled, ...rest }: ButtonProps) {
  return (
    <button
      className={clsx(
        'inline-flex items-center font-medium transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANT[variant], SIZE[size], className
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? (
        <svg className="animate-spin w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
        </svg>
      ) : icon ? <span className="shrink-0">{icon}</span> : null}
      {children}
    </button>
  );
}
