import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderChartPng } from '@/lib/bridge/chart-snapshot-utils';
import type { IChartApi } from 'lightweight-charts';

describe('chart-snapshot-utils', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('captures the top primitive layer without crosshair so drawings appear in snapshots', () => {
    const rawCanvas = { width: 1280, height: 720 } as unknown as HTMLCanvasElement;
    const takeScreenshot = vi.fn(() => rawCanvas);
    const chart = { takeScreenshot } as unknown as IChartApi;

    const gradient = { addColorStop: vi.fn() };
    const ctx = {
      fillStyle: '',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      createLinearGradient: vi.fn(() => gradient),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
    };
    const outCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
      toDataURL: vi.fn(() => 'data:image/png;base64,MOCK'),
    };
    vi.stubGlobal('document', { createElement: vi.fn(() => outCanvas) });

    const shot = renderChartPng(chart, 'BTCUSD', '5m');

    expect(takeScreenshot).toHaveBeenCalledTimes(1);
    expect(takeScreenshot).toHaveBeenCalledWith(true, false);
    expect(ctx.drawImage).toHaveBeenCalledWith(rawCanvas, 0, 0);
    expect(shot).toEqual({
      symbol: 'BTCUSD',
      timeframe: '5m',
      width: 1280,
      height: 720,
      dataUrl: 'data:image/png;base64,MOCK',
    });
  });

  it('returns null when the screenshot canvas is empty', () => {
    const takeScreenshot = vi.fn(() => ({ width: 0, height: 0 }) as unknown as HTMLCanvasElement);
    const chart = { takeScreenshot } as unknown as IChartApi;

    expect(renderChartPng(chart, 'GOLD', '15m')).toBeNull();
    expect(takeScreenshot).toHaveBeenCalledWith(true, false);
  });
});
