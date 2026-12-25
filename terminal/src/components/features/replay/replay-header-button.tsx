import { useRef } from 'react';
import { Rewind, Upload } from 'lucide-react';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { parseCsvOhlcv } from '@/lib/backtest/csv-ohlcv-parser';
import { cn } from '@/lib/utils';
import { useBacktestStore } from '@/stores/backtest-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

export function ReplayHeaderButton() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const status = useReplayStore((s) => s.status);
  const enterPickMode = useReplayStore((s) => s.enterPickMode);
  const cancelPickMode = useReplayStore((s) => s.cancelPickMode);
  const exitReplay = useReplayStore((s) => s.exitReplay);
  const startReplayAt = useReplayStore((s) => s.startReplayAt);
  const csvDataset = useBacktestStore((s) => s.csvDataset);
  const setCsvDataset = useBacktestStore((s) => s.setCsvDataset);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleClick = () => {
    if (status === 'picking') {
      cancelPickMode();
      return;
    }
    if (status === 'active') {
      exitReplay();
      return;
    }
    const liveBars = getMarketDataset(symbol, timeframe).bars;
    if (liveBars.length >= 2) {
      enterPickMode(symbol, timeframe);
      return;
    }
    if (csvDataset && csvDataset.bars.length >= 2) {
      const startIdx = Math.max(1, Math.floor(csvDataset.bars.length * 0.5));
      startReplayAt(startIdx, csvDataset.bars, symbol, timeframe, `CSV: ${csvDataset.name}`);
      return;
    }
    fileRef.current?.click();
  };

  const handleCsvPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCsvOhlcv(text, file.name);
      setCsvDataset(parsed);
      const startIdx = Math.max(1, Math.floor(parsed.bars.length * 0.4));
      startReplayAt(startIdx, parsed.bars, symbol, timeframe, `CSV: ${parsed.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse CSV';
      useWorkspaceStore.getState().appendBridgeLog('WARN', `CSV import failed: ${msg}`);
    }
  };

  const isHighlighted = status !== 'idle';

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.tsv,.txt"
        className="hidden"
        onChange={(e) => void handleCsvPick(e)}
      />
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={isHighlighted}
        aria-label={status === 'active' ? 'Exit Bar Replay mode' : status === 'picking' ? 'Cancel Replay selection' : 'Bar Replay'}
        title={
          status === 'active'
            ? 'Exit Bar Replay mode'
            : status === 'picking'
              ? 'Cancel Replay start selection (Esc)'
              : 'Bar Replay — rewind candles and practice paper trading (or load CSV offline)'
        }
        className={cn(
          'flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus whitespace-nowrap cursor-pointer',
          isHighlighted
            ? 'border-amber-500/70 bg-amber-500/14 text-amber-300'
            : 'border-transparent text-ink-secondary hover:border-line hover:bg-hover hover:text-ink',
        )}
      >
        {status === 'idle' && getMarketDataset(symbol, timeframe).bars.length < 2 && !csvDataset ? (
          <Upload className="h-3.5 w-3.5 text-ink-muted" />
        ) : (
          <Rewind className={cn('h-3.5 w-3.5', isHighlighted ? 'text-amber-300' : 'text-ink-muted')} />
        )}
        <span className="hidden md:inline">
          {status === 'active' ? 'Replay ON' : status === 'picking' ? 'Pick Bar…' : 'Replay'}
        </span>
      </button>
    </>
  );
}
