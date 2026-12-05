import { getSymbolSpec, stripBrokerSuffix } from '@/constants/symbols';
import type { BrokerSymbolInfo } from '@/lib/bridge/mt5-mappers';
import type { SymbolCode, SymbolSpec } from './market.types';

export function inferCategoryFromPath(path: string, name: string, fallback: string): string {
  const p = path.toLowerCase();
  if (p.includes('crypto') || p.includes('coin')) return 'CRYPTO';
  if (p.includes('metal') || p.includes('gold') || p.includes('silver') || p.includes('bullion')) return 'METALS';
  if (p.includes('energ') || p.includes('oil') || p.includes('gas') || p.includes('commod')) return 'ENERGY';
  if (p.includes('indic') || p.includes('index') || p.includes('cash') || p.includes('future')) return 'INDEX';
  if (p.includes('stock') || p.includes('share') || p.includes('equit') || p.includes('etf') || p.includes('nasdaq') || p.includes('nyse')) {
    return 'STOCKS';
  }
  if (p.includes('forex') || p.includes('fx')) {
    const base = stripBrokerSuffix(name);
    if (p.includes('major') || (/^[A-Z]{6}$/.test(base) && (base.startsWith('USD') || base.endsWith('USD')))) {
      return 'FX MAJOR';
    }
    return 'FX CROSS';
  }
  return fallback;
}

/** Converts a raw MT5 `SymbolInfo*` record into a calibrated `SymbolSpec`. */
export function brokerInfoToSymbolSpec(info: BrokerSymbolInfo): SymbolSpec {
  const name = info.name.trim();
  const baseSpec = getSymbolSpec(name);
  const precision = Number.isFinite(info.digits) ? Math.max(0, Math.min(8, Math.round(info.digits))) : baseSpec.precision;
  const point = info.point > 0 && Number.isFinite(info.point) ? info.point : Math.pow(10, -precision);
  const category = inferCategoryFromPath(info.path ?? '', name, baseSpec.category);

  const isPipTenPoints =
    precision === 3 ||
    precision === 5 ||
    (precision === 2 && (category === 'METALS' || category === 'FX MAJOR' || category === 'FX CROSS'));
  const pipSize = Number((isPipTenPoints ? point * 10 : point).toFixed(Math.min(8, precision + 1)));

  let pipValuePerLot = baseSpec.pipValuePerLot;
  if (info.tickSize > 0 && info.tickValue > 0 && Number.isFinite(info.tickSize) && Number.isFinite(info.tickValue)) {
    const computed = (pipSize / info.tickSize) * info.tickValue;
    if (Number.isFinite(computed) && computed > 0) {
      pipValuePerLot = Number(computed.toFixed(4));
    }
  }

  return {
    code: name,
    name: info.description?.trim() || baseSpec.name,
    category,
    precision,
    pipSize: pipSize > 0 ? pipSize : baseSpec.pipSize,
    pipValuePerLot,
    marginPerLot: baseSpec.marginPerLot,
  };
}

/** Resolves a canonical alias or differently-cased symbol to the exact raw broker symbol name. */
export function resolveAliasToRaw(
  code: string,
  aliases: Record<string, string>,
  availableRaw: ReadonlySet<string>,
): SymbolCode {
  const trimmed = code.trim();
  if (!trimmed) return trimmed;
  if (availableRaw.has(trimmed)) return trimmed;

  const upper = trimmed.toUpperCase();
  const mapped = aliases[upper];
  if (mapped && mapped.trim().length > 0) return mapped.trim();

  for (const raw of availableRaw) {
    if (raw.toUpperCase() === upper) return raw;
  }
  return trimmed;
}

/** Migrates a watchlist array to raw broker names and deduplicates (case-insensitive) while preserving order. */
export function migrateSymbolListToRaw(
  list: ReadonlyArray<string>,
  aliases: Record<string, string>,
  availableRaw: ReadonlySet<string>,
  maxCount = 24,
): SymbolCode[] {
  const seen = new Set<string>();
  const out: SymbolCode[] = [];
  for (const item of list) {
    const resolved = resolveAliasToRaw(item, aliases, availableRaw);
    const key = resolved.toUpperCase();
    if (!resolved || seen.has(key)) continue;
    seen.add(key);
    out.push(resolved);
    if (out.length >= maxCount) break;
  }
  return out;
}
