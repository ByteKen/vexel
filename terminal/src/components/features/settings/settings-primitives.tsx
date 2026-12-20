import { cn } from '@/lib/utils';

export const SETTINGS_FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/65 focus-visible:ring-offset-1 focus-visible:ring-offset-surface';

export const SETTINGS_INPUT_CLASS =
  'h-[30px] rounded-[4px] border border-line bg-surface px-2.5 text-[11px] text-ink placeholder:text-ink-muted outline-none transition-colors focus:border-line-focus focus:ring-1 focus:ring-white/35';

export interface SettingsSegmentedOption<T extends string> {
  id: T;
  label: string;
  title?: string;
  icon?: React.ReactNode;
}

interface SettingsSegmentedControlProps<T extends string> {
  value: T;
  options: readonly SettingsSegmentedOption<T>[];
  onChange: (next: T) => void;
  ariaLabel: string;
  equalWidth?: boolean;
  mono?: boolean;
  trailing?: React.ReactNode;
  className?: string;
}

export function SettingsSegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  equalWidth = false,
  mono = false,
  trailing,
  className,
}: SettingsSegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'rounded-[5px] border border-line bg-surface p-0.5 text-[10.5px]',
        equalWidth ? 'grid' : 'inline-flex items-center gap-0.5',
        mono && 'font-num',
        className,
      )}
      style={equalWidth ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={opt.title}
            onClick={() => onChange(opt.id)}
            className={cn(
              'inline-flex min-h-[24px] items-center justify-center gap-1 rounded-[3px] px-2.5 py-0.5 font-medium transition-colors cursor-pointer',
              SETTINGS_FOCUS_RING,
              active ? 'bg-white font-semibold text-black' : 'text-ink-secondary hover:text-ink',
            )}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
      {trailing}
    </div>
  );
}

interface SettingsSectionProps {
  title?: string;
  icon?: React.ReactNode;
  trailing?: React.ReactNode;
  padded?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function SettingsSection({
  title,
  icon,
  trailing,
  padded = true,
  className,
  children,
}: SettingsSectionProps) {
  return (
    <section className={cn('rounded-[6px] border border-line bg-surface-deep', className)}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2">
          <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-secondary">
            {icon}
            <span>{title}</span>
          </span>
          {trailing}
        </div>
      )}
      <div className={cn(padded && 'p-3.5')}>{children}</div>
    </section>
  );
}
