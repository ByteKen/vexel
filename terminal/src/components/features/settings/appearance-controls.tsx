import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SETTINGS_FOCUS_RING, SettingsSegmentedControl } from './settings-primitives';

export function ColorSwatch({
  value,
  label,
  disabled,
  onChange,
}: {
  value: string;
  label: string;
  disabled?: boolean;
  onChange: (hex: string) => void;
}) {
  return (
    <label
      title={`${label} (${value})`}
      className={cn(
        'relative flex h-[28px] w-[28px] shrink-0 items-center justify-center overflow-hidden rounded-[5px] border border-line-focus/80 bg-surface p-[2px] transition-opacity focus-within:ring-1 focus-within:ring-white/65 focus-within:ring-offset-1 focus-within:ring-offset-surface',
        disabled ? 'opacity-35 pointer-events-none' : 'cursor-pointer hover:border-white/75',
      )}
    >
      <span className="h-full w-full rounded-[3px]" style={{ backgroundColor: value }} />
      <input
        type="color"
        aria-label={label}
        value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#ffffff'}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
}

export function CheckOption({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex min-h-[26px] items-center gap-2 rounded-[4px] pr-1 text-left text-[11.5px] text-ink transition-colors hover:text-white cursor-pointer',
        SETTINGS_FOCUS_RING,
      )}
    >
      <span
        className={cn(
          'flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[3px] border transition-colors',
          checked ? 'border-white bg-white text-black' : 'border-line-focus bg-surface text-transparent',
        )}
      >
        <Check className="h-3 w-3 stroke-[2.75]" />
      </span>
      <span>{label}</span>
    </button>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-secondary">
      {children}
    </div>
  );
}

export function SegmentedPills<T extends string>({
  value,
  options,
  ariaLabel,
  onChange,
}: {
  value: T;
  options: { id: T; label: string }[];
  ariaLabel: string;
  onChange: (next: T) => void;
}) {
  return (
    <SettingsSegmentedControl
      value={value}
      options={options}
      ariaLabel={ariaLabel}
      onChange={onChange}
    />
  );
}
