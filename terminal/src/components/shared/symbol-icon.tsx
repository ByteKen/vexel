import { memo, useId } from 'react';
import { stripBrokerSuffix } from '@/constants/symbols';
import { KNOWN_FLAG_CODES, renderCurrencyFlag } from './currency-flag-svgs';

interface SymbolIconProps {
  symbol: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_PX: Record<NonNullable<SymbolIconProps['size']>, number> = {
  xs: 15,
  sm: 18,
  md: 21,
};

function SingleBadge({
  px,
  className,
  children,
}: {
  px: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className ?? ''}`}
    >
      {children}
    </svg>
  );
}

function FlagCircle({
  ccy,
  px,
  className,
}: {
  ccy: string;
  px: number;
  className?: string;
}) {
  const clipId = useId();
  return (
    <SingleBadge px={px} className={className}>
      <defs>
        <clipPath id={clipId}>
          <circle cx="12" cy="12" r="11" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{renderCurrencyFlag(ccy)}</g>
      <circle cx="12" cy="12" r="11" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
    </SingleBadge>
  );
}

export const CurrencyFlagBadge = memo(FlagCircle);

/** TradingView-style crisp offline SVG icons for FX pairs, metals, oil, indices, and crypto. */
export const SymbolIcon = memo(function SymbolIcon({ symbol, size = 'sm', className }: SymbolIconProps) {
  const uid = useId();
  const base = stripBrokerSuffix(symbol);
  const px = SIZE_PX[size];

  // Gold bullion badge (matches TradingView's iconic gold circle with stacked bars)
  if (base.startsWith('XAU') || base.startsWith('GOLD')) {
    return (
      <SingleBadge px={px} className={className}>
        <defs>
          <linearGradient id={`${uid}-g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F5C542" />
            <stop offset="100%" stopColor="#B8820E" />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="11" fill={`url(#${uid}-g)`} />
        <path d="M9.4 7.8h5.2l1.1 3.1H8.3l1.1-3.1Z" fill="#FFF7D6" />
        <path d="M5.7 12.1h5.1l.95 3.1H4.8l.9-3.1Zm7.5 0h5.1l.9 3.1h-6.95l.95-3.1Z" fill="#FFF2B8" />
        <circle cx="12" cy="12" r="11" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="0.9" />
      </SingleBadge>
    );
  }

  // Silver bullion badge
  if (base.startsWith('XAG') || base.startsWith('SILVER')) {
    return (
      <SingleBadge px={px} className={className}>
        <defs>
          <linearGradient id={`${uid}-s`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E4E4E7" />
            <stop offset="100%" stopColor="#6B7280" />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="11" fill={`url(#${uid}-s)`} />
        <path d="M9.4 7.8h5.2l1.1 3.1H8.3l1.1-3.1Z" fill="#FFFFFF" />
        <path d="M5.7 12.1h5.1l.95 3.1H4.8l.9-3.1Zm7.5 0h5.1l.9 3.1h-6.95l.95-3.1Z" fill="#F4F4F5" />
      </SingleBadge>
    );
  }

  // Crude oil droplet badge
  if (base.includes('OIL') || base.startsWith('WTI') || base.startsWith('BRENT') || base.startsWith('XTI') || base.startsWith('XBR')) {
    return (
      <SingleBadge px={px} className={className}>
        <circle cx="12" cy="12" r="11" fill="#222222" stroke="#52525B" strokeWidth="1" />
        <path d="M12 5.2C12 5.2 7.2 10.6 7.2 14.1a4.8 4.8 0 0 0 9.6 0C16.8 10.6 12 5.2 12 5.2Z" fill="#F59E0B" />
        <path d="M9.8 14.2a2.2 2.2 0 0 0 1.6 2.1" stroke="#FEF3C7" strokeWidth="1.2" strokeLinecap="round" fill="none" />
      </SingleBadge>
    );
  }

  // Major Equity Indices
  if (base.startsWith('NAS100') || base.startsWith('US100') || base.startsWith('USTEC') || base.startsWith('NDX')) {
    return (
      <SingleBadge px={px} className={className}>
        <circle cx="12" cy="12" r="11" fill="#0284C7" />
        <text x="12" y="15.2" textAnchor="middle" fontSize="8.6" fontWeight="800" fill="#FFF" fontFamily="system-ui, sans-serif">100</text>
      </SingleBadge>
    );
  }
  if (base.startsWith('US30') || base.startsWith('DJ30') || base.startsWith('WS30')) {
    return (
      <SingleBadge px={px} className={className}>
        <circle cx="12" cy="12" r="11" fill="#1D4ED8" />
        <text x="12" y="15.4" textAnchor="middle" fontSize="9.8" fontWeight="800" fill="#FFF" fontFamily="system-ui, sans-serif">30</text>
      </SingleBadge>
    );
  }
  if (base.startsWith('US500') || base.startsWith('SPX') || base.startsWith('SP500')) {
    return (
      <SingleBadge px={px} className={className}>
        <circle cx="12" cy="12" r="11" fill="#DC2626" />
        <text x="12" y="15.2" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#FFF" fontFamily="system-ui, sans-serif">500</text>
      </SingleBadge>
    );
  }
  if (base.startsWith('GER40') || base.startsWith('DE40') || base.startsWith('DAX')) {
    return <FlagCircle ccy="GER" px={px} className={className} />;
  }
  if (base.startsWith('UK100') || base.startsWith('FTSE')) {
    return <FlagCircle ccy="GBP" px={px} className={className} />;
  }
  if (base.startsWith('JP225') || base.startsWith('NK225') || base.startsWith('NIKKEI')) {
    return <FlagCircle ccy="JPY" px={px} className={className} />;
  }

  // Crypto assets
  if (base.startsWith('BTC') || base.startsWith('BITCOIN')) {
    return (
      <SingleBadge px={px} className={className}>
        <circle cx="12" cy="12" r="11" fill="#F7931A" />
        <text x="12" y="16.2" textAnchor="middle" fontSize="13" fontWeight="800" fill="#FFF" fontFamily="system-ui, sans-serif">₿</text>
      </SingleBadge>
    );
  }
  if (base.startsWith('ETH')) {
    return (
      <SingleBadge px={px} className={className}>
        <circle cx="12" cy="12" r="11" fill="#627EEA" />
        <path d="M12 4.8L7.6 12.1L12 14.7L16.4 12.1L12 4.8Z" fill="#FFF" fillOpacity="0.95" />
        <path d="M12 15.8L7.6 13.2L12 19.3L16.4 13.2L12 15.8Z" fill="#FFF" fillOpacity="0.72" />
      </SingleBadge>
    );
  }
  if (base.startsWith('SOL')) {
    return (
      <SingleBadge px={px} className={className}>
        <defs>
          <linearGradient id={`${uid}-sol`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#9945FF" />
            <stop offset="100%" stopColor="#14F195" />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="11" fill={`url(#${uid}-sol)`} />
        <path d="M7.5 8.2h8.2l1.1-1.6H8.6L7.5 8.2Zm0 4.6h8.2l1.1-1.6H8.6l-1.1 1.6Zm9.3 3H8.6l-1.1 1.6h8.2l1.1-1.6Z" fill="#0B0B0F" />
      </SingleBadge>
    );
  }
  if (base.startsWith('XRP')) {
    return (
      <SingleBadge px={px} className={className}>
        <circle cx="12" cy="12" r="11" fill="#1F2937" stroke="#64748B" strokeWidth="1" />
        <path d="M7.4 7.5L10.8 11a1.7 1.7 0 0 0 2.4 0l3.4-3.5M7.4 16.5L10.8 13a1.7 1.7 0 0 1 2.4 0l3.4 3.5" stroke="#FFF" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      </SingleBadge>
    );
  }

  // Dual overlapping circular country flags for any 6-letter FX pair
  if (/^[A-Z]{6}$/.test(base)) {
    const c1 = base.slice(0, 3);
    const c2 = base.slice(3, 6);
    if (KNOWN_FLAG_CODES.has(c1) || KNOWN_FLAG_CODES.has(c2)) {
      const w = Math.round(px * 1.28);
      return (
        <svg
          width={w}
          height={px}
          viewBox="0 0 31 24"
          aria-hidden="true"
          className={`shrink-0 ${className ?? ''}`}
        >
          <defs>
            <clipPath id={`${uid}-a`}>
              <circle cx="10.5" cy="10.5" r="8.8" />
            </clipPath>
            <clipPath id={`${uid}-b`}>
              <circle cx="20.5" cy="13.5" r="8.8" />
            </clipPath>
          </defs>
          <g clipPath={`url(#${uid}-a)`}>
            <g transform="translate(1.5,1.5) scale(0.75)">{renderCurrencyFlag(c1)}</g>
          </g>
          <circle cx="10.5" cy="10.5" r="8.8" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.9" />
          <circle cx="20.5" cy="13.5" r="10.2" fill="#0d0d0d" />
          <g clipPath={`url(#${uid}-b)`}>
            <g transform="translate(11.5,4.5) scale(0.75)">{renderCurrencyFlag(c2)}</g>
          </g>
          <circle cx="20.5" cy="13.5" r="8.8" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.9" />
        </svg>
      );
    }
  }

  // Clean monochrome fallback monogram for custom MT5 symbols
  return (
    <SingleBadge px={px} className={className}>
      <circle cx="12" cy="12" r="11" fill="#222222" stroke="#3F3F46" strokeWidth="1" />
      <text x="12" y="15.2" textAnchor="middle" fontSize="8.8" fontWeight="700" fill="#E4E4E7" fontFamily="monospace">
        {base.slice(0, 2) || '?'}
      </text>
    </SingleBadge>
  );
});
