export interface NumberDraftOptions {
  min?: number;
  max?: number;
  integer?: boolean;
}

/** Checks whether an in-progress numeric text draft is syntactically allowed while typing. */
export function isAllowedNumericDraft(
  raw: string,
  opts: { allowNegative: boolean; integer: boolean },
): boolean {
  if (raw === '') return true;
  if (opts.integer) {
    return opts.allowNegative ? /^-?\d*$/.test(raw) : /^\d*$/.test(raw);
  }
  return opts.allowNegative ? /^-?\d*\.?\d*$/.test(raw) : /^\d*\.?\d*$/.test(raw);
}

/**
 * Parses a live typing draft if it currently represents a complete finite number within [min, max].
 * Returns null for empty/partial drafts (`""`, `"-"`, `"."`) or out-of-range intermediate digits
 * so the user can freely clear and type new numbers without premature snapping.
 */
export function parseLiveNumberDraft(raw: string, opts: NumberDraftOptions = {}): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '.' || trimmed === '-.') return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  const val = opts.integer ? Math.round(parsed) : parsed;
  if (opts.min !== undefined && val < opts.min) return null;
  if (opts.max !== undefined && val > opts.max) return null;
  return val;
}

/** Commits a draft on blur/Enter, clamping finite values into [min, max] or restoring `fallback`. */
export function commitNumberDraft(
  raw: string,
  fallback: number,
  opts: NumberDraftOptions = {},
): number {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '.' || trimmed === '-.') return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  let next = opts.integer ? Math.round(parsed) : parsed;
  if (opts.min !== undefined && next < opts.min) next = opts.min;
  if (opts.max !== undefined && next > opts.max) next = opts.max;
  return next;
}

function stepPrecision(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 0;
  const s = step.toString().toLowerCase();
  if (s.includes('e-')) return Math.min(8, Number(s.split('e-')[1]) || 0);
  const dot = s.indexOf('.');
  return dot >= 0 ? Math.min(8, s.length - dot - 1) : 0;
}

/** Steps a numeric value by `step` without floating-point artifacts, respecting [min, max]. */
export function stepNumberValue(
  current: number,
  dir: 1 | -1,
  opts: NumberDraftOptions & { step?: number } = {},
): number {
  const step = opts.step && opts.step > 0 ? opts.step : 1;
  const prec = opts.integer ? 0 : Math.max(stepPrecision(step), stepPrecision(current));
  const raw = current + dir * step;
  let next = prec > 0 ? Number(raw.toFixed(prec)) : Math.round(raw);
  if (opts.min !== undefined && next < opts.min) next = opts.min;
  if (opts.max !== undefined && next > opts.max) next = opts.max;
  return next;
}
