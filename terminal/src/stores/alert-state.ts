import { create } from 'zustand';
import { alertClient, writeLocalAlerts } from '@/lib/alerts/alert-client';
import { defaultConditionForPrice, playAlertChime } from '@/lib/alerts/alert-utils';
import type { AlertCondition, AlertTriggerLog, AlertsSnapshot, PriceAlert } from '@/lib/alerts/alert.types';
import type { SymbolCode } from '@/lib/market/market.types';

export interface AlertModalDraft {
  editingId: string | null;
  symbol: SymbolCode;
  price: number;
  precision: number;
  condition: AlertCondition;
  existing?: PriceAlert;
}

export interface InAppAlertToast {
  id: string;
  log: AlertTriggerLog;
}

interface AlertState {
  alerts: PriceAlert[];
  logs: AlertTriggerLog[];
  toasts: InAppAlertToast[];
  unreadCount: number;
  modal: AlertModalDraft | null;
  panelOpen: boolean;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  applySnapshot: (snap: AlertsSnapshot) => void;
  openCreateAlert: (symbol: SymbolCode, price: number, precision: number, livePrice?: number | null) => void;
  openEditAlert: (alert: PriceAlert) => void;
  closeModal: () => void;
  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;
  saveAlert: (alert: PriceAlert) => Promise<void>;
  deleteAlert: (id: string) => Promise<void>;
  toggleAlert: (id: string, enabled: boolean) => Promise<void>;
  clearLogs: () => Promise<void>;
  pushTriggered: (alert: PriceAlert, log: AlertTriggerLog, snap?: AlertsSnapshot | null, playLocalSound?: boolean) => void;
  dismissToast: (id: string) => void;
  sendTestNotification: (title?: string, body?: string, sound?: boolean) => Promise<void>;
}

const TOAST_TTL_MS = 8_000;

export const useAlertStore = create<AlertState>((set, get) => ({
  alerts: [],
  logs: [],
  toasts: [],
  unreadCount: 0,
  modal: null,
  panelOpen: false,
  hydrated: false,

  hydrate: async () => {
    try {
      const snap = await alertClient.load();
      set({ alerts: snap.alerts, logs: snap.logs, hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },

  applySnapshot: (snap) => set({ alerts: snap.alerts, logs: snap.logs }),

  openCreateAlert: (symbol, price, precision, livePrice) =>
    set({
      panelOpen: false,
      modal: {
        editingId: null,
        symbol,
        price: Number(price.toFixed(precision)),
        precision,
        condition: defaultConditionForPrice(price, livePrice),
      },
    }),

  openEditAlert: (alert) =>
    set({
      panelOpen: false,
      modal: {
        editingId: alert.id,
        symbol: alert.symbol,
        price: alert.targetPrice,
        precision: alert.precision,
        condition: alert.condition,
        existing: alert,
      },
    }),

  closeModal: () => set({ modal: null }),

  setPanelOpen: (open) => set((s) => ({ panelOpen: open, unreadCount: open ? 0 : s.unreadCount })),
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen, unreadCount: !s.panelOpen ? 0 : s.unreadCount })),

  saveAlert: async (alert) => {
    const snap = await alertClient.upsert(alert);
    set({ alerts: snap.alerts, logs: snap.logs, modal: null });
  },

  deleteAlert: async (id) => {
    const snap = await alertClient.remove(id);
    set({ alerts: snap.alerts, logs: snap.logs });
  },

  toggleAlert: async (id, enabled) => {
    const snap = await alertClient.toggle(id, enabled);
    set({ alerts: snap.alerts, logs: snap.logs });
  },

  clearLogs: async () => {
    const snap = await alertClient.clearLogs();
    set({ alerts: snap.alerts, logs: snap.logs, unreadCount: 0 });
  },

  pushTriggered: (alert, log, snap, playLocalSound = true) => {
    if (playLocalSound && alert.sound) playAlertChime();
    set((s) => {
      const nextAlerts = snap ? snap.alerts : s.alerts.map((a) => (a.id === alert.id ? alert : a));
      const nextLogs = snap ? snap.logs : [log, ...s.logs].slice(0, 200);
      if (!snap) writeLocalAlerts({ alerts: nextAlerts, logs: nextLogs });
      const nextToasts = [{ id: log.id, log }, ...s.toasts].slice(0, 4);
      return {
        alerts: nextAlerts,
        logs: nextLogs,
        toasts: nextToasts,
        unreadCount: s.panelOpen ? 0 : s.unreadCount + 1,
      };
    });
    window.setTimeout(() => {
      get().dismissToast(log.id);
    }, TOAST_TTL_MS);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  sendTestNotification: async (title, body, sound = true) => {
    if (sound) playAlertChime();
    await alertClient.testDesktop(title, body, sound);
  },
}));
