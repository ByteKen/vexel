import { create } from 'zustand';
import { extractErrorMessage, mt5Client } from '@/lib/bridge/mt5-client';
import {
  countTodayHighImpact,
  isEconCacheFresh,
  loadCachedEconCalendar,
  saveCachedEconCalendar,
} from '@/lib/history/economic-calendar-utils';
import type { EconomicCalendarEvent } from '@/lib/bridge/mt5-mappers';

export type EconWeekKey = 'this' | 'next';
export type ChartPinImpactMode = 'high' | 'med+';

interface WeekBucket {
  events: EconomicCalendarEvent[];
  source: string;
  fetchedAtMs: number;
  notice: string | null;
  error: string | null;
  loading: boolean;
}

const CHART_TOGGLE_KEY = 'tavi.econ.chart.v1';
const PIN_IMPACT_KEY = 'tavi.econ.pinImpact.v1';
const inFlight = new Map<EconWeekKey, Promise<void>>();

function loadPinImpact(): ChartPinImpactMode {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'med+';
    return window.localStorage.getItem(PIN_IMPACT_KEY) === 'high' ? 'high' : 'med+';
  } catch {
    return 'med+';
  }
}

function savePinImpact(mode: ChartPinImpactMode): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PIN_IMPACT_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

function loadShowOnChart(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(CHART_TOGGLE_KEY);
    return raw === null ? true : raw !== '0';
  } catch {
    return true;
  }
}

function saveShowOnChart(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CHART_TOGGLE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function seedBucket(week: EconWeekKey): WeekBucket {
  const cached = loadCachedEconCalendar(week);
  return {
    events: cached?.events ?? [],
    source: cached?.source ?? 'MT5 Calendar',
    fetchedAtMs: cached?.fetchedAtMs ?? 0,
    notice: null,
    error: null,
    loading: false,
  };
}

interface EconomicCalendarStore {
  weeks: Record<EconWeekKey, WeekBucket>;
  showOnChart: boolean;
  pinImpact: ChartPinImpactMode;
  todayHighCount: number;
  setShowOnChart: (enabled: boolean) => void;
  setPinImpact: (mode: ChartPinImpactMode) => void;
  toggleShowOnChart: () => void;
  ensureWeek: (week: EconWeekKey, force?: boolean) => Promise<void>;
  refreshTodayBadge: () => void;
}

const initialThis = seedBucket('this');
const initialNext = seedBucket('next');

export const useEconomicCalendarStore = create<EconomicCalendarStore>((set, get) => ({
  weeks: { this: initialThis, next: initialNext },
  showOnChart: loadShowOnChart(),
  pinImpact: loadPinImpact(),
  todayHighCount: countTodayHighImpact(initialThis.events),

  setShowOnChart: (enabled) => {
    saveShowOnChart(enabled);
    set({ showOnChart: enabled });
  },

  setPinImpact: (pinImpact) => {
    savePinImpact(pinImpact);
    set({ pinImpact });
  },

  toggleShowOnChart: () => {
    const next = !get().showOnChart;
    saveShowOnChart(next);
    set({ showOnChart: next });
  },

  refreshTodayBadge: () => {
    set((s) => ({ todayHighCount: countTodayHighImpact(s.weeks.this.events) }));
  },

  ensureWeek: async (week, force = false) => {
    const current = get().weeks[week];
    if (!force && current.events.length > 0 && isEconCacheFresh(current.fetchedAtMs)) {
      if (week === 'this') get().refreshTodayBadge();
      return;
    }
    const existing = inFlight.get(week);
    if (existing) return existing;

    const task = (async () => {
      set((s) => ({
        weeks: { ...s.weeks, [week]: { ...s.weeks[week], loading: true, error: null } },
      }));
      try {
        const res = await mt5Client.fetchEconomicCalendar(week, force);
        if (res.events.length > 0) saveCachedEconCalendar(res);
        set((s) => ({
          weeks: {
            ...s.weeks,
            [week]: {
              events: res.events,
              source: res.source || 'MT5 Calendar',
              fetchedAtMs: res.fetchedAtMs,
              notice: res.notice,
              error: null,
              loading: false,
            },
          },
          todayHighCount: week === 'this' ? countTodayHighImpact(res.events) : s.todayHighCount,
        }));
      } catch (err) {
        const msg = extractErrorMessage(err);
        set((s) => {
          const prev = s.weeks[week];
          const hasFallback = prev.events.length > 0;
          return {
            weeks: {
              ...s.weeks,
              [week]: {
                ...prev,
                loading: false,
                notice: hasFallback ? `${msg} Showing cached snapshot.` : prev.notice,
                error: hasFallback ? null : msg,
              },
            },
          };
        });
      } finally {
        inFlight.delete(week);
      }
    })();

    inFlight.set(week, task);
    return task;
  },
}));
