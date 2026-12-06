import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlarmClockPlus, X } from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import { ALERT_CONDITION_OPTIONS, ALERT_FREQUENCY_OPTIONS } from '@/lib/alerts/alert.types';
import { conditionLabel } from '@/lib/alerts/alert-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useAlertStore } from '@/stores/alert-state';
import { AlertNotifySection, AlertToggleCheck } from './alert-notify-section';
import type { AlertCondition, AlertFrequency, PriceAlert } from '@/lib/alerts/alert.types';

function msToLocalInput(ms: number | null | undefined): string {
  if (!ms) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AlertModal() {
  const modal = useAlertStore((s) => s.modal);
  const closeModal = useAlertStore((s) => s.closeModal);
  const saveAlert = useAlertStore((s) => s.saveAlert);
  const sendTestNotification = useAlertStore((s) => s.sendTestNotification);

  const [condition, setCondition] = useState<AlertCondition>('crossing');
  const [priceStr, setPriceStr] = useState('');
  const [frequency, setFrequency] = useState<AlertFrequency>('only-once');
  const [openEnded, setOpenEnded] = useState(true);
  const [expiresStr, setExpiresStr] = useState('');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [desktopNotify, setDesktopNotify] = useState(true);
  const [sound, setSound] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!modal) return;
    const ex = modal.existing;
    setCondition(ex?.condition ?? modal.condition);
    setPriceStr(modal.price.toFixed(modal.precision));
    setFrequency(ex?.frequency ?? 'only-once');
    setOpenEnded(!ex?.expiresAtMs);
    setExpiresStr(msToLocalInput(ex?.expiresAtMs ?? Date.now() + 7 * 86_400_000));
    setName(ex?.name ?? '');
    setMessage(ex?.message ?? '');
    setDesktopNotify(ex?.desktopNotify ?? true);
    setSound(ex?.sound ?? true);
    setError(null);
    setTestNotice(null);
  }, [modal]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeModal(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [modal, closeModal]);

  if (!modal) return null;

  const spec = getSymbolSpec(modal.symbol);
  const liveQuote = tickBus.getLatest(modal.symbol);
  const parsedPrice = Number.parseFloat(priceStr);
  const validPrice = Number.isFinite(parsedPrice) && parsedPrice > 0;
  const step = Math.pow(10, -Math.min(modal.precision, 5));
  const delta = validPrice && liveQuote ? parsedPrice - liveQuote.bid : null;
  const deltaPips = delta !== null && spec.pipSize > 0 ? delta / spec.pipSize : null;
  const deltaPct = delta !== null && liveQuote && liveQuote.bid > 0 ? (delta / liveQuote.bid) * 100 : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validPrice) { setError('Enter a valid positive target price.'); return; }
    let expiresAtMs: number | null = null;
    if (!openEnded) {
      const ms = Date.parse(expiresStr);
      if (!Number.isFinite(ms) || ms <= Date.now()) { setError('Expiration must be in the future.'); return; }
      expiresAtMs = ms;
    }
    const ex = modal.existing;
    const sameRule = Boolean(ex && ex.targetPrice === parsedPrice && ex.condition === condition);
    const payload: PriceAlert = {
      id: ex?.id ?? `al-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      symbol: modal.symbol, condition, targetPrice: Number(parsedPrice.toFixed(modal.precision)),
      frequency, enabled: true, name: name.trim(), message: message.trim(), sound, desktopNotify, expiresAtMs,
      createdAtMs: ex?.createdAtMs ?? Date.now(),
      lastTriggeredMs: sameRule ? ex?.lastTriggeredMs : null,
      lastTriggeredBarTime: sameRule ? ex?.lastTriggeredBarTime : null,
      triggerCount: ex?.triggerCount ?? 0, precision: modal.precision,
    };
    try { await saveAlert(payload); } catch (err) { setError(err instanceof Error ? err.message : 'Failed to save alert.'); }
  };

  const handleTest = async () => {
    setTesting(true); setTestNotice(null);
    const labelPrice = validPrice ? formatPrice(parsedPrice, modal.precision) : priceStr;
    try {
      const t = name.trim() ? `Vexel · ${name.trim()}` : `Vexel · ${modal.symbol} ${conditionLabel(condition)}`;
      await sendTestNotification(t, `${modal.symbol} test alert at ${labelPrice}${message.trim() ? ` — ${message.trim()}` : ''}`, sound);
      setTestNotice('Desktop alert sent');
    } catch { setTestNotice('OS blocked'); }
    finally { setTesting(false); window.setTimeout(() => setTestNotice(null), 2600); }
  };

  return createPortal(
    <div
      onMouseDown={(e) => { if (e.target === e.currentTarget) closeModal(); }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 backdrop-blur-[2px]"
    >
      <form
        onSubmit={(e) => { void handleSubmit(e); }}
        role="dialog"
        aria-modal="true"
        aria-label={modal.editingId ? 'Edit alert' : `Create alert on ${modal.symbol}`}
        className="w-[428px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[8px] border border-[#2f2f2f] bg-[#111111] shadow-[0_24px_64px_rgba(0,0,0,0.92)]"
      >
        <div className="flex items-center justify-between border-b border-[#242424] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <AlarmClockPlus className="h-4 w-4 text-[#e5b84b]" />
            <h2 className="text-[14.5px] font-semibold text-white">
              {modal.editingId ? `Edit alert · ${modal.symbol}` : `Create alert on ${modal.symbol}`}
            </h2>
          </div>
          <button type="button" onClick={closeModal} aria-label="Close" className="flex h-7 w-7 items-center justify-center rounded-[5px] text-ink-secondary hover:bg-[#222222] hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 px-5 py-4 text-[12px] text-[#d6d6d6]">
          <div className="grid grid-cols-[96px_1fr] items-center gap-2.5">
            <span className="text-ink-secondary">Condition</span>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as AlertCondition)}
              className="h-[32px] rounded-[5px] border border-[#323232] bg-[#161616] px-2.5 text-[12px] text-ink outline-none focus:border-[#2962ff] cursor-pointer"
            >
              {ALERT_CONDITION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} className="bg-[#121212]">{o.label}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-[96px_1fr] items-start gap-2.5">
            <span className="pt-1.5 text-ink-secondary">Value</span>
            <div>
              <input
                type="number"
                step={step}
                autoFocus
                value={priceStr}
                onChange={(e) => { setPriceStr(e.target.value); setError(null); }}
                className="h-[32px] w-full rounded-[5px] border border-[#323232] bg-[#161616] px-2.5 font-num text-[12.5px] font-medium text-white outline-none focus:border-[#2962ff]"
              />
              {deltaPips !== null && deltaPct !== null && (
                <p className="mt-1 font-num text-[10px] text-ink-muted">
                  Live {formatPrice(liveQuote!.bid, modal.precision)} ·{' '}
                  <span className={delta! >= 0 ? 'text-bull' : 'text-bear-bright'}>
                    {delta! >= 0 ? '+' : ''}{deltaPips.toFixed(1)}p ({delta! >= 0 ? '+' : ''}{deltaPct.toFixed(2)}%)
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-[96px_1fr] items-start gap-2.5">
            <span className="pt-1.5 text-ink-secondary">Trigger</span>
            <div className="grid grid-cols-2 gap-1.5">
              {ALERT_FREQUENCY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  title={opt.hint}
                  onClick={() => setFrequency(opt.value)}
                  className={cn(
                    'h-[28px] rounded-[5px] border px-2 text-[11px] font-medium transition-colors cursor-pointer',
                    frequency === opt.value
                      ? 'border-white bg-white text-black'
                      : 'border-[#2c2c2c] bg-[#151515] text-ink-secondary hover:border-[#4a4a4a] hover:text-white',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-[96px_1fr] items-center gap-2.5">
            <span className="text-ink-secondary">Expiration</span>
            <div className="flex items-center gap-2">
              <AlertToggleCheck checked={openEnded} onToggle={() => setOpenEnded((v) => !v)} label="Open-ended" />
              {!openEnded && (
                <input
                  type="datetime-local"
                  value={expiresStr}
                  onChange={(e) => setExpiresStr(e.target.value)}
                  className="h-[28px] min-w-0 flex-1 rounded-[5px] border border-[#323232] bg-[#161616] px-2 font-num text-[11px] text-ink outline-none focus:border-[#2962ff] [color-scheme:dark]"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-[96px_1fr] items-center gap-2.5">
            <span className="text-ink-secondary">Alert name</span>
            <input type="text" value={name} placeholder={`${modal.symbol} ${conditionLabel(condition).toLowerCase()}`} onChange={(e) => setName(e.target.value)} className="h-[30px] rounded-[5px] border border-[#323232] bg-[#161616] px-2.5 text-[11.5px] text-ink placeholder:text-ink-muted outline-none focus:border-[#2962ff]" />
          </div>
          <div className="grid grid-cols-[96px_1fr] items-start gap-2.5">
            <span className="pt-1.5 text-ink-secondary">Message</span>
            <textarea rows={2} value={message} placeholder="Optional note shown in the desktop notification…" onChange={(e) => setMessage(e.target.value)} className="resize-none rounded-[5px] border border-[#323232] bg-[#161616] px-2.5 py-1.5 text-[11.5px] text-ink placeholder:text-ink-muted outline-none focus:border-[#2962ff]" />
          </div>

          <AlertNotifySection
            desktopNotify={desktopNotify}
            sound={sound}
            testing={testing}
            testNotice={testNotice}
            onToggleDesktop={() => setDesktopNotify((v) => !v)}
            onToggleSound={() => setSound((v) => !v)}
            onTest={() => { void handleTest(); }}
          />

          {error && <p className="text-[11px] text-bear-bright">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#242424] px-5 py-3">
          <button type="button" onClick={closeModal} className="h-[32px] rounded-[5px] border border-[#444444] px-4 text-[12px] font-medium text-white hover:bg-[#1f1f1f] cursor-pointer">Cancel</button>
          <button type="submit" className="h-[32px] rounded-[5px] bg-white px-4 text-[12px] font-semibold text-black hover:bg-neutral-200 cursor-pointer">{modal.editingId ? 'Save' : 'Create'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
