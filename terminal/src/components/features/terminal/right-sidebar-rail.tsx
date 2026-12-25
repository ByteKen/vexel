import {
  ArrowUpDown,
  BookOpen,
  CalendarDays,
  Code2,
  Layers,
  List,
  Newspaper,
  Settings,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useChatStore } from '@/stores/chat-state';
import { useEconomicCalendarStore } from '@/stores/economic-calendar-state';
import { useJournalModalStore } from '@/stores/journal-modal-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { RightDockTab } from '@/lib/market/market.types';

/** Symmetrical right-edge navigation rail unifying slide-out workspace drawers and focused modals. */
export function RightSidebarRail() {
  const rightDockTab = useWorkspaceStore((s) => s.rightDockTab);
  const rightDockOpen = useWorkspaceStore((s) => s.rightDockOpen);
  const setRightDockTab = useWorkspaceStore((s) => s.setRightDockTab);
  const toggleRightDock = useWorkspaceStore((s) => s.toggleRightDock);

  const historyModalOpen = useWorkspaceStore((s) => s.historyModalOpen);
  const setHistoryModalOpen = useWorkspaceStore((s) => s.setHistoryModalOpen);
  const newsModalOpen = useWorkspaceStore((s) => s.newsModalOpen);
  const setNewsModalOpen = useWorkspaceStore((s) => s.setNewsModalOpen);
  const scriptModalOpen = useWorkspaceStore((s) => s.scriptModalOpen);
  const setScriptModalOpen = useWorkspaceStore((s) => s.setScriptModalOpen);
  const settingsModalOpen = useWorkspaceStore((s) => s.settingsModalOpen);
  const openSettingsModal = useWorkspaceStore((s) => s.openSettingsModal);
  const journalCount = useWorkspaceStore((s) => s.journal.length);

  const journalModalOpen = useJournalModalStore((s) => s.open);
  const openJournalArchive = useJournalModalStore((s) => s.openArchive);
  const closeJournal = useJournalModalStore((s) => s.close);

  const chatStreaming = useChatStore((s) => s.streaming);
  const todayHighNews = useEconomicCalendarStore((s) => s.todayHighCount);
  const activeScriptCount = useScriptStore((s) => s.scripts.filter((x) => x.enabled).length);

  const handleDrawerClick = (tab: RightDockTab) => {
    if (rightDockOpen && rightDockTab === tab) {
      toggleRightDock();
      return;
    }
    setRightDockTab(tab);
  };

  const isDrawerActive = (tab: RightDockTab) => rightDockOpen && rightDockTab === tab;

  return (
    <aside
      aria-label="Workspace sidebar"
      className="relative z-40 flex w-[46px] shrink-0 flex-col items-center justify-between border-l border-line bg-surface py-2 select-none"
    >
      <div className="flex flex-col items-center gap-1">
        <RightRailButton
          label="AI Agent"
          active={isDrawerActive('agent')}
          dot={chatStreaming ? 'live' : undefined}
          onClick={() => handleDrawerClick('agent')}
        >
          <Sparkles className="h-[17px] w-[17px] stroke-[1.65]" />
        </RightRailButton>

        <RightRailButton
          label="Execution"
          active={isDrawerActive('trade')}
          onClick={() => handleDrawerClick('trade')}
        >
          <ArrowUpDown className="h-[17px] w-[17px] stroke-[1.65]" />
        </RightRailButton>

        <RightRailButton
          label="Watchlist"
          active={isDrawerActive('watchlist')}
          onClick={() => handleDrawerClick('watchlist')}
        >
          <List className="h-[17px] w-[17px] stroke-[1.65]" />
        </RightRailButton>

        <RightRailButton
          label="Object Tree & Data Window"
          active={isDrawerActive('objects')}
          onClick={() => handleDrawerClick('objects')}
        >
          <Layers className="h-[17px] w-[17px] stroke-[1.65]" />
        </RightRailButton>

        <span aria-hidden="true" className="my-1.5 h-px w-5 bg-line" />

        <RightRailButton
          label="Journal"
          shortcut="Ctrl+J"
          active={journalModalOpen}
          badge={journalCount > 0 ? journalCount : undefined}
          onClick={() => (journalModalOpen ? closeJournal() : openJournalArchive())}
        >
          <BookOpen className="h-[17px] w-[17px] stroke-[1.6]" />
        </RightRailButton>

        <RightRailButton
          label="History & Calendar"
          active={historyModalOpen}
          onClick={() => setHistoryModalOpen(!historyModalOpen)}
        >
          <CalendarDays className="h-[17px] w-[17px] stroke-[1.6]" />
        </RightRailButton>

        <RightRailButton
          label="Economic News"
          active={newsModalOpen}
          dot={todayHighNews > 0 ? 'alert' : undefined}
          badge={todayHighNews > 0 ? todayHighNews : undefined}
          onClick={() => setNewsModalOpen(!newsModalOpen)}
        >
          <Newspaper className="h-[17px] w-[17px] stroke-[1.6]" />
        </RightRailButton>

        <RightRailButton
          label="Pine Script"
          active={scriptModalOpen}
          badge={activeScriptCount > 0 ? activeScriptCount : undefined}
          onClick={() => setScriptModalOpen(!scriptModalOpen)}
        >
          <Code2 className="h-[17px] w-[17px] stroke-[1.65]" />
        </RightRailButton>
      </div>

      <div className="border-t border-line pt-2">
        <RightRailButton
          label="Settings"
          shortcut="Ctrl+,"
          active={settingsModalOpen}
          onClick={() => openSettingsModal()}
        >
          <Settings className="h-[16.5px] w-[16.5px] stroke-[1.6]" />
        </RightRailButton>
      </div>
    </aside>
  );
}

interface RightRailButtonProps {
  label: string;
  shortcut?: string;
  active: boolean;
  badge?: number;
  dot?: 'live' | 'alert';
  onClick: () => void;
  children: React.ReactNode;
}

function RightRailButton({ label, shortcut, active, badge, dot, onClick, children }: RightRailButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cn(
        'group/btn relative flex h-[36px] w-[36px] items-center justify-center rounded-[5px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
        active
          ? 'bg-active text-accent-bright'
          : 'text-ink-secondary hover:bg-hover hover:text-ink',
      )}
    >
      {children}

      {dot === 'live' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-[5px] top-[5px] h-1.5 w-1.5 rounded-full bg-sky-300 animate-pulse"
        />
      )}

      {badge !== undefined && badge > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -right-0.5 -top-0.5 flex h-[14px] min-w-[14px] items-center justify-center rounded-full border px-0.5 font-num text-[8.5px] font-semibold leading-none',
            dot === 'alert'
              ? 'border-bear/60 bg-[#2d1115] text-bear-bright'
              : 'border-line-focus bg-elevated text-ink-secondary',
          )}
        >
          {badge > 9 ? '9+' : badge}
        </span>
      )}

      <span className="pointer-events-none absolute right-[46px] z-50 hidden items-center gap-2 rounded-[4px] border border-line bg-elevated px-2.5 py-1 text-[11.5px] font-medium text-ink shadow-lg whitespace-nowrap group-hover/btn:flex group-focus-visible/btn:flex">
        <span>{label}</span>
        {shortcut && <span className="font-num text-[10.5px] text-ink-muted">{shortcut}</span>}
      </span>
    </button>
  );
}
