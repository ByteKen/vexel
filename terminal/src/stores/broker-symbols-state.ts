import { create } from 'zustand';
import { clearLiveBrokerSpecs, registerLiveBrokerSpecs } from '@/constants/symbols';
import { brokerInfoToSymbolSpec, resolveAliasToRaw } from '@/lib/market/broker-symbols';
import { useWatchlistStore } from './watchlist-state';
import { useWorkspaceStore } from './workspace-state';
import type { BrokerSymbolInfo, BrokerSymbolsCatalog } from '@/lib/bridge/mt5-mappers';

interface BrokerSymbolsStore {
  server: string;
  totalCount: number;
  symbols: BrokerSymbolInfo[];
  aliases: Record<string, string>;
  version: number;
  applyCatalog: (catalog: BrokerSymbolsCatalog) => void;
  registerDiscovered: (items: ReadonlyArray<BrokerSymbolInfo>) => void;
  reset: () => void;
}

export const useBrokerSymbolsStore = create<BrokerSymbolsStore>((set, get) => ({
  server: '',
  totalCount: 0,
  symbols: [],
  aliases: {},
  version: 0,

  applyCatalog: (catalog) => {
    const prevServer = get().server;
    if (catalog.server && prevServer && catalog.server !== prevServer) {
      clearLiveBrokerSpecs();
    }
    const items = catalog.symbols ?? [];
    if (items.length > 0) {
      registerLiveBrokerSpecs(items.map(brokerInfoToSymbolSpec));
    }
    set((s) => ({
      server: catalog.server || s.server,
      totalCount: catalog.total || items.length,
      symbols: items,
      aliases: catalog.aliases ?? {},
      version: s.version + 1,
    }));
  },

  registerDiscovered: (items) => {
    if (items.length === 0) return;
    registerLiveBrokerSpecs(items.map(brokerInfoToSymbolSpec));
    set((s) => ({ version: s.version + 1 }));
  },

  reset: () => {
    clearLiveBrokerSpecs();
    set((s) => ({
      server: '',
      totalCount: 0,
      symbols: [],
      aliases: {},
      version: s.version + 1,
    }));
  },
}));

/** Ingests a live MT5 `symbols_snapshot`, updates per-server watchlist, and migrates legacy active alias. */
export function ingestBrokerSymbolsCatalog(catalog: BrokerSymbolsCatalog | null | undefined): void {
  if (!catalog) return;
  const hasSymbols = Array.isArray(catalog.symbols) && catalog.symbols.length > 0;
  const hasAliases = catalog.aliases && Object.keys(catalog.aliases).length > 0;
  if (!hasSymbols && !hasAliases) return;

  useBrokerSymbolsStore.getState().applyCatalog(catalog);

  const mwNames = (catalog.symbols ?? []).filter((s) => s.selected).map((s) => s.name);
  const aliases = catalog.aliases ?? {};
  if (catalog.server) {
    useWatchlistStore.getState().syncForBrokerServer(catalog.server, mwNames, aliases);
  }

  const available = new Set<string>([
    ...(catalog.symbols ?? []).map((s) => s.name),
    ...Object.values(aliases),
  ]);
  const ws = useWorkspaceStore.getState();
  const resolved = resolveAliasToRaw(ws.symbol, aliases, available);
  const availableUpper = new Set(Array.from(available, (n) => n.toUpperCase()));
  const nextSym =
    resolved && availableUpper.has(resolved.toUpperCase())
      ? resolved
      : mwNames.length > 0 && mwNames.length < 150
        ? mwNames[0]
        : resolved;
  if (nextSym && nextSym !== ws.symbol) {
    ws.setSymbol(nextSym);
    ws.appendBridgeLog('INFO', `Switched chart symbol ${ws.symbol} → ${nextSym} (${catalog.server || 'MT5 raw'})`);
  }
}
