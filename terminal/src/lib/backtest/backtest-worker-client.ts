import { runStrategyBacktest } from './strategy-backtest-runner';
import type { BacktestReport } from './backtest.types';
import type { BacktestWorkerResponse } from './backtest.worker';
import type { RunStrategyBacktestParams } from './strategy-backtest-runner';

interface PendingJob {
  resolve: (report: BacktestReport) => void;
  reject: (err: Error) => void;
}

let workerInstance: Worker | null = null;
let workerUnavailable = false;
let nextJobId = 1;
const pendingJobs = new Map<number, PendingJob>();

function ensureWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;
  try {
    const w = new Worker(new URL('./backtest.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<BacktestWorkerResponse>) => {
      const { id, report, error } = ev.data;
      const job = pendingJobs.get(id);
      if (!job) return;
      pendingJobs.delete(id);
      if (report) job.resolve(report);
      else job.reject(new Error(error ?? 'Backtest worker returned empty result.'));
    };
    w.onerror = () => {
      // Fall back cleanly if worker initialization fails in a restricted runtime
      workerUnavailable = true;
      workerInstance = null;
      for (const [, job] of pendingJobs) {
        job.reject(new Error('WORKER_CRASHED'));
      }
      pendingJobs.clear();
    };
    workerInstance = w;
    return w;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

/**
 * Runs a strategy backtest completely off the UI main thread via an ES module Web Worker
 * using Tavi's single-source-of-truth Pine v5 engine, falling back synchronously in Vitest/Node.
 */
export async function runStrategyBacktestAsync(params: RunStrategyBacktestParams): Promise<BacktestReport> {
  const worker = ensureWorker();
  if (!worker) {
    return runStrategyBacktest(params);
  }
  const id = nextJobId++;
  return new Promise<BacktestReport>((resolve, reject) => {
    pendingJobs.set(id, { resolve, reject });
    try {
      worker.postMessage({ id, params });
    } catch {
      pendingJobs.delete(id);
      resolve(runStrategyBacktest(params));
    }
  }).catch((err: unknown) => {
    if (err instanceof Error && err.message === 'WORKER_CRASHED') {
      return runStrategyBacktest(params);
    }
    throw err;
  });
}
