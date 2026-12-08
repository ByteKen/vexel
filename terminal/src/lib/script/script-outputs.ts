import { asNum } from './script-ta';
import type {
  HlineStyleKind, PlotStyleKind, ScriptFillOutput, ScriptHlineOutput, ScriptInputDef,
  ScriptPlotOutput, ScriptRuntimeVal, ScriptShapeOutput, ShapeLocationKind,
  ShapeSizeKind, ShapeStyleKind,
} from './script.types';

export interface OutputCollector {
  title: string;
  shortTitle: string;
  overlay: boolean;
  isStrategy: boolean;
  signalCount: number;
  inputs: Map<string, ScriptInputDef>;
  plots: Map<string, ScriptPlotOutput>;
  hlines: Map<string, ScriptHlineOutput>;
  fills: Map<string, ScriptFillOutput>;
  shapes: Map<string, ScriptShapeOutput>;
  bgColors: Array<string | null>;
  barColors: Array<string | null>;
}

export function createOutputCollector(barCount: number): OutputCollector {
  return {
    title: 'Untitled Script',
    shortTitle: 'Script',
    overlay: false,
    isStrategy: false,
    signalCount: 0,
    inputs: new Map(),
    plots: new Map(),
    hlines: new Map(),
    fills: new Map(),
    shapes: new Map(),
    bgColors: new Array<string | null>(barCount).fill(null),
    barColors: new Array<string | null>(barCount).fill(null),
  };
}

export function isHandle(v: ScriptRuntimeVal | undefined): v is { __handle: string; handleKind: 'plot' | 'hline' } {
  return typeof v === 'object' && v !== null && '__handle' in v;
}

export function asStr(v: ScriptRuntimeVal | undefined): string | null {
  return typeof v === 'string' ? v : null;
}

export type ArgGetter = (idx: number, ...names: string[]) => ScriptRuntimeVal | undefined;

export function recordPlot(
  out: OutputCollector, id: string, barIdx: number, barTime: number, barCount: number, getArg: ArgGetter,
): ScriptRuntimeVal {
  const val = asNum(getArg(0, 'series'));
  const title = asStr(getArg(1, 'title')) ?? `Plot ${out.plots.size + 1}`;
  const rawCol = getArg(2, 'color');
  const col = rawCol === null ? null : (asStr(rawCol) ?? '#2962ff');
  const lw = Math.max(1, Math.min(4, Math.round(asNum(getArg(3, 'linewidth')) ?? 1)));
  const style = (asStr(getArg(4, 'style')) ?? 'line') as PlotStyleKind;
  const offset = Math.round(asNum(getArg(6, 'offset')) ?? 0);
  const rawDisp = getArg(10, 'display');
  const visible = rawDisp === undefined ? true : typeof rawDisp === 'number' ? (rawDisp & 1) !== 0 : rawDisp !== 'none';
  let plot = out.plots.get(id);
  if (!plot) {
    plot = { id, title, color: col ?? '#2962ff', linewidth: lw, style, offset, visible, points: new Array(barCount) };
    out.plots.set(id, plot);
  }
  plot.points[barIdx] = { time: barTime, value: rawCol === null ? null : val, color: col };
  return { __handle: id, handleKind: 'plot' };
}

export function recordHline(out: OutputCollector, id: string, getArg: ArgGetter): ScriptRuntimeVal {
  if (!out.hlines.has(id)) {
    const price = asNum(getArg(0, 'price')) ?? 0;
    const title = asStr(getArg(1, 'title')) ?? `Line ${price}`;
    const color = asStr(getArg(2, 'color')) ?? '#787b86';
    const linestyle = (asStr(getArg(3, 'linestyle')) ?? 'dashed') as HlineStyleKind;
    const linewidth = Math.max(1, Math.min(4, Math.round(asNum(getArg(4, 'linewidth')) ?? 1)));
    out.hlines.set(id, { id, price, title, color, linestyle, linewidth });
  }
  return { __handle: id, handleKind: 'hline' };
}

export function recordFill(
  out: OutputCollector, id: string, barIdx: number, barCount: number, getArg: ArgGetter,
): null {
  const a = getArg(0, 'plot1', 'hline1');
  const b = getArg(1, 'plot2', 'hline2');
  if (!isHandle(a) || !isHandle(b)) return null;
  const color = asStr(getArg(2, 'color'));
  const title = asStr(getArg(3, 'title')) ?? 'Fill';
  let fill = out.fills.get(id);
  if (!fill) {
    fill = { id, refA: a.__handle, refB: b.__handle, title, colors: new Array<string | null>(barCount).fill(null) };
    out.fills.set(id, fill);
  }
  const rawDisp = getArg(6, 'display');
  const hidden = typeof rawDisp === 'number' ? (rawDisp & 1) === 0 : rawDisp === 'none';
  fill.colors[barIdx] = hidden ? null : color;
  return null;
}

export function recordShape(
  out: OutputCollector, id: string, barIdx: number, barTime: number, isChar: boolean, getArg: ArgGetter,
): null {
  const condVal = getArg(0, 'series');
  const active = typeof condVal === 'boolean' ? condVal : typeof condVal === 'number' && Number.isFinite(condVal) && condVal !== 0;
  const title = asStr(getArg(1, 'title')) ?? 'Signal';
  const charGlyph = isChar ? (asStr(getArg(2, 'char')) ?? '★') : '';
  const style = (isChar ? 'circle' : (asStr(getArg(2, 'style')) ?? 'triangleup')) as ShapeStyleKind;
  const location = (asStr(getArg(3, 'location')) ?? 'abovebar') as ShapeLocationKind;
  const color = asStr(getArg(4, 'color')) ?? '#2962ff';
  const text = asStr(getArg(6, 'text')) ?? '';
  const textColor = asStr(getArg(7, 'textcolor')) ?? '#ffffff';
  const size = (asStr(getArg(9, 'size')) ?? 'small') as ShapeSizeKind;
  let shape = out.shapes.get(id);
  if (!shape) {
    shape = { id, title, style, location, size, text, charGlyph, points: [] };
    out.shapes.set(id, shape);
  }
  if (active) {
    shape.points.push({ barIndex: barIdx, time: barTime, value: typeof condVal === 'number' ? condVal : null, color, textColor });
  }
  return null;
}
