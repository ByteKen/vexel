import { isTauriRuntime } from '@/lib/bridge/mt5-client';

const UI_SCALE_KEY = 'vexel.uiScale.v1';

export const UI_SCALE_DEFAULT = 1.0;
export const UI_SCALE_MIN = 0.85;
export const UI_SCALE_MAX = 1.4;
export const UI_SCALE_STEP = 0.05;
export const UI_SCALE_PRESETS = [0.9, 1.0, 1.1, 1.15, 1.25] as const;

type ScaleListener = (scale: number, source: 'boot' | 'user') => void;
const listeners = new Set<ScaleListener>();

export function clampUiScale(raw: number): number {
  if (!Number.isFinite(raw)) return UI_SCALE_DEFAULT;
  const pct = Math.round(raw * 100);
  const clamped = Math.min(Math.round(UI_SCALE_MAX * 100), Math.max(Math.round(UI_SCALE_MIN * 100), pct));
  return clamped / 100;
}

export function stepUiScale(current: number, direction: 1 | -1): number {
  const curPct = Math.round(clampUiScale(current) * 100);
  const stepPct = Math.round(UI_SCALE_STEP * 100);
  return clampUiScale((curPct + direction * stepPct) / 100);
}

export function formatUiScalePct(scale: number): string {
  return `${Math.round(clampUiScale(scale) * 100)}%`;
}

export function loadUiScale(): number {
  if (typeof window === 'undefined') return UI_SCALE_DEFAULT;
  try {
    const raw = window.localStorage.getItem(UI_SCALE_KEY);
    if (!raw) return UI_SCALE_DEFAULT;
    return clampUiScale(Number(raw));
  } catch {
    return UI_SCALE_DEFAULT;
  }
}

export function saveUiScale(scale: number): number {
  const next = clampUiScale(scale);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UI_SCALE_KEY, next.toFixed(2));
    } catch {
      // Ignore storage quota or restricted-mode errors
    }
  }
  return next;
}

export function subscribeUiScale(listener: ScaleListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Applies native WebView2 zoom via Tauri (`setZoom`) so typography, toolbars, and
 * lightweight-charts canvases scale together with crisp DPR and exact hit-test coordinates.
 */
export function applyUiScale(scale: number, source: 'boot' | 'user' = 'user'): number {
  const next = source === 'user' ? saveUiScale(scale) : clampUiScale(scale);
  if (isTauriRuntime()) {
    void import('@tauri-apps/api/webview')
      .then(({ getCurrentWebview }) => getCurrentWebview().setZoom(next))
      .catch(() => {});
  }
  for (const fn of listeners) fn(next, source);
  return next;
}
