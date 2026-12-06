import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import type { AlertsSnapshot, PriceAlert } from './alert.types';

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

const STORAGE_KEY = 'vexel.priceAlerts.v1';

function readLocal(): AlertsSnapshot {
  if (typeof window === 'undefined') return { alerts: [], logs: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { alerts: [], logs: [] };
    const parsed = JSON.parse(raw) as Partial<AlertsSnapshot>;
    return {
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return { alerts: [], logs: [] };
  }
}

export function writeLocalAlerts(snap: AlertsSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // ignore quota errors
  }
}

async function sendBrowserNotification(title: string, body: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'default') {
    await Notification.requestPermission().catch(() => 'denied');
  }
  if (Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}

export const alertClient = {
  async load(): Promise<AlertsSnapshot> {
    if (!isTauriRuntime()) return readLocal();
    return tauriInvoke<AlertsSnapshot>('load_price_alerts');
  },

  async upsert(alert: PriceAlert): Promise<AlertsSnapshot> {
    if (!isTauriRuntime()) {
      const cur = readLocal();
      const exists = cur.alerts.some((a) => a.id === alert.id);
      const next: AlertsSnapshot = {
        ...cur,
        alerts: exists ? cur.alerts.map((a) => (a.id === alert.id ? alert : a)) : [alert, ...cur.alerts],
      };
      writeLocalAlerts(next);
      return next;
    }
    return tauriInvoke<AlertsSnapshot>('upsert_price_alert', { alert });
  },

  async remove(id: string): Promise<AlertsSnapshot> {
    if (!isTauriRuntime()) {
      const cur = readLocal();
      const next: AlertsSnapshot = { ...cur, alerts: cur.alerts.filter((a) => a.id !== id) };
      writeLocalAlerts(next);
      return next;
    }
    return tauriInvoke<AlertsSnapshot>('delete_price_alert', { id });
  },

  async toggle(id: string, enabled: boolean): Promise<AlertsSnapshot> {
    if (!isTauriRuntime()) {
      const cur = readLocal();
      const next: AlertsSnapshot = {
        ...cur,
        alerts: cur.alerts.map((a) =>
          a.id === id
            ? { ...a, enabled, lastTriggeredMs: enabled && a.frequency === 'only-once' ? null : a.lastTriggeredMs }
            : a,
        ),
      };
      writeLocalAlerts(next);
      return next;
    }
    return tauriInvoke<AlertsSnapshot>('toggle_price_alert', { id, enabled });
  },

  async clearLogs(): Promise<AlertsSnapshot> {
    if (!isTauriRuntime()) {
      const cur = readLocal();
      const next: AlertsSnapshot = { ...cur, logs: [] };
      writeLocalAlerts(next);
      return next;
    }
    return tauriInvoke<AlertsSnapshot>('clear_alert_logs');
  },

  async testDesktop(title?: string, body?: string, sound = true): Promise<void> {
    if (!isTauriRuntime()) {
      await sendBrowserNotification(title ?? 'VEXEL · Test Price Alert', body ?? 'Desktop alert preview');
      return;
    }
    await tauriInvoke('test_desktop_alert', { title, body, sound });
  },

  sendBrowserNotification,
};
