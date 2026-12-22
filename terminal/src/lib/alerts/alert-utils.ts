import { formatPrice } from '@/lib/risk/risk-utils';
import { ALERT_CONDITION_OPTIONS } from './alert.types';
import type { AlertCondition, PriceAlert } from './alert.types';

export function defaultConditionForPrice(targetPrice: number, livePrice?: number | null): AlertCondition {
  if (livePrice === null || livePrice === undefined || !Number.isFinite(livePrice) || livePrice <= 0) {
    return 'crossing';
  }
  if (targetPrice > livePrice) return 'crossing-up';
  if (targetPrice < livePrice) return 'crossing-down';
  return 'crossing';
}

export function conditionLabel(cond: AlertCondition): string {
  return ALERT_CONDITION_OPTIONS.find((o) => o.value === cond)?.label ?? 'Crossing';
}

export function conditionShortLabel(cond: AlertCondition): string {
  return ALERT_CONDITION_OPTIONS.find((o) => o.value === cond)?.short ?? 'Cross';
}

export function evaluateAlertCondition(
  condition: AlertCondition,
  target: number,
  prevPrice: number | undefined,
  currPrice: number,
): boolean {
  if (!Number.isFinite(target) || !Number.isFinite(currPrice)) return false;
  switch (condition) {
    case 'crossing':
      return prevPrice !== undefined && ((prevPrice < target && currPrice >= target) || (prevPrice > target && currPrice <= target));
    case 'crossing-up':
      return prevPrice !== undefined && prevPrice < target && currPrice >= target;
    case 'crossing-down':
      return prevPrice !== undefined && prevPrice > target && currPrice <= target;
    case 'greater-than':
      return currPrice > target;
    case 'less-than':
      return currPrice < target;
  }
}

export function passesFrequencyGate(alert: PriceAlert, barTime: number, nowMs: number): boolean {
  switch (alert.frequency) {
    case 'only-once':
      return alert.lastTriggeredMs == null;
    case 'once-per-bar':
      return alert.lastTriggeredBarTime !== barTime;
    case 'once-per-minute':
      return alert.lastTriggeredMs == null || nowMs - alert.lastTriggeredMs >= 60_000;
    case 'every-time':
      return alert.lastTriggeredMs == null || nowMs - alert.lastTriggeredMs >= 3_000;
  }
}

export function formatAlertSummary(alert: PriceAlert, triggeredPrice: number): { title: string; body: string } {
  const title = alert.name.trim()
    ? `Vexel · ${alert.name.trim()}`
    : `Vexel · ${alert.symbol} ${conditionLabel(alert.condition)}`;
  const targetStr = formatPrice(alert.targetPrice, alert.precision);
  const hitStr = formatPrice(triggeredPrice, alert.precision);
  const base = `${alert.symbol} ${conditionLabel(alert.condition).toLowerCase()} ${targetStr} (now ${hitStr})`;
  return {
    title,
    body: alert.message.trim() ? `${base} — ${alert.message.trim()}` : base,
  };
}

export function formatRelativeTime(ms: number): string {
  const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ms).toLocaleDateString();
}

let sharedAlertAudioCtx: AudioContext | null = null;
let alertAudioUnlockArmed = false;

function getAlertAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAlertAudioCtx && sharedAlertAudioCtx.state !== 'closed') return sharedAlertAudioCtx;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAlertAudioCtx = new AudioCtx();
    return sharedAlertAudioCtx;
  } catch {
    return null;
  }
}

function armAlertAudioUnlock(): void {
  if (alertAudioUnlockArmed || typeof window === 'undefined') return;
  alertAudioUnlockArmed = true;
  const unlock = () => {
    const ctx = getAlertAudioContext();
    if (ctx && (ctx.state as string) !== 'running') {
      void ctx.resume().catch(() => {});
    }
    if (ctx && ctx.state === 'running') {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    }
  };
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
}

if (typeof window !== 'undefined') armAlertAudioUnlock();

/** Synthesizes a clean TradingView-inspired double chime offline via a pre-unlocked Web Audio context. */
export function playAlertChime(): void {
  const ctx = getAlertAudioContext();
  if (!ctx) return;
  const schedule = () => {
    try {
      const now = ctx.currentTime;
      const notes = [880, 1174.66]; // A5 -> D6 crisp terminal chime
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.13);
        gain.gain.setValueAtTime(0.0001, now + i * 0.13);
        gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.13 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.13 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.13);
        osc.stop(now + i * 0.13 + 0.3);
      });
    } catch {
      // ignore autoplay restriction errors
    }
  };
  if ((ctx.state as string) !== 'running') {
    void ctx.resume().then(schedule).catch(() => {});
  } else {
    schedule();
  }
}
