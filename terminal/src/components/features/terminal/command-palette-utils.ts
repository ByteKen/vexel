import { getSymbolSpec, normalizeSymbolCode, SYMBOL_LIST, TIMEFRAMES } from '@/constants/symbols';
import { brokerInfoToSymbolSpec } from '@/lib/market/broker-symbols';
import type { BrokerSymbolInfo } from '@/lib/bridge/mt5-mappers';
import type { SymbolSpec, Timeframe } from '@/lib/market/market.types';

export type PaletteTab =
  | 'ALL'
  | 'WATCHLIST'
  | 'FX'
  | 'METALS'
  | 'INDEX'
  | 'CRYPTO'
  | 'STOCKS'
  | 'ACTIONS';

export interface CommandItem {
  id: string;
  tab: Exclude<PaletteTab, 'ALL' | 'WATCHLIST'>;
  symbolCode?: string;
  rawInfo?: BrokerSymbolInfo;
  inMarketWatch?: boolean;
  label: string;
  sublabel?: string;
  hint: string;
  run: () => void;
}

export const PALETTE_TABS: { id: PaletteTab; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'WATCHLIST', label: 'Watchlist' },
  { id: 'FX', label: 'Forex' },
  { id: 'METALS', label: 'Metals' },
  { id: 'INDEX', label: 'Indices' },
  { id: 'CRYPTO', label: 'Crypto' },
  { id: 'STOCKS', label: 'Stocks' },
  { id: 'ACTIONS', label: 'Commands' },
];

export function categoryToPaletteTab(cat: string): Exclude<PaletteTab, 'ALL' | 'WATCHLIST' | 'ACTIONS'> {
  if (cat === 'METALS' || cat === 'ENERGY') return 'METALS';
  if (cat === 'INDEX') return 'INDEX';
  if (cat === 'CRYPTO') return 'CRYPTO';
  if (cat === 'STOCKS') return 'STOCKS';
  return 'FX';
}

export function buildActionItems(handlers: {
  openAgent: () => void;
  openSettings: () => void;
  openConnect: () => void;
  toggleReplay: () => void;
  openBacktest: () => void;
  toggleEma: () => void;
  toggleVwap: () => void;
  selectTimeframe: (tf: Timeframe) => void;
}): CommandItem[] {
  return [
    { id: 'act-replay', tab: 'ACTIONS', label: 'Start / Exit Bar Replay', hint: 'REPLAY', run: handlers.toggleReplay },
    { id: 'act-backtest', tab: 'ACTIONS', label: 'Open Strategy Tester (Backtest)', hint: 'TESTER', run: handlers.openBacktest },
    { id: 'act-settings', tab: 'ACTIONS', label: 'Open Workspace Settings', hint: 'CTRL+,', run: handlers.openSettings },
    { id: 'act-agent', tab: 'ACTIONS', label: 'Open AI Market Analyst Drawer', hint: 'AGENT', run: handlers.openAgent },
    { id: 'act-mt5', tab: 'ACTIONS', label: 'Connect MetaTrader 5 Account', hint: 'MT5', run: handlers.openConnect },
    { id: 'act-ema', tab: 'ACTIONS', label: 'Toggle EMA 21', hint: 'OVERLAY', run: handlers.toggleEma },
    { id: 'act-vwap', tab: 'ACTIONS', label: 'Toggle Session VWAP', hint: 'OVERLAY', run: handlers.toggleVwap },
    ...TIMEFRAMES.map((tf) => ({
      id: `tf-${tf.id}`,
      tab: 'ACTIONS' as const,
      label: `Switch timeframe to ${tf.label}`,
      hint: 'CHART',
      run: () => handlers.selectTimeframe(tf.id),
    })),
  ];
}

export function buildSymbolCommandItems(params: {
  hasLiveCatalog: boolean;
  watchlist: ReadonlyArray<string>;
  brokerSymbols: ReadonlyArray<BrokerSymbolInfo>;
  remoteResults: ReadonlyArray<BrokerSymbolInfo> | null;
  query: string;
  onSelect: (code: string, info?: BrokerSymbolInfo) => void;
}): CommandItem[] {
  const { hasLiveCatalog, watchlist, brokerSymbols, remoteResults, query, onSelect } = params;
  const q = query.trim();

  if (hasLiveCatalog) {
    const source: BrokerSymbolInfo[] = q && remoteResults !== null ? [...remoteResults] : [...brokerSymbols];
    const seen = new Set<string>();
    const out: CommandItem[] = [];

    const pushInfo = (info: BrokerSymbolInfo) => {
      const key = info.name.toUpperCase();
      if (!info.name || seen.has(key)) return;
      seen.add(key);
      const spec = brokerInfoToSymbolSpec(info);
      out.push({
        id: `sym-${info.name}`,
        tab: categoryToPaletteTab(spec.category),
        symbolCode: info.name,
        rawInfo: info,
        inMarketWatch: info.selected,
        label: info.name,
        sublabel: spec.name,
        hint: spec.category,
        run: () => onSelect(info.name, info),
      });
    };

    if (!q) {
      const byUpper = new Map(brokerSymbols.map((b) => [b.name.toUpperCase(), b]));
      for (const code of watchlist) {
        const hit = byUpper.get(code.toUpperCase());
        if (hit) pushInfo(hit);
        else {
          seen.add(code.toUpperCase());
          const spec = getSymbolSpec(code);
          out.push({
            id: `sym-${spec.code}`,
            tab: categoryToPaletteTab(spec.category),
            symbolCode: spec.code,
            label: spec.code,
            sublabel: spec.name,
            hint: spec.category,
            run: () => onSelect(spec.code),
          });
        }
      }
    }
    for (const info of source) pushInfo(info);
    return out;
  }

  // Offline / legacy EA (< 1.43) fallback
  const knownCodes = new Set(SYMBOL_LIST.map((s) => s.code));
  const customWatched: SymbolSpec[] = watchlist.filter((c) => !knownCodes.has(c)).map((c) => getSymbolSpec(c));
  return [...customWatched, ...SYMBOL_LIST].map((s) => ({
    id: `sym-${s.code}`,
    tab: categoryToPaletteTab(s.category),
    symbolCode: s.code,
    label: s.code,
    sublabel: s.name,
    hint: s.category,
    run: () => onSelect(s.code),
  }));
}

export function filterPaletteItems(params: {
  items: ReadonlyArray<CommandItem>;
  query: string;
  tab: PaletteTab;
  watchSet: ReadonlySet<string>;
  hasLiveCatalog: boolean;
  hasRemoteResults: boolean;
  brokerAliases: Record<string, string>;
  onAddCustom: (code: string) => void;
}): CommandItem[] {
  const { items, query, tab, watchSet, hasLiveCatalog, hasRemoteResults, brokerAliases, onAddCustom } = params;
  const q = query.trim().toLowerCase();
  const aliasTarget = q ? brokerAliases[q.toUpperCase()]?.toLowerCase() : undefined;
  const base = items.filter((item) => {
    if (tab === 'WATCHLIST') return Boolean(item.symbolCode && watchSet.has(item.symbolCode.toUpperCase()));
    if (tab !== 'ALL') return item.tab === tab;
    return true;
  });
  if (!q) {
    if (tab === 'ALL') {
      const pinned = base.filter((i) => i.symbolCode && watchSet.has(i.symbolCode.toUpperCase()));
      const extra = base.filter((i) => i.symbolCode && !watchSet.has(i.symbolCode.toUpperCase())).slice(0, 12);
      const acts = base.filter((i) => !i.symbolCode).slice(0, 5);
      return [...pinned, ...extra, ...acts];
    }
    return base;
  }
  const matched = base.filter((i) => {
    if (hasLiveCatalog && hasRemoteResults && i.symbolCode) return true;
    const lbl = i.label.toLowerCase();
    return (
      lbl.includes(q) ||
      (aliasTarget ? lbl.includes(aliasTarget) : false) ||
      (i.sublabel?.toLowerCase().includes(q) ?? false) ||
      i.hint.toLowerCase().includes(q)
    );
  });
  if (!hasLiveCatalog && tab !== 'ACTIONS' && tab !== 'WATCHLIST') {
    const customCode = normalizeSymbolCode(query);
    const validCustom =
      /^[A-Za-z0-9._#-]{2,20}$/.test(customCode) &&
      !items.some((i) => i.symbolCode?.toUpperCase() === customCode.toUpperCase());
    if (validCustom) {
      const inferred = getSymbolSpec(customCode);
      matched.unshift({
        id: `custom-${customCode}`,
        tab: categoryToPaletteTab(inferred.category),
        symbolCode: customCode,
        label: customCode,
        sublabel: `${inferred.name} · Add custom MT5 symbol`,
        hint: 'MT5',
        run: () => onAddCustom(customCode),
      });
    }
  }
  return matched;
}
