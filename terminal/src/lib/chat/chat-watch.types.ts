export type ChatWatchCondition =
  | 'closes_above'
  | 'closes_below'
  | 'closes_outside'
  | 'closes_inside';

export interface ChatWatchProposal {
  id: string;
  symbol: string;
  timeframe: string;
  condition: ChatWatchCondition;
  price?: number;
  low?: number;
  high?: number;
  plan: string;
}

export type ChatWatchSuggestionStatus =
  | 'pending'
  | 'watching'
  | 'triggered'
  | 'dismissed'
  | 'cancelled';

export interface ChatWatchSuggestionRecord {
  callId: string;
  watch: ChatWatchProposal;
  status: ChatWatchSuggestionStatus;
  triggeredPrice?: number;
  triggeredBarTime?: number;
}

export interface ActiveChatWatch {
  id: string;
  threadId: string | null;
  requestId: string;
  callId: string;
  watch: ChatWatchProposal;
  startedAtMs: number;
  lastCheckedClosedBarTime: number;
}
