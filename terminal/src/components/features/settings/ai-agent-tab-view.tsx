import { Sparkles, Terminal } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';
import { AiChatTabView } from './ai-chat-tab-view';
import { McpTabView } from './mcp-tab-view';
import { SETTINGS_FOCUS_RING } from './settings-primitives';

export type AiAgentSubTab = 'ai' | 'mcp';

interface AiAgentTabViewProps {
  subTab: AiAgentSubTab;
  aiReady: boolean;
  mcpListening: boolean;
  onChangeSubTab: (next: AiAgentSubTab) => void;
}

export function AiAgentTabView({
  subTab,
  aiReady,
  mcpListening,
  onChangeSubTab,
}: AiAgentTabViewProps) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChangeSubTab(subTab === 'ai' ? 'mcp' : 'ai');
    }
  };

  return (
    <div className="space-y-3.5">
      <div
        role="tablist"
        aria-label="AI and Agent sections"
        onKeyDown={handleKeyDown}
        className="inline-flex rounded-[5px] border border-line bg-surface-deep p-0.5"
      >
        <button
          id="settings-subtab-ai"
          type="button"
          role="tab"
          aria-selected={subTab === 'ai'}
          aria-controls="settings-subpanel-ai"
          onClick={() => onChangeSubTab('ai')}
          className={cn(
            'inline-flex h-[28px] items-center gap-1.5 rounded-[4px] px-3 text-[11px] font-medium transition-colors cursor-pointer',
            SETTINGS_FOCUS_RING,
            subTab === 'ai'
              ? 'bg-white font-semibold text-black'
              : 'text-ink-secondary hover:text-ink',
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>In-App Chat</span>
          <StatusDot tone={aiReady ? 'bull' : 'muted'} />
        </button>
        <button
          id="settings-subtab-mcp"
          type="button"
          role="tab"
          aria-selected={subTab === 'mcp'}
          aria-controls="settings-subpanel-mcp"
          onClick={() => onChangeSubTab('mcp')}
          className={cn(
            'inline-flex h-[28px] items-center gap-1.5 rounded-[4px] px-3 text-[11px] font-medium transition-colors cursor-pointer',
            SETTINGS_FOCUS_RING,
            subTab === 'mcp'
              ? 'bg-white font-semibold text-black'
              : 'text-ink-secondary hover:text-ink',
          )}
        >
          <Terminal className="h-3.5 w-3.5" />
          <span>External MCP</span>
          <StatusDot tone={mcpListening ? 'bull' : 'muted'} />
        </button>
      </div>

      <div
        id={subTab === 'ai' ? 'settings-subpanel-ai' : 'settings-subpanel-mcp'}
        role="tabpanel"
        aria-labelledby={subTab === 'ai' ? 'settings-subtab-ai' : 'settings-subtab-mcp'}
      >
        {subTab === 'ai' ? <AiChatTabView /> : <McpTabView />}
      </div>
    </div>
  );
}
