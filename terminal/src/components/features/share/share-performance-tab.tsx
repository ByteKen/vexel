import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Download } from 'lucide-react';
import { exportDataUrlFile } from '@/lib/desktop-export';
import { buildEquityCurve, buildMonthCalendar } from '@/lib/history/performance-calendar-utils';
import {
  getCachedTaviLogoImage,
  loadTaviLogoImage,
  SHARE_CARD_H,
  SHARE_CARD_W,
} from '@/lib/share/share-card-primitives';
import { copyPngDataUrlToClipboard } from '@/lib/share/share-drawings-codec';
import { paintCalendarPerformanceCard } from '@/lib/share/share-performance-card-renderer';
import { useShareStore } from '@/stores/share-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function SharePerformanceTab() {
  const history = useWorkspaceStore((s) => s.history);
  const balance = useWorkspaceStore((s) => s.balance);
  const privacyMode = useShareStore((s) => s.privacyMode);

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [symbolFilter, setSymbolFilter] = useState<string>('ALL');
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(() => getCachedTaviLogoImage());
  const [logoReady, setLogoReady] = useState<boolean>(() => getCachedTaviLogoImage() !== null);
  const [painted, setPainted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (logoReady) return;
    let active = true;
    void loadTaviLogoImage().then((img) => {
      if (!active) return;
      setLogoImg(img);
      setLogoReady(true);
    });
    return () => { active = false; };
  }, [logoReady]);

  const symbolOptions = useMemo(
    () => Array.from(new Set(history.map((r) => r.symbol))).sort(),
    [history],
  );
  const filteredHistory = useMemo(
    () => (symbolFilter === 'ALL' ? history : history.filter((r) => r.symbol === symbolFilter)),
    [history, symbolFilter],
  );
  const calendar = useMemo(
    () => buildMonthCalendar(year, monthIndex, filteredHistory),
    [year, monthIndex, filteredHistory],
  );
  const curve = useMemo(() => buildEquityCurve(calendar.monthTrades), [calendar.monthTrades]);

  useEffect(() => {
    if (!logoReady || !canvasRef.current) return;
    const ok = paintCalendarPerformanceCard(canvasRef.current, {
      calendar,
      equityCurve: curve,
      accountBalance: balance,
      privacyMode,
      symbolFilter,
      logoImg,
    });
    if (ok) setPainted(true);
  }, [calendar, curve, balance, privacyMode, symbolFilter, logoImg, logoReady]);

  const stepMonth = (delta: number) => {
    const next = new Date(year, monthIndex + delta, 1);
    setYear(next.getFullYear());
    setMonthIndex(next.getMonth());
  };

  const handleCopy = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !painted) return;
    if (await copyPngDataUrlToClipboard(canvas.toDataURL('image/png'))) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !painted) return;
    setSaveError(null);
    const symPart = symbolFilter === 'ALL' ? '' : `_${symbolFilter}`;
    const filename = `tavi_performance${symPart}_${year}_${String(monthIndex + 1).padStart(2, '0')}.png`;
    try {
      const res = await exportDataUrlFile(canvas.toDataURL('image/png'), filename);
      if (res.status === 'saved') {
        setSaved(true);
        window.setTimeout(() => setSaved(false), 1800);
      } else if (res.status === 'error') {
        setSaveError(res.error ?? 'Could not save PNG file.');
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not export PNG.');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-[5px] border border-line bg-surface px-1 py-0.5 text-ink">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => stepMonth(-1)}
            className="flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[116px] text-center text-[11px] font-semibold">
            {MONTHS[monthIndex]} {year}
          </span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => stepMonth(1)}
            className="flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <select
          aria-label="Filter performance by symbol"
          value={symbolFilter}
          onChange={(e) => setSymbolFilter(e.target.value)}
          className="h-[28px] rounded-[5px] border border-line bg-surface px-2.5 font-num text-[10.5px] text-ink outline-none focus:border-line-focus cursor-pointer"
        >
          <option value="ALL" className="bg-elevated">All Symbols ({history.length})</option>
          {symbolOptions.map((sym) => (
            <option key={sym} value={sym} className="bg-elevated">{sym}</option>
          ))}
        </select>
      </div>

      <div className="relative overflow-hidden rounded-[8px] border border-line bg-surface-deep shadow-lg">
        {!painted && (
          <div className="absolute inset-0 flex animate-pulse flex-col gap-3 bg-surface p-5">
            <div className="flex items-center justify-between">
              <div className="h-6 w-40 rounded-[6px] bg-elevated" />
              <div className="h-6 w-28 rounded-[6px] bg-elevated" />
            </div>
            <div className="grid flex-1 grid-cols-12 gap-3">
              <div className="col-span-5 flex flex-col gap-2.5">
                <div className="h-28 rounded-[8px] bg-elevated" />
                <div className="grid flex-1 grid-cols-2 gap-2">
                  <div className="rounded-[8px] bg-elevated" />
                  <div className="rounded-[8px] bg-elevated" />
                </div>
              </div>
              <div className="col-span-7 rounded-[8px] bg-elevated" />
            </div>
          </div>
        )}
        <canvas
          ref={canvasRef}
          width={SHARE_CARD_W}
          height={SHARE_CARD_H}
          aria-label={`${MONTHS[monthIndex]} ${year} Monthly Performance Card`}
          className="block aspect-video w-full"
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 truncate text-[10.5px] text-bear-bright">{saveError ?? ''}</div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={!painted}
            onClick={() => void handleCopy()}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[5px] bg-white px-3.5 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Card'}</span>
          </button>
          <button
            type="button"
            disabled={!painted}
            onClick={() => void handleSave()}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[5px] border border-line bg-elevated px-3 text-[11px] font-medium text-ink hover:border-line-focus disabled:opacity-40 cursor-pointer"
          >
            {saved ? <Check className="h-3.5 w-3.5 text-bull-bright" /> : <Download className="h-3.5 w-3.5" />}
            <span>{saved ? 'Saved' : 'Save PNG'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
