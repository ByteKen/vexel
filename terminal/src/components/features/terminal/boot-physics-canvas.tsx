import { useEffect, useRef } from 'react';
import {
  createBootPhysicsState,
  injectLiquidityShock,
  stepBootPhysics,
  triggerStageImpulse,
} from './boot-physics-engine';
import { renderBootPhysicsFrame } from './boot-physics-renderer';
import type { BootPhysicsStage, BootPhysicsState } from './boot-physics-engine';

interface BootPhysicsCanvasProps {
  stage: BootPhysicsStage;
  className?: string;
}

const AXIS_W = 64;
const PAD_L = 18;
const PAD_R = 16;
const PAD_T = 18;
const PAD_B = 28;

export function BootPhysicsCanvas({ stage, className }: BootPhysicsCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<BootPhysicsState | null>(null);
  const sizeRef = useRef({ width: 680, height: 210, dpr: 1 });
  const prevStageRef = useRef<BootPhysicsStage>(stage);
  const lastPtrRef = useRef<{ yNorm: number; timeMs: number } | null>(null);

  useEffect(() => {
    if (stateRef.current && prevStageRef.current !== stage) {
      prevStageRef.current = stage;
      triggerStageImpulse(stateRef.current, stage);
    }
  }, [stage]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const phys = createBootPhysicsState(prevStageRef.current, reducedMotion);
    stateRef.current = phys;

    const resize = () => {
      const rect = host.getBoundingClientRect();
      const width = Math.max(160, Math.round(rect.width));
      const height = Math.max(120, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      sizeRef.current = { width, height, dpr };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reducedMotion) renderBootPhysicsFrame(ctx, width, height, phys);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(host);

    if (reducedMotion) {
      renderBootPhysicsFrame(ctx, sizeRef.current.width, sizeRef.current.height, phys);
      return () => { ro?.disconnect(); };
    }

    let rafId = 0;
    let lastTs = performance.now();
    const loop = (ts: number) => {
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;
      stepBootPhysics(phys, dt);
      const { width, height } = sizeRef.current;
      renderBootPhysicsFrame(ctx, width, height, phys);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  const projectPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    const innerLeft = PAD_L + PAD_R;
    const innerW = Math.max(1, r.width - AXIS_W - PAD_L - PAD_R * 2);
    const plotH = Math.max(1, r.height - PAD_T - PAD_B);
    const midY = PAD_T + plotH * 0.52;
    const halfScaleY = plotH * 0.44;
    if (x < PAD_L || x > r.width - AXIS_W || y < PAD_T || y > r.height - PAD_B) return null;
    return {
      xNorm: Math.max(0, Math.min(1, (x - innerLeft) / innerW)),
      yNorm: Math.max(-0.9, Math.min(0.9, (midY - y) / halfScaleY)),
    };
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const phys = stateRef.current;
    if (!phys) return;
    const pt = projectPointer(e.clientX, e.clientY);
    if (!pt) {
      phys.pointer.active = false;
      lastPtrRef.current = null;
      return;
    }
    const now = performance.now();
    const prev = lastPtrRef.current;
    if (prev && now > prev.timeMs) {
      const dtSec = Math.max(0.008, (now - prev.timeMs) / 1000);
      phys.pointer.vyNorm = Math.max(-6, Math.min(6, (pt.yNorm - prev.yNorm) / dtSec));
    }
    lastPtrRef.current = { yNorm: pt.yNorm, timeMs: now };
    phys.pointer.active = true;
    phys.pointer.xNorm = pt.xNorm;
    phys.pointer.yNorm = pt.yNorm;
  };

  const handleLeave = () => {
    if (stateRef.current) stateRef.current.pointer.active = false;
    lastPtrRef.current = null;
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const phys = stateRef.current;
    if (!phys) return;
    const pt = projectPointer(e.clientX, e.clientY);
    if (pt) injectLiquidityShock(phys, pt.xNorm, pt.yNorm);
  };

  return (
    <div ref={hostRef} className={className} aria-hidden="true">
      <canvas
        ref={canvasRef}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
        onPointerDown={handleDown}
        className="block h-full w-full cursor-crosshair"
      />
    </div>
  );
}
