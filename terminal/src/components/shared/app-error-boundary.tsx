import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

const PREFS_KEY = 'vexel.chart.prefs.v1';

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Vexel] Uncaught UI error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetSymbol = () => {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        delete parsed.symbol;
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(parsed));
      }
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-black px-6 text-center text-white">
        <div className="flex max-w-[440px] flex-col items-center gap-3 rounded-[8px] border border-[#242424] bg-[#090909] p-6 shadow-2xl">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#f23645]/40 bg-[#f23645]/12 text-[#f5505e]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h1 className="text-[14px] font-semibold tracking-[-0.01em]">
            Chart Renderer Encountered an Error
          </h1>
          <p className="w-full break-words rounded-[4px] border border-[#222222] bg-[#141414] px-3 py-2 font-mono text-[10.5px] text-neutral-300">
            {this.state.error.message || 'Unexpected runtime error'}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <button
              type="button"
              onClick={this.handleResetSymbol}
              className="h-[30px] rounded-[4px] border border-[#242424] bg-[#141414] px-3 text-[11px] font-medium text-neutral-200 hover:border-neutral-500 hover:text-white cursor-pointer"
            >
              Reset Active Symbol
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] bg-white px-3 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reload App
            </button>
          </div>
        </div>
      </div>
    );
  }
}
