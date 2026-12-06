import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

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
        'relative flex h-[26px] w-[26px] shrink-0 items-center justify-center overflow-hidden rounded-[5px] border border-line-focus/80 bg-surface p-[2px] transition-opacity',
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
      className="flex items-center gap-2 text-left text-[11.5px] text-ink transition-colors hover:text-white cursor-pointer"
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
    <div className="mb-2 text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-muted">
      {children}
    </div>
  );
}

export function SegmentedPills<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex rounded-[4px] border border-line bg-surface p-0.5 text-[10px]">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={cn(
            'rounded-[3px] px-2 py-0.5 font-medium transition-colors cursor-pointer',
            value === opt.id ? 'bg-white text-black' : 'text-ink-secondary hover:text-ink',
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
