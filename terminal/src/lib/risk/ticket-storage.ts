import { roundLots } from './risk-utils';

const TICKET_LOTS_KEY = 'vexel.ticket.lots.v1';
export const DEFAULT_MANUAL_LOTS = 0.01;

export function loadTicketLots(): number {
  if (typeof window === 'undefined') return DEFAULT_MANUAL_LOTS;
  try {
    const raw = window.localStorage.getItem(TICKET_LOTS_KEY);
    if (!raw) return DEFAULT_MANUAL_LOTS;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed >= 0.01 ? roundLots(parsed) : DEFAULT_MANUAL_LOTS;
  } catch {
    return DEFAULT_MANUAL_LOTS;
  }
}

export function saveTicketLots(lots: number): number {
  const safe = roundLots(Number.isFinite(lots) && lots >= 0.01 ? lots : DEFAULT_MANUAL_LOTS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TICKET_LOTS_KEY, safe.toFixed(2));
    } catch {
      // Ignore storage quota / restricted mode
    }
  }
  return safe;
}
