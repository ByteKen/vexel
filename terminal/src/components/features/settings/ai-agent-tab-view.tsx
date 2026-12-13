import { Sparkles, Terminal } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';
import { AiChatTabView } from './ai-chat-tab-view';
import { McpTabView } from './mcp-tab-view';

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
  return (
    <div className="space-y-3">
      <div
        role="tablist"
        aria-label="AI and Agent sections"
        className="inline-flex rounded-[5px] border border-line bg-surface-deep p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'ai'}
          onClick={() => onChangeSubTab('ai')}
          className={cn(
            'inline-flex h-[28px] items-center gap-1.5 rounded-[4px] px-3 text-[11px] font-medium transition-colors cursor-pointer',
            subTab === 'ai'
              ? 'bg-white text-black font-semibold'
              : 'text-ink-secondary hover:text-ink',
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>In-App Chat</span>
          <StatusDot tone={aiReady ? 'bull' : 'muted'} />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'mcp'}
          onClick={() => onChangeSubTab('mcp')}
          className={cn(
            'inline-flex h-[28px] items-center gap-1.5 rounded-[4px] px-3 text-[11px] font-medium transition-colors cursor-pointer',
            subTab === 'mcp'
              ? 'bg-white text-black font-semibold'
              : 'text-ink-secondary hover:text-ink',
          )}
        >
          <Terminal className="h-3.5 w-3.5" />
          <span>External MCP</span>
          <StatusDot tone={mcpListening ? 'bull' : 'muted'} />
        </button>
      </div>

      {subTab === 'ai' ? <AiChatTabView /> : <McpTabView />}
    </div>
  );
}
