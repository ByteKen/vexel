import { colorFromGradient, colorNew, colorRgb, NAMED_COLORS } from './script-colors';
import { asStr } from './script-outputs';
import { asNum } from './script-ta';
import type { Bar } from '@/lib/market/market.types';
import type { ArgGetter, OutputCollector } from './script-outputs';
import type { ScriptInputKind, ScriptInputValue, ScriptRuntimeVal } from './script.types';

export const NAMESPACE_CONSTANTS: Record<string, Record<string, ScriptRuntimeVal>> = {
  color: NAMED_COLORS,
  math: { pi: Math.PI, e: Math.E, phi: (1 + Math.sqrt(5)) / 2, rphi: (Math.sqrt(5) - 1) / 2 },
  plot: {
    style_line: 'line', style_linebr: 'linebr', style_stepline: 'stepline',
    style_histogram: 'histogram', style_columns: 'columns', style_area: 'area', style_areabr: 'area',
    style_circles: 'circles', style_cross: 'cross',
  },
  hline: { style_solid: 'solid', style_dashed: 'dashed', style_dotted: 'dotted' },
  display: { none: 0, pane: 1, data_window: 2, price_scale: 4, status_line: 8, all: 15 },
  shape: {
    triangleup: 'triangleup', triangledown: 'triangledown', circle: 'circle',
    cross: 'cross', xcross: 'xcross', square: 'square', diamond: 'diamond',
    labelup: 'labelup', labeldown: 'labeldown', flag: 'flag', arrowup: 'arrowup', arrowdown: 'arrowdown',
  },
  location: { abovebar: 'abovebar', belowbar: 'belowbar', top: 'top', bottom: 'bottom', absolute: 'absolute' },
  size: { auto: 'small', tiny: 'tiny', small: 'small', normal: 'normal', large: 'large', huge: 'large' },
  extend: { none: 'none', left: 'left', right: 'right', both: 'both' },
  format: { inherit: 'inherit', price: 'price', volume: 'volume', percent: 'percent' },
  xloc: { bar_index: 'bar_index', bar_time: 'bar_time' },
  yloc: { price: 'price', abovebar: 'abovebar', belowbar: 'belowbar' },
  barmerge: { lookahead_off: 'lookahead_off', lookahead_on: 'lookahead_on', gaps_off: 'gaps_off', gaps_on: 'gaps_on' },
  alert: { freq_once_per_bar: 'once_per_bar', freq_once_per_bar_close: 'once_per_bar_close', freq_all: 'all' },
  line: {
    style_solid: 'solid', style_dashed: 'dashed', style_dotted: 'dotted',
    style_arrow_left: 'solid', style_arrow_right: 'solid', style_arrow_both: 'solid',
  },
  label: {
    style_none: 'none', style_label_up: 'label_up', style_label_down: 'label_down',
    style_label_left: 'label_left', style_label_right: 'label_right', style_label_center: 'label_center',
    style_label_upper_left: 'label_left', style_label_upper_right: 'label_right',
    style_label_lower_left: 'label_left', style_label_lower_right: 'label_right',
    style_circle: 'circle', style_diamond: 'diamond', style_triangleup: 'triangleup',
    style_triangledown: 'triangledown', style_xcross: 'xcross', style_cross: 'cross',
    style_square: 'square', style_flag: 'flag',
  },
  text: { align_left: 'left', align_center: 'center', align_right: 'right' },
  dayofweek: { sunday: 1, monday: 2, tuesday: 3, wednesday: 4, thursday: 5, friday: 6, saturday: 7 },
};

export const SOURCE_NAMES = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'volume'] as const;
const TIME_PART_NAMES = new Set(['hour', 'minute', 'second', 'dayofweek', 'dayofmonth', 'month', 'year']);

/** Evaluates Pine v5 UTC calendar/session built-ins (`hour`, `minute`, `dayofweek`, `dayofmonth`, `month`, `year`). */
export function readTimePartMs(unixMs: number, name: string): number | undefined {
  if (!TIME_PART_NAMES.has(name) || !Number.isFinite(unixMs)) return undefined;
  const d = new Date(unixMs);
  switch (name) {
    case 'hour': return d.getUTCHours();
    case 'minute': return d.getUTCMinutes();
    case 'second': return d.getUTCSeconds();
    case 'dayofweek': return d.getUTCDay() + 1;
    case 'dayofmonth': return d.getUTCDate();
    case 'month': return d.getUTCMonth() + 1;
    case 'year': return d.getUTCFullYear();
    default: return undefined;
  }
}

export function isTimePartFn(name: string): boolean {
  return TIME_PART_NAMES.has(name);
}

export function readBarSource(bar: Bar, name: string): number {
  switch (name) {
    case 'open': return bar.open;
    case 'high': return bar.high;
    case 'low': return bar.low;
    case 'volume': return bar.volume;
    case 'hl2': return (bar.high + bar.low) / 2;
    case 'hlc3': return (bar.high + bar.low + bar.close) / 3;
    case 'ohlc4': return (bar.open + bar.high + bar.low + bar.close) / 4;
    case 'hlcc4': return (bar.high + bar.low + bar.close * 2) / 4;
    default: return bar.close;
  }
}

export function evalMathCall(fn: string, vals: readonly ScriptRuntimeVal[], mintick: number): ScriptRuntimeVal | undefined {
  const nums = vals.map(asNum);
  const a = nums[0] ?? null;
  const b = nums[1] ?? null;
  switch (fn) {
    case 'abs': return a !== null ? Math.abs(a) : null;
    case 'sqrt': return a !== null && a >= 0 ? Math.sqrt(a) : null;
    case 'log': return a !== null && a > 0 ? Math.log(a) : null;
    case 'log10': return a !== null && a > 0 ? Math.log10(a) : null;
    case 'exp': return a !== null ? Math.exp(a) : null;
    case 'floor': return a !== null ? Math.floor(a) : null;
    case 'ceil': return a !== null ? Math.ceil(a) : null;
    case 'sign': return a !== null ? Math.sign(a) : null;
    case 'sin': return a !== null ? Math.sin(a) : null;
    case 'cos': return a !== null ? Math.cos(a) : null;
    case 'tan': return a !== null ? Math.tan(a) : null;
    case 'todegrees': return a !== null ? (a * 180) / Math.PI : null;
    case 'toradians': return a !== null ? (a * Math.PI) / 180 : null;
    case 'pow': return a !== null && b !== null ? Math.pow(a, b) : null;
    case 'round': {
      if (a === null) return null;
      const prec = b !== null ? Math.max(0, Math.min(10, Math.floor(b))) : 0;
      const f = Math.pow(10, prec);
      return Math.round(a * f) / f;
    }
    case 'round_to_mintick': return a !== null && mintick > 0 ? Math.round(a / mintick) * mintick : a;
    case 'max': return nums.some((x) => x === null) ? null : Math.max(...(nums as number[]));
    case 'min': return nums.some((x) => x === null) ? null : Math.min(...(nums as number[]));
    case 'avg': {
      if (nums.length === 0 || nums.some((x) => x === null)) return null;
      return (nums as number[]).reduce((s, x) => s + x, 0) / nums.length;
    }
    default: return undefined;
  }
}

export function evalColorCall(fn: string, getArg: ArgGetter): ScriptRuntimeVal | undefined {
  if (fn === 'new') return colorNew(asStr(getArg(0, 'color')), asNum(getArg(1, 'transp')) ?? 0);
  if (fn === 'rgb') return colorRgb(asNum(getArg(0, 'red')) ?? 0, asNum(getArg(1, 'green')) ?? 0, asNum(getArg(2, 'blue')) ?? 0, asNum(getArg(3, 'transp')) ?? 0);
  if (fn === 'from_gradient') {
    return colorFromGradient(
      asNum(getArg(0, 'value')), asNum(getArg(1, 'bottom_value')) ?? 0, asNum(getArg(2, 'top_value')) ?? 100,
      asStr(getArg(3, 'bottom_color')), asStr(getArg(4, 'top_color')),
    );
  }
  return undefined;
}

export function evalStrCall(fn: string, vals: readonly ScriptRuntimeVal[]): ScriptRuntimeVal | undefined {
  if (fn === 'tostring') return vals[0] === null || vals[0] === undefined ? 'NaN' : String(vals[0]);
  if (fn === 'length') return typeof vals[0] === 'string' ? vals[0].length : 0;
  if (fn === 'upper') return typeof vals[0] === 'string' ? vals[0].toUpperCase() : '';
  if (fn === 'lower') return typeof vals[0] === 'string' ? vals[0].toLowerCase() : '';
  if (fn === 'contains') return typeof vals[0] === 'string' && typeof vals[1] === 'string' ? vals[0].includes(vals[1]) : false;
  if (fn === 'format' && typeof vals[0] === 'string') {
    return vals[0].replace(/\{(\d+)(?:,[^}]*)?\}/g, (_, idx) => String(vals[Number(idx) + 1] ?? ''));
  }
  return undefined;
}

export function registerInput(
  out: OutputCollector,
  overrides: Record<string, ScriptInputValue>,
  key: string,
  kind: ScriptInputKind,
  defVal: ScriptInputValue,
  title: string,
  meta: { min?: number; max?: number; step?: number; options?: string[] },
  bar: Bar,
): ScriptRuntimeVal {
  let def = out.inputs.get(key);
  if (!def) {
    const rawOv = overrides[key] ?? overrides[title];
    let val: ScriptInputValue = defVal;
    if (kind === 'int' && typeof rawOv === 'number') val = Math.round(rawOv);
    else if (kind === 'float' && typeof rawOv === 'number') val = rawOv;
    else if (kind === 'bool' && typeof rawOv === 'boolean') val = rawOv;
    else if ((kind === 'string' || kind === 'color' || kind === 'source') && typeof rawOv === 'string') val = rawOv;
    def = { id: key, title, kind, defaultValue: defVal, value: val, ...meta };
    out.inputs.set(key, def);
  }
  if (kind === 'source') return readBarSource(bar, String(def.value));
  return def.value;
}
