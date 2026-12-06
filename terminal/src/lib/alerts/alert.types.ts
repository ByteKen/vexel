import type { SymbolCode } from '@/lib/market/market.types';

export type AlertCondition =
  | 'crossing'
  | 'crossing-up'
  | 'crossing-down'
  | 'greater-than'
  | 'less-than';

export type AlertFrequency =
  | 'only-once'
  | 'once-per-bar'
  | 'once-per-minute'
  | 'every-time';

export interface PriceAlert {
  id: string;
  symbol: SymbolCode;
  condition: AlertCondition;
  targetPrice: number;
  frequency: AlertFrequency;
  enabled: boolean;
  name: string;
  message: string;
  sound: boolean;
  desktopNotify: boolean;
  expiresAtMs?: number | null;
  createdAtMs: number;
  lastTriggeredMs?: number | null;
  lastTriggeredBarTime?: number | null;
  triggerCount: number;
  precision: number;
}

export interface AlertTriggerLog {
  id: string;
  alertId: string;
  symbol: SymbolCode;
  condition: AlertCondition;
  targetPrice: number;
  triggeredPrice: number;
  name: string;
  message: string;
  triggeredAtMs: number;
  precision: number;
}

export interface AlertsSnapshot {
  alerts: PriceAlert[];
  logs: AlertTriggerLog[];
}

export interface AlertTriggeredEventPayload {
  alert: PriceAlert;
  log: AlertTriggerLog;
  snapshot?: AlertsSnapshot | null;
}

export const ALERT_CONDITION_OPTIONS: ReadonlyArray<{ value: AlertCondition; label: string; short: string }> = [
  { value: 'crossing', label: 'Crossing', short: 'Cross' },
  { value: 'crossing-up', label: 'Crossing up', short: 'Cross ↑' },
  { value: 'crossing-down', label: 'Crossing down', short: 'Cross ↓' },
  { value: 'greater-than', label: 'Greater than', short: '>' },
  { value: 'less-than', label: 'Less than', short: '<' },
];

export const ALERT_FREQUENCY_OPTIONS: ReadonlyArray<{ value: AlertFrequency; label: string; hint: string }> = [
  { value: 'only-once', label: 'Only once', hint: 'Triggers once, then pauses' },
  { value: 'once-per-bar', label: 'Once per bar', hint: 'Max once per candle' },
  { value: 'once-per-minute', label: 'Once / min', hint: '60s cooldown' },
  { value: 'every-time', label: 'Every time', hint: '3s anti-spam debounce' },
];
