/** Pure color parsing & color.* utility functions for the local Script engine. */

export const NAMED_COLORS: Record<string, string> = {
  aqua: '#00bcd4',
  black: '#000000',
  blue: '#2962ff',
  fuchsia: '#e040fb',
  gray: '#787b86',
  grey: '#787b86',
  green: '#4caf50',
  lime: '#00e676',
  maroon: '#880e4f',
  navy: '#311b92',
  olive: '#808000',
  orange: '#ff9800',
  purple: '#9c27b0',
  red: '#f23645',
  silver: '#b2b5be',
  teal: '#089981',
  white: '#ffffff',
  yellow: '#ffeb3b',
};

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  /** Alpha in [0, 1]. */
  a: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)));
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(n) ? n : 1));
}

export function parseCssColor(raw: string | null | undefined): RgbaColor | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (NAMED_COLORS[s]) return parseCssColor(NAMED_COLORS[s]);

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
    if (hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: parseInt(hex.slice(6, 8), 16) / 255,
      };
    }
    return null;
  }

  const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (m) {
    return {
      r: clampByte(Number(m[1])),
      g: clampByte(Number(m[2])),
      b: clampByte(Number(m[3])),
      a: m[4] !== undefined ? clamp01(Number(m[4])) : 1,
    };
  }
  return null;
}

export function formatCssColor(c: RgbaColor): string {
  const a = clamp01(c.a);
  if (a >= 0.999) {
    const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
    return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
  }
  return `rgba(${clampByte(c.r)}, ${clampByte(c.g)}, ${clampByte(c.b)}, ${Number(a.toFixed(3))})`;
}

/** Pine convention: transp 0 = opaque, 100 = fully transparent. */
export function colorNew(base: string | null, transp: number): string | null {
  const parsed = parseCssColor(base);
  if (!parsed) return null;
  const t = Math.max(0, Math.min(100, Number.isFinite(transp) ? transp : 0));
  return formatCssColor({ ...parsed, a: 1 - t / 100 });
}

export function colorRgb(r: number, g: number, b: number, transp = 0): string {
  const t = Math.max(0, Math.min(100, Number.isFinite(transp) ? transp : 0));
  return formatCssColor({ r: clampByte(r), g: clampByte(g), b: clampByte(b), a: 1 - t / 100 });
}

export function colorFromGradient(
  value: number | null,
  bottomVal: number,
  topVal: number,
  bottomColor: string | null,
  topColor: string | null,
): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  const c1 = parseCssColor(bottomColor);
  const c2 = parseCssColor(topColor);
  if (!c1 || !c2) return bottomColor ?? topColor ?? null;
  const span = topVal - bottomVal;
  const t = span === 0 ? 0.5 : clamp01((value - bottomVal) / span);
  return formatCssColor({
    r: c1.r + (c2.r - c1.r) * t,
    g: c1.g + (c2.g - c1.g) * t,
    b: c1.b + (c2.b - c1.b) * t,
    a: c1.a + (c2.a - c1.a) * t,
  });
}

export function normalizeHexInput(raw: string): string {
  const p = parseCssColor(raw);
  if (!p) return '#2962ff';
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${toHex(p.r)}${toHex(p.g)}${toHex(p.b)}`;
}
