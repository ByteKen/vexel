import type { DrawingToolId, SymbolCode, SymbolSpec, Timeframe } from '@/lib/market/market.types';

const FX_MAJOR_NAMES: Record<string, string> = {
  EUR: 'Euro', USD: 'US Dollar', GBP: 'Pound', JPY: 'Yen',
  CHF: 'Swiss Franc', AUD: 'Aussie', CAD: 'Loonie', NZD: 'Kiwi',
  SGD: 'Singapore Dollar', HKD: 'HK Dollar', CNH: 'Offshore Yuan',
  SEK: 'Swedish Krona', NOK: 'Norwegian Krone', MXN: 'Mexican Peso',
  ZAR: 'South African Rand', TRY: 'Turkish Lira', PLN: 'Polish Zloty',
};

const CATALOG: readonly SymbolSpec[] = [
  // Metals & Energy
  { code: 'XAUUSD', name: 'Gold Spot', category: 'METALS', precision: 2, pipSize: 0.1, pipValuePerLot: 10, marginPerLot: 1868 },
  { code: 'XAGUSD', name: 'Silver Spot', category: 'METALS', precision: 3, pipSize: 0.01, pipValuePerLot: 50, marginPerLot: 920 },
  { code: 'USOIL', name: 'WTI Crude Oil', category: 'ENERGY', precision: 2, pipSize: 0.01, pipValuePerLot: 10, marginPerLot: 720 },
  { code: 'UKOIL', name: 'Brent Crude Oil', category: 'ENERGY', precision: 2, pipSize: 0.01, pipValuePerLot: 10, marginPerLot: 750 },
  // FX Majors
  { code: 'EURUSD', name: 'Euro / US Dollar', category: 'FX MAJOR', precision: 5, pipSize: 0.0001, pipValuePerLot: 10, marginPerLot: 352 },
  { code: 'GBPUSD', name: 'Pound / US Dollar', category: 'FX MAJOR', precision: 5, pipSize: 0.0001, pipValuePerLot: 10, marginPerLot: 420 },
  { code: 'USDJPY', name: 'US Dollar / Yen', category: 'FX MAJOR', precision: 3, pipSize: 0.01, pipValuePerLot: 6.65, marginPerLot: 333 },
  { code: 'USDCHF', name: 'US Dollar / Franc', category: 'FX MAJOR', precision: 5, pipSize: 0.0001, pipValuePerLot: 11.2, marginPerLot: 333 },
  { code: 'AUDUSD', name: 'Aussie / US Dollar', category: 'FX MAJOR', precision: 5, pipSize: 0.0001, pipValuePerLot: 10, marginPerLot: 220 },
  { code: 'USDCAD', name: 'US Dollar / Loonie', category: 'FX MAJOR', precision: 5, pipSize: 0.0001, pipValuePerLot: 7.3, marginPerLot: 333 },
  { code: 'NZDUSD', name: 'Kiwi / US Dollar', category: 'FX MAJOR', precision: 5, pipSize: 0.0001, pipValuePerLot: 10, marginPerLot: 200 },
  // FX Crosses
  { code: 'GBPJPY', name: 'Pound / Yen', category: 'FX CROSS', precision: 3, pipSize: 0.01, pipValuePerLot: 6.65, marginPerLot: 418 },
  { code: 'EURJPY', name: 'Euro / Yen', category: 'FX CROSS', precision: 3, pipSize: 0.01, pipValuePerLot: 6.65, marginPerLot: 352 },
  { code: 'EURGBP', name: 'Euro / Pound', category: 'FX CROSS', precision: 5, pipSize: 0.0001, pipValuePerLot: 12.6, marginPerLot: 352 },
  { code: 'AUDJPY', name: 'Aussie / Yen', category: 'FX CROSS', precision: 3, pipSize: 0.01, pipValuePerLot: 6.65, marginPerLot: 220 },
  { code: 'CADJPY', name: 'Loonie / Yen', category: 'FX CROSS', precision: 3, pipSize: 0.01, pipValuePerLot: 6.65, marginPerLot: 245 },
  { code: 'EURAUD', name: 'Euro / Aussie', category: 'FX CROSS', precision: 5, pipSize: 0.0001, pipValuePerLot: 6.5, marginPerLot: 352 },
  { code: 'GBPAUD', name: 'Pound / Aussie', category: 'FX CROSS', precision: 5, pipSize: 0.0001, pipValuePerLot: 6.5, marginPerLot: 420 },
  // Indices
  { code: 'NAS100', name: 'US Tech 100', category: 'INDEX', precision: 1, pipSize: 1, pipValuePerLot: 1, marginPerLot: 1070 },
  { code: 'US30', name: 'Dow Jones 30', category: 'INDEX', precision: 1, pipSize: 1, pipValuePerLot: 1, marginPerLot: 1120 },
  { code: 'US500', name: 'S&P 500', category: 'INDEX', precision: 1, pipSize: 1, pipValuePerLot: 1, marginPerLot: 610 },
  { code: 'GER40', name: 'DAX 40', category: 'INDEX', precision: 1, pipSize: 1, pipValuePerLot: 1.08, marginPerLot: 1050 },
  { code: 'UK100', name: 'FTSE 100', category: 'INDEX', precision: 1, pipSize: 1, pipValuePerLot: 1.26, marginPerLot: 520 },
  { code: 'JP225', name: 'Nikkei 225', category: 'INDEX', precision: 0, pipSize: 1, pipValuePerLot: 0.66, marginPerLot: 540 },
  // Crypto
  { code: 'BTCUSD', name: 'Bitcoin', category: 'CRYPTO', precision: 2, pipSize: 1, pipValuePerLot: 1, marginPerLot: 1500 },
  { code: 'ETHUSD', name: 'Ethereum', category: 'CRYPTO', precision: 2, pipSize: 1, pipValuePerLot: 1, marginPerLot: 320 },
  { code: 'SOLUSD', name: 'Solana', category: 'CRYPTO', precision: 2, pipSize: 0.1, pipValuePerLot: 1, marginPerLot: 120 },
  { code: 'XRPUSD', name: 'Ripple', category: 'CRYPTO', precision: 4, pipSize: 0.001, pipValuePerLot: 1, marginPerLot: 80 },
];

export const DEFAULT_WATCHLIST: readonly SymbolCode[] = [
  'XAUUSD',
  'XAGUSD',
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'GBPJPY',
  'AUDUSD',
  'USDCAD',
  'NAS100',
  'US30',
  'US500',
  'USOIL',
  'BTCUSD',
  'ETHUSD',
];

export const SYMBOLS: Record<string, SymbolSpec> = Object.fromEntries(
  CATALOG.map((spec) => [spec.code, spec]),
);

export const SYMBOL_LIST: SymbolSpec[] = [...CATALOG];

export function stripBrokerSuffix(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/(\.RAW|\.PRO|\.CASH|\.ECN|\.R|_I|MICRO|CASH|[#.]+)$/i, '')
    .replace(/^([A-Z]{6})[MC]$/, '$1');
}

export function normalizeSymbolCode(raw: string): string {
  const compact = raw.trim().replace(/\s+/g, '');
  // Auto-uppercase casual lowercase typing ("btcusd" -> "BTCUSD"), but preserve explicit
  // mixed-case MT5 broker suffixes ("EURUSDm", "GOLDmicro", "US100Cash").
  const hasUpper = /[A-Z]/.test(compact);
  const hasLower = /[a-z]/.test(compact);
  return hasUpper && hasLower ? compact : compact.toUpperCase();
}

const dynamicSpecCache = new Map<string, SymbolSpec>();
const liveBrokerSpecs = new Map<string, SymbolSpec>();
const liveBrokerSpecsUpper = new Map<string, SymbolSpec>();

/** Registers exact live symbol specifications reported by the connected MT5 broker. */
export function registerLiveBrokerSpecs(specs: ReadonlyArray<SymbolSpec>): void {
  for (const spec of specs) {
    if (!spec.code) continue;
    liveBrokerSpecs.set(spec.code, spec);
    liveBrokerSpecsUpper.set(spec.code.toUpperCase(), spec);
  }
}

/** Clears cached live MT5 symbol specifications (used on broker switch or tests). */
export function clearLiveBrokerSpecs(): void {
  liveBrokerSpecs.clear();
  liveBrokerSpecsUpper.clear();
}

/** Returns exact live MT5 spec when connected, or falls back to inferred catalog metadata. */
export function getSymbolSpec(code: string): SymbolSpec {
  const raw = code.trim();
  if (raw) {
    const exactLive = liveBrokerSpecs.get(raw) ?? liveBrokerSpecsUpper.get(raw.toUpperCase());
    if (exactLive) return exactLive;
  }
  const norm = normalizeSymbolCode(code);
  if (!norm) return CATALOG[0];
  const direct = SYMBOLS[norm.toUpperCase()];
  if (direct) return direct;

  const cached = dynamicSpecCache.get(norm);
  if (cached) return cached;

  const base = stripBrokerSuffix(norm);
  const alias = SYMBOLS[base];
  let spec: SymbolSpec;
  if (alias) {
    spec = { ...alias, code: norm };
  } else if (base.startsWith('GOLD') || base.startsWith('XAU')) {
    spec = { code: norm, name: 'Gold Spot', category: 'METALS', precision: 2, pipSize: 0.1, pipValuePerLot: 10, marginPerLot: 1868 };
  } else if (base.startsWith('SILVER') || base.startsWith('XAG')) {
    spec = { code: norm, name: 'Silver Spot', category: 'METALS', precision: 3, pipSize: 0.01, pipValuePerLot: 50, marginPerLot: 920 };
  } else if (/^(BTC|ETH|SOL|BNB|LTC)/.test(base)) {
    spec = { code: norm, name: `${base.slice(0, 3)} / USD`, category: 'CRYPTO', precision: 2, pipSize: 1, pipValuePerLot: 1, marginPerLot: 500 };
  } else if (/^[A-Z]{6}$/.test(base) && FX_MAJOR_NAMES[base.slice(0, 3)] && FX_MAJOR_NAMES[base.slice(3, 6)]) {
    const a = base.slice(0, 3);
    const b = base.slice(3, 6);
    const isJpy = b === 'JPY';
    spec = {
      code: norm,
      name: `${FX_MAJOR_NAMES[a]} / ${FX_MAJOR_NAMES[b]}`,
      category: a === 'USD' || b === 'USD' ? 'FX MAJOR' : 'FX CROSS',
      precision: isJpy ? 3 : 5,
      pipSize: isJpy ? 0.01 : 0.0001,
      pipValuePerLot: isJpy ? 6.65 : 10,
      marginPerLot: 350,
    };
  } else if (/(100|225|30|40|50|500|DAX|SPX|NDX|USTEC|FTSE)/.test(base)) {
    spec = { code: norm, name: `${norm} Index`, category: 'INDEX', precision: 1, pipSize: 1, pipValuePerLot: 1, marginPerLot: 800 };
  } else {
    spec = { code: norm, name: 'MT5 Custom', category: 'CUSTOM', precision: 2, pipSize: 0.01, pipValuePerLot: 10, marginPerLot: 400 };
  }
  dynamicSpecCache.set(norm, spec);
  return spec;
}

export const TIMEFRAMES: { id: Timeframe; label: string; seconds: number }[] = [
  { id: '1m', label: '1m', seconds: 60 },
  { id: '5m', label: '5m', seconds: 300 },
  { id: '15m', label: '15m', seconds: 900 },
  { id: '1H', label: '1H', seconds: 3600 },
  { id: '4H', label: '4H', seconds: 14400 },
  { id: '1D', label: '1D', seconds: 86400 },
  { id: '1W', label: '1W', seconds: 604800 },
];

export const RISK_PRESETS = [0.25, 0.5, 1, 2] as const;

export interface DrawingToolDef {
  id: DrawingToolId;
  label: string;
  shortcut?: string;
}

export const DRAWING_TOOLS: DrawingToolDef[] = [
  { id: 'crosshair', label: 'Crosshair / Select', shortcut: 'Esc' },
  { id: 'trendline', label: 'Trendline / Ray', shortcut: 'Alt+T' },
  { id: 'horizontal', label: 'Horizontal Level', shortcut: 'Alt+H' },
  { id: 'fib', label: 'Fib Retracement', shortcut: 'Alt+G' },
  { id: 'order-block', label: 'Order Block Zone', shortcut: 'Alt+R' },
  { id: 'fvg', label: 'Fair Value Gap', shortcut: 'Alt+F' },
  { id: 'brush', label: 'Path / Brush', shortcut: 'Alt+B' },
  { id: 'position-rr', label: 'Long / Short R:R Tool', shortcut: 'Alt+P' },
  { id: 'measure', label: 'Price Range Measure', shortcut: 'Shift' },
  { id: 'text', label: 'Text Callout', shortcut: 'Alt+N' },
];
