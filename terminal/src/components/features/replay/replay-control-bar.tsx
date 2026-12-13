import { useEffect, useRef } from 'react';
import {
  ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Scissors, Upload, X,
} from 'lucide-react';
import { parseCsvOhlcv } from '@/lib/backtest/csv-ohlcv-parser';
import { formatMoney, formatSignedMoney } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useBacktestStore } from '@/stores/backtest-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { ReplaySpeed } from '@/lib/backtest/backtest.types';

const SPEEDS: ReplaySpeed[] = [0.5, 1, 2, 5, 10];

export function ReplayControlBar() {
  const status = useReplayStore((s) => s.status);
  const playing = useReplayStore((s) => s.playing);
  const speed = useReplayStore((s) => s.speed);
  const sourceBars = useReplayStore((s) => s.sourceBars);
  const sourceLabel = useReplayStore((s) => s.sourceLabel);
  const cursorIndex = useReplayStore((s) => s.cursorIndex);
  const paper = useReplayStore((s) => s.paper);
  const enterPickMode = useReplayStore((s) => s.enterPickMode);
  const startReplayAt = useReplayStore((s) => s.startReplayAt);
  const exitReplay = useReplayStore((s) => s.exitReplay);
  const togglePlay = useReplayStore((s) => s.togglePlay);
  const setSpeed = useReplayStore((s) => s.setSpeed);
  const stepForward = useReplayStore((s) => s.stepForward);
  const stepBackward = useReplayStore((s) => s.stepBackward);
  const seekToIndex = useReplayStore((s) => s.seekToIndex);
  const resetPaperAccount = useReplayStore((s) => s.resetPaperAccount);
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const setCsvDataset = useBacktestStore((s) => s.setCsvDataset);
  const fileRef = useRef<HTMLInputElement>(null);

  // Playback timer
  useEffect(() => {
    if (status !== 'active' || !playing) return;
    const ms = Math.max(90, Math.round(1000 / speed));
    const id = window.setInterval(() => {
      useReplayStore.getState().stepForward();
    }, ms);
    return () => window.clearInterval(id);
  }, [status, playing, speed]);

  // Playback keyboard shortcuts: Space = play/pause, ArrowRight = +1 bar, ArrowLeft = -1 bar
  useEffect(() => {
    if (status !== 'active') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        useReplayStore.getState().togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        useReplayStore.getState().stepForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        useReplayStore.getState().stepBackward();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status]);

  if (status !== 'active' || sourceBars.length === 0) return null;

  const curBar = sourceBars[cursorIndex];
  const atStart = cursorIndex <= 1;
  const atEnd = cursorIndex >= sourceBars.length - 1;
  const netPnl = paper.equity - paper.initialCapital;
  const tsLabel = curBar ? new Date(curBar.time * 1000).toISOString().slice(5, 16).replace('T', ' ') : '';

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = parseCsvOhlcv(await file.text(), file.name);
      setCsvDataset(parsed);
      startReplayAt(Math.max(1, Math.floor(parsed.bars.length * 0.4)), parsed.bars, symbol, timeframe, `CSV: ${parsed.name}`);
    } catch (err) {
      useWorkspaceStore.getState().appendBridgeLog('WARN', `CSV import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute bottom-8 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-amber-500/55 bg-[#0a0a0a]/96 px-2.5 py-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.9)] backdrop-blur-md select-none"
    >
      <input ref={fileRef} type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={(e) => void handleCsvUpload(e)} />

      <span className="rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 font-num text-[9.5px] font-semibold uppercase tracking-[0.06em] text-amber-300 whitespace-nowrap">
        REPLAY
      </span>

      <button
        type="button"
        title="Pick new start candle"
        onClick={() => enterPickMode(symbol, timeframe)}
        className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-line bg-elevated text-ink-secondary hover:border-amber-500/60 hover:text-amber-300 cursor-pointer"
      >
        <Scissors className="h-3 w-3" />
      </button>

      <button
        type="button"
        disabled={atStart}
        title="Step back 1 bar (←)"
        onClick={stepBackward}
        className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink disabled:opacity-35 cursor-pointer"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        disabled={atEnd && !playing}
        title={playing ? 'Pause (Space)' : 'Play (Space)'}
        onClick={togglePlay}
        className="flex h-[28px] w-[28px] items-center justify-center rounded-full bg-amber-400 text-black hover:bg-amber-300 disabled:opacity-40 cursor-pointer"
      >
        {playing ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
      </button>

      <button
        type="button"
        disabled={atEnd}
        title="Step forward 1 bar (→)"
        onClick={stepForward}
        className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink disabled:opacity-35 cursor-pointer"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>

      <select
        aria-label="Replay speed"
        value={speed}
        onChange={(e) => setSpeed(Number(e.target.value) as ReplaySpeed)}
        className="h-[26px] rounded-full border border-line bg-elevated px-2 font-num text-[10px] font-medium text-ink outline-none hover:border-line-focus cursor-pointer"
      >
        {SPEEDS.map((sp) => (
          <option key={sp} value={sp} className="bg-[#121212] text-ink">
            {sp}×
          </option>
        ))}
      </select>

      <div className="hidden lg:flex items-center gap-1.5 px-1">
        <input
          type="range"
          min={1}
          max={Math.max(1, sourceBars.length - 1)}
          value={cursorIndex}
          onChange={(e) => seekToIndex(Number(e.target.value))}
          aria-label="Replay bar timeline"
          className="h-1 w-[84px] accent-amber-400 cursor-pointer"
        />
        <span className="font-num text-[9.5px] text-ink-secondary whitespace-nowrap">
          {cursorIndex + 1}/{sourceBars.length}
        </span>
        {tsLabel && <span className="font-num text-[9.5px] text-ink-muted whitespace-nowrap">· {tsLabel}</span>}
      </div>

      <span className="h-4 w-px bg-line" />

      <div className="flex items-center gap-1.5 px-1 font-num text-[10px] whitespace-nowrap" title={`Source: ${sourceLabel}`}>
        <span className="text-ink-muted">SIM</span>
        <span className="font-medium text-ink">{formatMoney(paper.equity)}</span>
        <span className={cn('font-medium', netPnl >= 0 ? 'text-bull-bright' : 'text-bear-bright')}>
          {formatSignedMoney(netPnl)}
        </span>
      </div>

      <button
        type="button"
        title="Import CSV OHLCV for offline Replay"
        onClick={() => fileRef.current?.click()}
        className="flex h-[24px] w-[24px] items-center justify-center rounded-full text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
      >
        <Upload className="h-3 w-3" />
      </button>

      <button
        type="button"
        title="Reset simulated paper account"
        onClick={resetPaperAccount}
        className="flex h-[24px] w-[24px] items-center justify-center rounded-full text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
      >
        <RotateCcw className="h-3 w-3" />
      </button>

      <button
        type="button"
        title="Exit Bar Replay"
        aria-label="Exit Bar Replay"
        onClick={exitReplay}
        className="flex h-[24px] w-[24px] items-center justify-center rounded-full text-ink-muted hover:bg-bear/20 hover:text-bear-bright cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
