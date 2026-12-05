import {
  Activity,
  Cable,
  FileCode2,
  Keyboard,
  Lock,
  ShieldAlert,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';

export type StudioTabId =
  | 'bridge'
  | 'feeds'
  | 'schema'
  | 'triggers'
  | 'guards'
  | 'hotkeys'
  | 'workspace';

export interface StudioNavEntry {
  id: StudioTabId;
  label: string;
  subtitle: string;
  infra: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

export const STUDIO_NAV_GROUPS: { section: string; items: StudioNavEntry[] }[] = [
  {
    section: 'INFRASTRUCTURE',
    items: [
      { id: 'bridge', label: 'MT5 Execution Bridge', subtitle: 'Supervise the silent background MT5 worker, Named Pipe / TCP transport, and EA binary.', infra: true, icon: Cable },
      { id: 'feeds', label: 'Agent Data Feeds', subtitle: 'Choose which real-time streams are packaged into local MCP & WebSocket context snapshots.', infra: true, icon: Activity },
      { id: 'schema', label: 'MCP & Schema (v1)', subtitle: 'Ready-to-paste client configs and read-only JSON-RPC 2.0 tool specifications.', infra: true, icon: FileCode2 },
      { id: 'triggers', label: 'Event Triggers & Hooks', subtitle: 'Control and inspect real-time push frames broadcast over ws://127.0.0.1:7421.', infra: true, icon: Zap },
    ],
  },
  {
    section: 'SAFETY & WORKSPACE',
    items: [
      { id: 'guards', label: 'Pre-Trade Risk Guards', subtitle: 'Rust-enforced max lot, spread, drawdown, and confirmation rules checked before every order.', infra: false, icon: ShieldAlert },
      { id: 'hotkeys', label: 'Hotkeys & Shortcuts', subtitle: 'Active keyboard shortcuts and chart price-axis gestures inside VEXEL.', infra: false, icon: Keyboard },
      { id: 'workspace', label: 'Workspace & Chart', subtitle: 'Persisted pan mode, overlays, drawing behavior, and Windows startup preferences.', infra: false, icon: SlidersHorizontal },
    ],
  },
];

const ALL_ENTRIES = STUDIO_NAV_GROUPS.flatMap((g) => g.items);

export function findStudioTab(id: StudioTabId): StudioNavEntry {
  return ALL_ENTRIES.find((e) => e.id === id) ?? ALL_ENTRIES[1];
}

export function StudioSidebarView({
  activeId,
  mt5Connected,
  onSelect,
}: {
  activeId: StudioTabId;
  mt5Connected: boolean;
  onSelect: (id: StudioTabId) => void;
}) {
  return (
    <aside className="hidden md:flex w-[224px] shrink-0 flex-col justify-between border-r border-line bg-surface p-2.5">
      <div className="flex flex-col gap-4">
        {STUDIO_NAV_GROUPS.map((group) => (
          <div key={group.section} className="flex flex-col gap-0.5">
            <div className="px-2 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-muted">
              {group.section}
            </div>
            {group.items.map((item) => {
              const isActive = item.id === activeId;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className={cn(
                    'relative flex items-center justify-between gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[11.5px] transition-colors cursor-pointer',
                    isActive ? 'bg-white/10 font-medium text-ink' : 'text-ink-secondary hover:bg-hover/70 hover:text-ink',
                  )}
                >
                  {isActive && <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-full bg-white" />}
                  <span className="flex min-w-0 items-center gap-2 truncate">
                    <Icon className={cn('h-3.5 w-3.5 shrink-0', isActive ? 'text-ink' : 'text-ink-muted')} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'bridge' && <StatusDot tone={mt5Connected ? 'bull' : 'warn'} />}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="rounded-[5px] border border-line bg-surface-deep p-2.5">
        <div className="flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-secondary">
          <Lock className="h-3 w-3 text-ink" />
          Local Engine · Rust Core
        </div>
        <p className="mt-1 text-[10px] text-ink-muted">
          Zero cloud telemetry · Windows Credential Manager · Read-only local MCP &amp; WS.
        </p>
      </div>
    </aside>
  );
}
