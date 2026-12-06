import { Bell, Check, Volume2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export function AlertToggleCheck({
  checked,
  onToggle,
  label,
  icon,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  icon?: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onToggle} className="flex items-center gap-2 text-left text-[11.5px] text-[#d6d6d6] cursor-pointer select-none">
      <span className={cn('flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[3px] border', checked ? 'border-white bg-white text-black' : 'border-[#4a4a4a] text-transparent')}>
        <Check className="h-[10px] w-[10px]" strokeWidth={3} />
      </span>
      {icon}
      <span className="leading-tight">{label}</span>
    </button>
  );
}

interface AlertNotifySectionProps {
  desktopNotify: boolean;
  sound: boolean;
  testing: boolean;
  testNotice: string | null;
  onToggleDesktop: () => void;
  onToggleSound: () => void;
  onTest: () => void;
}

export function AlertNotifySection({
  desktopNotify,
  sound,
  testing,
  testNotice,
  onToggleDesktop,
  onToggleSound,
  onTest,
}: AlertNotifySectionProps) {
  return (
    <div className="space-y-2 rounded-[6px] border border-[#242424] bg-[#0c0c0c] px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Notifications</span>
        <div className="flex items-center gap-2">
          {testNotice && <span className="text-[10px] text-bull">{testNotice}</span>}
          <button
            type="button"
            disabled={testing}
            onClick={onTest}
            className="rounded-[4px] border border-[#333333] bg-[#161616] px-2 py-0.5 text-[10.5px] text-ink-secondary transition-colors hover:border-[#555555] hover:text-white cursor-pointer"
          >
            {testing ? 'Sending…' : 'Test desktop toast'}
          </button>
        </div>
      </div>
      <AlertToggleCheck
        checked={desktopNotify}
        onToggle={onToggleDesktop}
        label="Desktop notification (works minimized / in tray)"
        icon={<Bell className="h-3.5 w-3.5 text-[#e5b84b]" />}
      />
      <AlertToggleCheck
        checked={sound}
        onToggle={onToggleSound}
        label="Play alert sound"
        icon={<Volume2 className="h-3.5 w-3.5 text-ink-secondary" />}
      />
    </div>
  );
}
