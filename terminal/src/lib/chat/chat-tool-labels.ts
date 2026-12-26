import { extractStreamingCodePreview } from './chat-activity-utils';
import type { ChatMessage } from './chat.types';

export function formatToolPillLabel(name: string): string {
  switch (name) {
    case 'get_market_context': return 'Market Context';
    case 'get_session_window_stats': return 'Window Stats';
    case 'get_volume_profile': return 'Volume Profile';
    case 'draw_chart_plan': return 'Draw Chart Plan';
    case 'capture_chart_snapshot': return 'Chart Vision';
    case 'get_pinned_drawings': return 'Pinned Drawings';
    case 'propose_ghost_setup': return 'Ticket Suggestion';
    case 'suggest_watch': return 'Suggest Watch';
    case 'start_backtest_loop': return 'Backtest Loop';
    case 'loop_prepare': return 'Load History';
    case 'loop_design': return 'Design Strategy';
    case 'loop_backtest': return 'Backtest Variants';
    case 'ask_user_questions': return 'Clarifying Questions';
    case 'search_web': return 'Web Search';
    case 'fetch_webpage': return 'Read Page';
    default: return name;
  }
}

export function describeChatActivity(msg: ChatMessage | undefined): string {
  if (!msg) return 'Thinking…';
  if (msg.questions?.some((q) => q.status === 'pending')) return 'Waiting for your answers…';
  const running = [...(msg.tools ?? [])].reverse().find((t) => t.status === 'running');
  if (running) {
    switch (running.name) {
      case 'ask_user_questions': return 'Waiting for your answers…';
      case 'search_web': return running.summary ? `Searching "${running.summary}"…` : 'Searching web…';
      case 'fetch_webpage': return running.summary ? `Reading ${running.summary}…` : 'Reading webpage…';
      case 'get_market_context': return running.summary ? `Loading ${running.summary} context…` : 'Loading market context…';
      case 'get_session_window_stats': return running.summary ? `Checking ${running.summary} history…` : 'Checking window history…';
      case 'get_volume_profile': return running.summary ? `Computing ${running.summary} volume profile…` : 'Computing volume profile…';
      case 'draw_chart_plan': return 'Drawing setup on chart…';
      case 'get_pinned_drawings': return 'Checking pinned drawings…';
      case 'capture_chart_snapshot': return 'Inspecting live chart…';
      case 'propose_ghost_setup': return 'Preparing ticket suggestion…';
      case 'suggest_watch': return running.summary ? `Preparing ${running.summary} watch…` : 'Preparing bar-close watch…';
      case 'start_backtest_loop': return running.summary ? `Starting ${running.summary} loop…` : 'Starting backtest loop…';
      case 'loop_prepare':
      case 'loop_design':
      case 'loop_backtest':
        return running.summary ? `${running.summary}…` : 'Running backtest loop…';
      default: return `Running ${running.name}…`;
    }
  }
  const codePreview = extractStreamingCodePreview(msg.content);
  if (codePreview && (codePreview.isOpen || codePreview.rawBody.trim().length > 0)) {
    return codePreview.isOpen ? `Writing ${codePreview.title}…` : `Finalizing ${codePreview.title}…`;
  }
  if (msg.planFocus?.trim()) return `${msg.planFocus.trim()}…`;
  const activePlan = msg.planSteps?.find((s) => s.status === 'in_progress');
  if (activePlan) return `${activePlan.title}…`;
  return msg.content.trim().length > 0 ? 'Preparing response…' : 'Thinking…';
}
