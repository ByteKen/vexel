import { useEffect, useRef, useState } from 'react';
import { Bell, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import { conditionShortLabel, formatRelativeTime } from '@/lib/alerts/alert-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useAlertStore } from '@/stores/alert-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

export function AlertsHeaderButton() {
  const alerts = useAlertStore((s) => s.alerts);
  const logs = useAlertStore((s) => s.logs);
  const unreadCount = useAlertStore((s) => s.unreadCount);
  const panelOpen = useAlertStore((s) => s.panelOpen);
  const togglePanel = useAlertStore((s) => s.togglePanel);
  const setPanelOpen = useAlertStore((s) => s.setPanelOpen);
  const openCreateAlert = useAlertStore((s) => s.openCreateAlert);
  const openEditAlert = useAlertStore((s) => s.openEditAlert);
  const toggleAlert = useAlertStore((s) => s.toggleAlert);
  const deleteAlert = useAlertStore((s) => s.deleteAlert);
  const clearLogs = useAlertStore((s) => s.clearLogs);
  const sendTestNotification = useAlertStore((s) => s.sendTestNotification);

  const symbol = useWorkspaceStore((s) => s.symbol);
  const setSymbol = useWorkspaceStore((s) => s.setSymbol);

  const [tab, setTab] = useState<'alerts' | 'log'>('alerts');
  const [tested, setTested] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!panelOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current?.contains(e.target as Node)) return;
      setPanelOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanelOpen(false);
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [panelOpen, setPanelOpen]);

  const activeCount = alerts.filter((a) => a.enabled).length;

  const handleNewAlert = () => {
    const spec = getSymbolSpec(symbol);
    const live = tickBus.getLatest(symbol)?.bid ?? 0;
    openCreateAlert(symbol, live > 0 ? live : 0, spec.precision, live > 0 ? live : null);
  };

  const handleTest = async () => {
    await sendTestNotification();
    setTested(true);
    window.setTimeout(() => setTested(false), 2000);
  };

  return (
    <div ref={wrapRef} className="relative" onMouseDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={togglePanel}
        title="Price alerts (Alt+A to create)"
        aria-label="Price alerts"
        aria-expanded={panelOpen}
        className={cn(
          'relative flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
          panelOpen
            ? 'border-line-focus bg-hover text-white'
            : activeCount > 0
              ? 'border-[#e5b84b]/35 bg-[#e5b84b]/10 text-[#e5b84b] hover:border-[#e5b84b]/60'
              : 'border-line bg-surface-deep text-ink-secondary hover:border-line-focus hover:text-ink',
        )}
      >
        <Bell className="h-3.5 w-3.5" />
        {activeCount > 0 && <span className="font-num text-[10.5px]">{activeCount}</span>}
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[#e5b84b] ring-2 ring-surface" />
        )}
      </button>

      {panelOpen && (
        <div className="fixed right-3 top-[48px] z-[80] flex max-h-[480px] w-[356px] flex-col overflow-hidden rounded-[7px] border border-line bg-elevated shadow-[0_20px_54px_rgba(0,0,0,0.92)]">
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <div className="flex items-center gap-3 text-[11.5px]">
              <button
                type="button"
                onClick={() => setTab('alerts')}
                className={cn('cursor-pointer font-medium transition-colors', tab === 'alerts' ? 'text-white' : 'text-ink-muted hover:text-ink-secondary')}
              >
                Alerts <span className="font-num text-[10px] text-ink-muted">({activeCount}/{alerts.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('log')}
                className={cn('cursor-pointer font-medium transition-colors', tab === 'log' ? 'text-white' : 'text-ink-muted hover:text-ink-secondary')}
              >
                Log <span className="font-num text-[10px] text-ink-muted">({logs.length})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handleNewAlert}
              className="inline-flex h-[24px] items-center gap-1 rounded-[4px] bg-white px-2 text-[10.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>Add</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-line-muted">
            {tab === 'alerts' ? (
              alerts.length === 0 ? (
                <div className="px-4 py-8 text-center text-[11.5px] text-ink-muted">
                  No price alerts yet. Right-click the chart or press <span className="font-num text-ink-secondary">Alt+A</span> to create one.
                </div>
              ) : (
                alerts.map((al) => (
                  <div key={al.id} className="group flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-hover">
                    <button
                      type="button"
                      onClick={() => { setSymbol(al.symbol); setPanelOpen(false); }}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', al.enabled ? 'bg-[#e5b84b]' : 'bg-line-focus')} />
                        <span className={cn('font-num text-[11.5px] font-semibold', al.enabled ? 'text-white' : 'text-ink-muted')}>
                          {al.symbol}
                        </span>
                        <span className="text-[10.5px] text-ink-secondary">{conditionShortLabel(al.condition)}</span>
                        <span className="font-num text-[11px] text-[#e5b84b]">{formatPrice(al.targetPrice, al.precision)}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-ink-muted">
                        {al.name || al.message || (al.enabled ? 'Active · Desktop notify' : al.triggerCount > 0 ? `Triggered (${al.triggerCount}×)` : 'Paused')}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        title={al.enabled ? 'Pause alert' : 'Reactivate alert'}
                        onClick={() => { void toggleAlert(al.id, !al.enabled); }}
                        className="flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:bg-hover hover:text-white cursor-pointer"
                      >
                        {al.enabled ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        title="Edit alert"
                        onClick={() => openEditAlert(al)}
                        className="flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:bg-hover hover:text-white cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Delete alert"
                        onClick={() => { void deleteAlert(al.id); }}
                        className="flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:bg-bear/20 hover:text-bear-bright cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))
              )
            ) : logs.length === 0 ? (
              <div className="px-4 py-8 text-center text-[11.5px] text-ink-muted">
                Triggered alerts will appear here.
              </div>
            ) : (
              logs.map((log) => (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => { setSymbol(log.symbol); setPanelOpen(false); }}
                  className="flex w-full flex-col gap-0.5 px-3.5 py-2.5 text-left hover:bg-hover cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-num text-[11px] font-semibold text-white">
                      {log.symbol} · {conditionShortLabel(log.condition)} {formatPrice(log.targetPrice, log.precision)}
                    </span>
                    <span className="font-num text-[9.5px] text-ink-muted">{formatRelativeTime(log.triggeredAtMs)}</span>
                  </div>
                  <span className="truncate text-[10px] text-ink-secondary">
                    Hit {formatPrice(log.triggeredPrice, log.precision)}{log.message ? ` — ${log.message}` : ''}
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t border-line bg-surface-deep px-3.5 py-2 text-[10.5px]">
            <button
              type="button"
              onClick={() => { void handleTest(); }}
              className="text-ink-secondary hover:text-white cursor-pointer"
            >
              {tested ? '✓ Desktop alert sent' : 'Test desktop alert'}
            </button>
            {tab === 'log' && logs.length > 0 && (
              <button type="button" onClick={() => { void clearLogs(); }} className="text-ink-muted hover:text-bear-bright cursor-pointer">
                Clear log
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
