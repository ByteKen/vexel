import { asStr, isHandle } from './script-outputs';
import { asNum } from './script-ta';
import { ScriptFailure } from './script.types';
import type { ArgGetter, OutputCollector } from './script-outputs';
import type { HlineStyleKind, ScriptRuntimeVal, ShapeSizeKind, SrcLoc } from './script.types';

const MAX_OBJECTS = 500;
const MAX_ARRAY_LEN = 20_000;

export function isArrayVal(v: ScriptRuntimeVal | undefined): v is { readonly __array: ScriptRuntimeVal[] } {
  return typeof v === 'object' && v !== null && '__array' in v;
}

function resolveIndex(len: number, raw: number): number {
  const idx = Math.trunc(raw);
  return idx < 0 ? len + idx : idx;
}

function capMap<T>(map: Map<string, T>): void {
  if (map.size < MAX_OBJECTS) return;
  const oldest = map.keys().next().value;
  if (oldest !== undefined) map.delete(oldest);
}

const normExtend = (v: string | null): 'none' | 'left' | 'right' | 'both' => (v === 'left' || v === 'right' || v === 'both' ? v : 'none');
const normStyle = (v: string | null): HlineStyleKind => (v === 'dashed' || v === 'dotted' ? v : 'solid');
const normSize = (v: string | null): ShapeSizeKind => (v === 'tiny' || v === 'normal' || v === 'large' ? v : 'small');
const optColor = (raw: ScriptRuntimeVal | undefined, fallback: string): string | null => (raw === null ? null : (asStr(raw) ?? fallback));

export function dispatchArrayCall(
  fn: string,
  evaluated: readonly ScriptRuntimeVal[],
  getArg: ArgGetter,
  loc: SrcLoc,
): ScriptRuntimeVal {
  if (fn === 'new' || fn.startsWith('new_')) {
    const size = Math.max(0, Math.min(MAX_ARRAY_LEN, Math.trunc(asNum(getArg(0, 'size')) ?? 0)));
    const init = getArg(1, 'initial_value');
    const fallback: ScriptRuntimeVal = init !== undefined ? init : fn === 'new_bool' ? false : fn === 'new_string' ? '' : null;
    return { __array: new Array<ScriptRuntimeVal>(size).fill(fallback) };
  }
  if (fn === 'from') return { __array: [...evaluated] };

  const target = getArg(0, 'id');
  if (!isArrayVal(target)) return fn === 'size' ? 0 : null;
  const arr = target.__array;

  switch (fn) {
    case 'size': return arr.length;
    case 'get': {
      const i = resolveIndex(arr.length, asNum(getArg(1, 'index')) ?? -1);
      return i >= 0 && i < arr.length ? arr[i] : null;
    }
    case 'set': {
      const i = resolveIndex(arr.length, asNum(getArg(1, 'index')) ?? -1);
      if (i >= 0 && i < arr.length) arr[i] = getArg(2, 'value') ?? null;
      return null;
    }
    case 'push': {
      if (arr.length >= MAX_ARRAY_LEN) throw new ScriptFailure(`Array exceeded max length (${MAX_ARRAY_LEN})`, loc.line, loc.col);
      arr.push(getArg(1, 'value') ?? null);
      return null;
    }
    case 'pop': return arr.length > 0 ? (arr.pop() ?? null) : null;
    case 'shift': return arr.length > 0 ? (arr.shift() ?? null) : null;
    case 'unshift': {
      if (arr.length >= MAX_ARRAY_LEN) throw new ScriptFailure(`Array exceeded max length (${MAX_ARRAY_LEN})`, loc.line, loc.col);
      arr.unshift(getArg(1, 'value') ?? null);
      return null;
    }
    case 'remove': {
      const i = resolveIndex(arr.length, asNum(getArg(1, 'index')) ?? -1);
      return i >= 0 && i < arr.length ? (arr.splice(i, 1)[0] ?? null) : null;
    }
    case 'insert': {
      const i = Math.max(0, Math.min(arr.length, Math.trunc(asNum(getArg(1, 'index')) ?? 0)));
      if (arr.length < MAX_ARRAY_LEN) arr.splice(i, 0, getArg(2, 'value') ?? null);
      return null;
    }
    case 'clear': arr.length = 0; return null;
    case 'copy': return { __array: [...arr] };
    case 'first': return arr.length > 0 ? arr[0] : null;
    case 'last': return arr.length > 0 ? arr[arr.length - 1] : null;
    case 'includes': return arr.includes(getArg(1, 'value') ?? null);
    case 'indexof': return arr.indexOf(getArg(1, 'value') ?? null);
    case 'sum': { let s = 0; for (const v of arr) { const n = asNum(v); if (n !== null) s += n; } return s; }
    case 'avg': { let s = 0, c = 0; for (const v of arr) { const n = asNum(v); if (n !== null) { s += n; c += 1; } } return c > 0 ? s / c : null; }
    case 'min': { let b: number | null = null; for (const v of arr) { const n = asNum(v); if (n !== null && (b === null || n < b)) b = n; } return b; }
    case 'max': { let b: number | null = null; for (const v of arr) { const n = asNum(v); if (n !== null && (b === null || n > b)) b = n; } return b; }
    default: throw new ScriptFailure(`Unsupported array.${fn}()`, loc.line, loc.col);
  }
}

export function dispatchBoxCall(out: OutputCollector, fn: string, getArg: ArgGetter, loc: SrcLoc): ScriptRuntimeVal {
  if (fn === 'new') {
    const left = asNum(getArg(0, 'left')), top = asNum(getArg(1, 'top'));
    const right = asNum(getArg(2, 'right')), bottom = asNum(getArg(3, 'bottom'));
    if (left === null || top === null || right === null || bottom === null) return null;
    capMap(out.boxes);
    const id = `bx_${out.nextObjId++}`;
    out.boxes.set(id, {
      id, left, top, right, bottom,
      borderColor: optColor(getArg(4, 'border_color'), '#2962ff'),
      borderWidth: Math.max(0, Math.min(4, Math.round(asNum(getArg(5, 'border_width')) ?? 1))),
      borderStyle: normStyle(asStr(getArg(6, 'border_style'))),
      extend: normExtend(asStr(getArg(7, 'extend'))),
      xloc: asStr(getArg(8, 'xloc')) === 'bar_time' ? 'bar_time' : 'bar_index',
      bgcolor: optColor(getArg(9, 'bgcolor'), 'rgba(41, 98, 255, 0.2)'),
      text: asStr(getArg(10, 'text')) ?? '',
      textSize: normSize(asStr(getArg(11, 'text_size'))),
      textColor: asStr(getArg(12, 'text_color')) ?? '#d4d6de',
    });
    return { __handle: id, handleKind: 'box' };
  }
  const h = getArg(0, 'id');
  const bx = isHandle(h) && h.handleKind === 'box' ? out.boxes.get(h.__handle) : undefined;
  if (!bx || !isHandle(h)) return null;
  switch (fn) {
    case 'get_left': return bx.left;
    case 'get_right': return bx.right;
    case 'get_top': return bx.top;
    case 'get_bottom': return bx.bottom;
    case 'set_left': { const v = asNum(getArg(1, 'left')); if (v !== null) bx.left = v; return null; }
    case 'set_right': { const v = asNum(getArg(1, 'right')); if (v !== null) bx.right = v; return null; }
    case 'set_top': { const v = asNum(getArg(1, 'top')); if (v !== null) bx.top = v; return null; }
    case 'set_bottom': { const v = asNum(getArg(1, 'bottom')); if (v !== null) bx.bottom = v; return null; }
    case 'set_lefttop': { const l = asNum(getArg(1, 'left')), t = asNum(getArg(2, 'top')); if (l !== null) bx.left = l; if (t !== null) bx.top = t; return null; }
    case 'set_rightbottom': { const r = asNum(getArg(1, 'right')), b = asNum(getArg(2, 'bottom')); if (r !== null) bx.right = r; if (b !== null) bx.bottom = b; return null; }
    case 'set_bgcolor': bx.bgcolor = asStr(getArg(1, 'color')); return null;
    case 'set_border_color': bx.borderColor = asStr(getArg(1, 'color')); return null;
    case 'set_border_width': { const v = asNum(getArg(1, 'width')); if (v !== null) bx.borderWidth = Math.max(0, Math.min(4, Math.round(v))); return null; }
    case 'set_border_style': bx.borderStyle = normStyle(asStr(getArg(1, 'style'))); return null;
    case 'set_extend': bx.extend = normExtend(asStr(getArg(1, 'extend'))); return null;
    case 'set_text': bx.text = asStr(getArg(1, 'text')) ?? ''; return null;
    case 'set_text_color': { const c = asStr(getArg(1, 'color')); if (c) bx.textColor = c; return null; }
    case 'set_text_size': bx.textSize = normSize(asStr(getArg(1, 'size'))); return null;
    case 'delete': bx.deleted = true; out.boxes.delete(h.__handle); return null;
    default: throw new ScriptFailure(`Unsupported box.${fn}()`, loc.line, loc.col);
  }
}

export function dispatchLabelCall(out: OutputCollector, fn: string, getArg: ArgGetter, loc: SrcLoc): ScriptRuntimeVal {
  if (fn === 'new') {
    const x = asNum(getArg(0, 'x')), y = asNum(getArg(1, 'y'));
    if (x === null) return null;
    capMap(out.labels);
    const id = `lb_${out.nextObjId++}`;
    const ylocRaw = asStr(getArg(4, 'yloc'));
    out.labels.set(id, {
      id, x, y: y ?? 0,
      text: asStr(getArg(2, 'text')) ?? '',
      xloc: asStr(getArg(3, 'xloc')) === 'bar_time' ? 'bar_time' : 'bar_index',
      yloc: ylocRaw === 'abovebar' || ylocRaw === 'belowbar' ? ylocRaw : 'price',
      color: optColor(getArg(5, 'color'), '#2962ff'),
      style: asStr(getArg(6, 'style')) ?? 'label_down',
      textColor: asStr(getArg(7, 'textcolor')) ?? '#ffffff',
      size: normSize(asStr(getArg(8, 'size'))),
    });
    return { __handle: id, handleKind: 'label' };
  }
  const h = getArg(0, 'id');
  const lb = isHandle(h) && h.handleKind === 'label' ? out.labels.get(h.__handle) : undefined;
  if (!lb || !isHandle(h)) return null;
  switch (fn) {
    case 'get_x': return lb.x;
    case 'get_y': return lb.y;
    case 'get_text': return lb.text;
    case 'set_x': { const v = asNum(getArg(1, 'x')); if (v !== null) lb.x = v; return null; }
    case 'set_y': { const v = asNum(getArg(1, 'y')); if (v !== null) lb.y = v; return null; }
    case 'set_xy': { const x = asNum(getArg(1, 'x')), y = asNum(getArg(2, 'y')); if (x !== null) lb.x = x; if (y !== null) lb.y = y; return null; }
    case 'set_text': lb.text = asStr(getArg(1, 'text')) ?? ''; return null;
    case 'set_color': lb.color = asStr(getArg(1, 'color')); return null;
    case 'set_textcolor': { const c = asStr(getArg(1, 'textcolor')); if (c) lb.textColor = c; return null; }
    case 'set_style': { const s = asStr(getArg(1, 'style')); if (s) lb.style = s; return null; }
    case 'set_size': lb.size = normSize(asStr(getArg(1, 'size'))); return null;
    case 'delete': lb.deleted = true; out.labels.delete(h.__handle); return null;
    default: throw new ScriptFailure(`Unsupported label.${fn}()`, loc.line, loc.col);
  }
}

export function dispatchLineCall(out: OutputCollector, fn: string, getArg: ArgGetter, loc: SrcLoc): ScriptRuntimeVal {
  if (fn === 'new') {
    const x1 = asNum(getArg(0, 'x1')), y1 = asNum(getArg(1, 'y1'));
    const x2 = asNum(getArg(2, 'x2')), y2 = asNum(getArg(3, 'y2'));
    if (x1 === null || y1 === null || x2 === null || y2 === null) return null;
    capMap(out.lines);
    const id = `ln_${out.nextObjId++}`;
    out.lines.set(id, {
      id, x1, y1, x2, y2,
      xloc: asStr(getArg(4, 'xloc')) === 'bar_time' ? 'bar_time' : 'bar_index',
      extend: normExtend(asStr(getArg(5, 'extend'))),
      color: asStr(getArg(6, 'color')) ?? '#2962ff',
      style: normStyle(asStr(getArg(7, 'style'))),
      width: Math.max(1, Math.min(4, Math.round(asNum(getArg(8, 'width')) ?? 1))),
    });
    return { __handle: id, handleKind: 'line' };
  }
  const h = getArg(0, 'id');
  const ln = isHandle(h) && h.handleKind === 'line' ? out.lines.get(h.__handle) : undefined;
  if (!ln || !isHandle(h)) return null;
  switch (fn) {
    case 'get_x1': return ln.x1;
    case 'get_y1': return ln.y1;
    case 'get_x2': return ln.x2;
    case 'get_y2': return ln.y2;
    case 'get_price': { const bx = asNum(getArg(1, 'x')); if (bx === null) return null; const dx = ln.x2 - ln.x1; return dx === 0 ? ln.y2 : ln.y1 + ((bx - ln.x1) / dx) * (ln.y2 - ln.y1); }
    case 'set_x1': { const v = asNum(getArg(1, 'x')); if (v !== null) ln.x1 = v; return null; }
    case 'set_y1': { const v = asNum(getArg(1, 'y')); if (v !== null) ln.y1 = v; return null; }
    case 'set_x2': { const v = asNum(getArg(1, 'x')); if (v !== null) ln.x2 = v; return null; }
    case 'set_y2': { const v = asNum(getArg(1, 'y')); if (v !== null) ln.y2 = v; return null; }
    case 'set_xy1': { const x = asNum(getArg(1, 'x')), y = asNum(getArg(2, 'y')); if (x !== null) ln.x1 = x; if (y !== null) ln.y1 = y; return null; }
    case 'set_xy2': { const x = asNum(getArg(1, 'x')), y = asNum(getArg(2, 'y')); if (x !== null) ln.x2 = x; if (y !== null) ln.y2 = y; return null; }
    case 'set_color': { const c = asStr(getArg(1, 'color')); if (c) ln.color = c; return null; }
    case 'set_width': { const v = asNum(getArg(1, 'width')); if (v !== null) ln.width = Math.max(1, Math.min(4, Math.round(v))); return null; }
    case 'set_style': ln.style = normStyle(asStr(getArg(1, 'style'))); return null;
    case 'set_extend': ln.extend = normExtend(asStr(getArg(1, 'extend'))); return null;
    case 'delete': ln.deleted = true; out.lines.delete(h.__handle); return null;
    default: throw new ScriptFailure(`Unsupported line.${fn}()`, loc.line, loc.col);
  }
}
