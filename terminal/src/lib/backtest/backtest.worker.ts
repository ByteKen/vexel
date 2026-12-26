import { runStrategyBacktest } from './strategy-backtest-runner';
import type { BacktestReport } from './backtest.types';
import type { RunStrategyBacktestParams } from './strategy-backtest-runner';

export interface BacktestWorkerRequest {
  id: number;
  params: RunStrategyBacktestParams;
}

export interface BacktestWorkerResponse {
  id: number;
  report?: BacktestReport;
  error?: string;
}

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<BacktestWorkerRequest>) => void) | null;
  postMessage: (msg: BacktestWorkerResponse) => void;
};

ctx.onmessage = (ev: MessageEvent<BacktestWorkerRequest>) => {
  const { id, params } = ev.data;
  try {
    const report = runStrategyBacktest(params);
    ctx.postMessage({ id, report });
  } catch (err) {
    ctx.postMessage({
      id,
      error: err instanceof Error ? err.message : 'Backtest worker failed unexpectedly.',
    });
  }
};
