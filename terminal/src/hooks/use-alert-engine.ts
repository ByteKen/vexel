import { useEffect } from 'react';
import { alertClient } from '@/lib/alerts/alert-client';
import { evaluateAlertCondition, formatAlertSummary, passesFrequencyGate } from '@/lib/alerts/alert-utils';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { tickBus } from '@/lib/market/tick-bus';
import { useAlertStore } from '@/stores/alert-state';
import type { AlertTriggerLog, AlertTriggeredEventPayload, AlertsSnapshot } from '@/lib/alerts/alert.types';

/** Hydrates persisted price alerts and listens for Rust-evaluated triggers (or runs browser fallback). */
export function useAlertEngine(): void {
  useEffect(() => {
    void useAlertStore.getState().hydrate();

    if (isTauriRuntime()) {
      let unlistenTrig: (() => void) | undefined;
      let unlistenUpd: (() => void) | undefined;
      let disposed = false;

      void import('@tauri-apps/api/event').then(({ listen }) => {
        if (disposed) return;
        void listen<AlertTriggeredEventPayload>('vexel://alert-triggered', (event) => {
          if (disposed || !event.payload) return;
          const { alert, log, snapshot } = event.payload;
          const playInApp = typeof document !== 'undefined' && document.visibilityState === 'visible';
          useAlertStore.getState().pushTriggered(alert, log, snapshot, playInApp);
        }).then((fn) => { if (disposed) fn(); else unlistenTrig = fn; });

        void listen<AlertsSnapshot>('vexel://alerts-updated', (event) => {
          if (!disposed && event.payload) useAlertStore.getState().applySnapshot(event.payload);
        }).then((fn) => { if (disposed) fn(); else unlistenUpd = fn; });
      });

      return () => {
        disposed = true;
        unlistenTrig?.();
        unlistenUpd?.();
      };
    }

    // Browser-only dev fallback when running Vite without the Tauri Rust host
    const lastPrice = new Map<string, number>();
    return tickBus.subscribeAll((quote) => {
      const sym = quote.symbol.toUpperCase();
      const prev = lastPrice.get(sym);
      lastPrice.set(sym, quote.bid);
      const nowMs = Date.now();
      const state = useAlertStore.getState();

      for (const alert of state.alerts) {
        if (!alert.enabled || alert.symbol.toUpperCase() !== sym) continue;
        if (alert.expiresAtMs && nowMs >= alert.expiresAtMs) {
          void state.toggleAlert(alert.id, false);
          continue;
        }
        if (!passesFrequencyGate(alert, quote.bar.time, nowMs)) continue;
        if (!evaluateAlertCondition(alert.condition, alert.targetPrice, prev, quote.bid)) continue;

        const updated = {
          ...alert,
          lastTriggeredMs: nowMs,
          lastTriggeredBarTime: quote.bar.time,
          triggerCount: alert.triggerCount + 1,
          enabled: alert.frequency === 'only-once' ? false : alert.enabled,
        };
        const log: AlertTriggerLog = {
          id: `alog-${nowMs}-${Math.floor(Math.random() * 999)}`,
          alertId: alert.id,
          symbol: alert.symbol,
          condition: alert.condition,
          targetPrice: alert.targetPrice,
          triggeredPrice: quote.bid,
          name: alert.name,
          message: alert.message,
          triggeredAtMs: nowMs,
          precision: alert.precision,
        };
        if (alert.desktopNotify) {
          const { title, body } = formatAlertSummary(alert, quote.bid);
          void alertClient.sendBrowserNotification(title, body);
        }
        state.pushTriggered(updated, log, null, true);
      }
    });
  }, []);
}
