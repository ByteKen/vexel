import { useEffect, useRef } from 'react';
import type { StressSamplePath } from '@/lib/backtest/backtest-stress.types';

interface MonteCarloFanChartProps {
  paths: readonly StressSamplePath[];
  medianPath: readonly number[];
  targetPct: number;
  maxDdPct: number;
  passedCount: number;
  failedCount: number;
}

export function MonteCarloFanChart({
  paths, medianPath, targetPct, maxDdPct, passedCount, failedCount,
}: MonteCarloFanChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const paint = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(118, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const padL = 8;
      const padR = 56;
      const padT = 14;
      const padB = 14;
      const plotW = Math.max(40, w - padL - padR);
      const plotH = Math.max(40, h - padT - padB);

      let minY = -Math.max(maxDdPct, 2) * 1.12;
      let maxY = Math.max(targetPct, 2) * 1.16;
      for (const sp of paths) {
        for (const v of sp.points) {
          if (v < minY) minY = v;
          if (v > maxY) maxY = v;
        }
      }
      const span = Math.max(1, maxY - minY);
      const maxHorizon = Math.max(4, ...paths.map((sp) => sp.daysUsed ?? sp.points.length));
      const toY = (pct: number) => padT + (1 - (pct - minY) / span) * plotH;
      const toXNorm = (idx: number, len: number, daysUsed?: number) => {
        const endFrac = daysUsed && daysUsed > 0 ? Math.min(1, daysUsed / maxHorizon) : 1;
        return padL + (len <= 1 ? 0 : (idx / (len - 1)) * endFrac * plotW);
      };

      // Zero start line
      const yZero = toY(0);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, yZero);
      ctx.lineTo(padL + plotW, yZero);
      ctx.stroke();

      // Target line (+targetPct)
      const yTarget = toY(targetPct);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(20, 212, 176, 0.52)';
      ctx.beginPath();
      ctx.moveTo(padL, yTarget);
      ctx.lineTo(padL + plotW, yTarget);
      ctx.stroke();

      // Max DD limit line (-maxDdPct)
      const yLimit = toY(-maxDdPct);
      ctx.strokeStyle = 'rgba(245, 80, 94, 0.52)';
      ctx.beginPath();
      ctx.moveTo(padL, yLimit);
      ctx.lineTo(padL + plotW, yLimit);
      ctx.stroke();
      ctx.restore();

      // Right-edge labels
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#14d4b0';
      ctx.fillText(`+${targetPct.toFixed(0)}%`, padL + plotW + 6, Math.max(10, Math.min(h - 10, yTarget)));
      ctx.fillStyle = '#71717a';
      ctx.fillText('0%', padL + plotW + 6, Math.max(10, Math.min(h - 10, yZero)));
      ctx.fillStyle = '#f5505e';
      ctx.fillText(`-${maxDdPct.toFixed(0)}%`, padL + plotW + 6, Math.max(10, Math.min(h - 10, yLimit)));

      // Simulated sample paths scaled by actual elapsed trading days (failed first, passed on top)
      for (const passFilter of [false, true]) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = passFilter ? 'rgba(20, 212, 176, 0.34)' : 'rgba(245, 80, 94, 0.25)';
        ctx.fillStyle = passFilter ? 'rgba(20, 212, 176, 0.72)' : 'rgba(245, 80, 94, 0.55)';
        for (const sp of paths) {
          if (sp.passed !== passFilter || sp.points.length < 2) continue;
          ctx.beginPath();
          let lastX = padL;
          let lastY = yZero;
          for (let i = 0; i < sp.points.length; i += 1) {
            lastX = toXNorm(i, sp.points.length, sp.daysUsed);
            lastY = toY(sp.points[i]);
            if (i === 0) ctx.moveTo(lastX, lastY);
            else ctx.lineTo(lastX, lastY);
          }
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(lastX, lastY, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Median trajectory
      if (medianPath.length >= 2) {
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fafafa';
        ctx.shadowColor = 'rgba(255, 255, 255, 0.22)';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        for (let i = 0; i < medianPath.length; i += 1) {
          const x = toXNorm(i, medianPath.length);
          const y = toY(medianPath[i]);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    };

    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [paths, medianPath, targetPct, maxDdPct]);

  const samplePassed = paths.filter((p) => p.passed).length;
  const sampleFailed = paths.length - samplePassed;

  return (
    <div className="flex flex-col rounded-[6px] border border-line bg-surface p-2">
      <div ref={wrapRef} className="relative h-[136px] w-full">
        <canvas ref={canvasRef} className="block h-full w-full" aria-label="Monte Carlo simulated equity paths" />
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line-muted/70 pt-1.5 font-num text-[9.5px] text-ink-muted">
        <span>Showing {paths.length} of {(passedCount + failedCount).toLocaleString()} simulated paths</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 text-bull-bright">
            <span className="h-1.5 w-3 rounded-full bg-bull-bright/80" />
            Passed ({samplePassed})
          </span>
          <span className="inline-flex items-center gap-1 text-bear-bright">
            <span className="h-1.5 w-3 rounded-full bg-bear-bright/80" />
            Failed ({sampleFailed})
          </span>
          <span className="inline-flex items-center gap-1 text-ink">
            <span className="h-[2px] w-3 bg-white" />
            Median
          </span>
        </div>
      </div>
    </div>
  );
}
