import { memo, useEffect, useMemo, useState } from 'react';
import { getSymbolSpec } from '@/constants/symbols';
import {
  getCachedIconUrl,
  getRemoteIconCandidates,
  isIconUrlFailed,
  markIconExhausted,
  markIconResolved,
  markIconUrlFailed,
  resolveIconTicker,
} from '@/lib/market/symbol-icon-utils';
import { useBrokerSymbolsStore } from '@/stores/broker-symbols-state';

interface RemoteSymbolBadgeProps {
  symbol: string;
  description?: string;
  fallbackLetters: string;
  px: number;
  className?: string;
}

/**
 * Fetches an online stock/ETF/altcoin icon via jsDelivr CDN (using the MT5 description ticker
 * when available, e.g. `NVIDIA Corp (NVDA.OQ)` -> `NVDA`) with automatic silent fallback
 * to the 2-letter monochrome monogram badge when offline or unavailable.
 */
export const RemoteSymbolBadge = memo(function RemoteSymbolBadge({
  symbol, description, fallbackLetters, px, className,
}: RemoteSymbolBadgeProps) {
  const catalogVersion = useBrokerSymbolsStore((s) => s.version);
  const resolvedDesc = useMemo(
    () => description || getSymbolSpec(symbol).name,
    [description, symbol, catalogVersion],
  );
  const cacheKey = useMemo(() => resolveIconTicker(symbol, resolvedDesc), [symbol, resolvedDesc]);
  const candidates = useMemo(() => getRemoteIconCandidates(symbol, resolvedDesc), [symbol, resolvedDesc]);

  const initialUrl = useMemo(() => {
    if (!cacheKey) return null;
    const cached = getCachedIconUrl(cacheKey);
    if (cached !== undefined) return cached;
    return candidates.find((u) => !isIconUrlFailed(u)) ?? null;
  }, [cacheKey, candidates]);

  const [activeUrl, setActiveUrl] = useState<string | null>(initialUrl);
  const [loaded, setLoaded] = useState(() => Boolean(initialUrl && getCachedIconUrl(cacheKey) === initialUrl));

  useEffect(() => {
    setActiveUrl(initialUrl);
    setLoaded(Boolean(initialUrl && getCachedIconUrl(cacheKey) === initialUrl));
  }, [cacheKey, initialUrl]);

  const handleLoad = () => {
    if (activeUrl && cacheKey) markIconResolved(cacheKey, activeUrl);
    setLoaded(true);
  };

  const handleError = () => {
    if (activeUrl) markIconUrlFailed(activeUrl);
    setLoaded(false);
    const next = candidates.find((u) => u !== activeUrl && !isIconUrlFailed(u)) ?? null;
    if (next) {
      setActiveUrl(next);
    } else {
      if (cacheKey) markIconExhausted(cacheKey);
      setActiveUrl(null);
    }
  };

  return (
    <span
      style={{ width: px, height: px }}
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#18181b] ${className ?? ''}`}
    >
      <svg width={px} height={px} viewBox="0 0 24 24" className={loaded ? 'opacity-0' : 'opacity-100'}>
        <circle cx="12" cy="12" r="11" fill="#222222" stroke="#3F3F46" strokeWidth="1" />
        <text x="12" y="15.2" textAnchor="middle" fontSize="8.8" fontWeight="700" fill="#E4E4E7" fontFamily="monospace">
          {fallbackLetters}
        </text>
      </svg>
      {activeUrl && (
        <img
          src={activeUrl}
          alt=""
          width={px}
          height={px}
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
          className={`absolute inset-0 h-full w-full rounded-full object-cover transition-opacity duration-150 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </span>
  );
});
