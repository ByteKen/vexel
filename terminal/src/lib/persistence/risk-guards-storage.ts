import type { RiskGuardConfig } from '@/lib/market/market.types';

const LS_KEY = 'vexel.risk-guards.v1';

export function loadPersistedRiskGuards(): RiskGuardConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RiskGuardConfig>;
    if (
      typeof parsed.maxLots === 'number' && parsed.maxLots > 0 &&
      typeof parsed.maxSpreadPips === 'number' && parsed.maxSpreadPips > 0 &&
      typeof parsed.maxDailyDrawdownPct === 'number' && parsed.maxDailyDrawdownPct > 0
    ) {
      return {
        maxLots: parsed.maxLots,
        maxSpreadPips: parsed.maxSpreadPips,
        spreadGuardEnabled: parsed.spreadGuardEnabled !== false,
        maxDailyDrawdownPct: parsed.maxDailyDrawdownPct,
        requireConfirmation: Boolean(parsed.requireConfirmation),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePersistedRiskGuards(guards: RiskGuardConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(guards));
  } catch {
    // Ignore storage quota errors
  }
}
