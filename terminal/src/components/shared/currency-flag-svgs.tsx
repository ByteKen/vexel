import type { ReactNode } from 'react';

export const KNOWN_FLAG_CODES = new Set([
  'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD',
  'CNH', 'CNY', 'SGD', 'HKD', 'ZAR', 'MXN', 'TRY', 'SEK', 'NOK', 'PLN', 'GER',
]);

/** Crisp circular SVG flag interior rendered inside a 24x24 clipped `<g>`. */
export function renderCurrencyFlag(ccy: string): ReactNode {
  switch (ccy) {
    case 'USD':
      return (
        <>
          <rect width="24" height="24" fill="#FFFFFF" />
          <rect y="0" width="24" height="2.4" fill="#B22234" />
          <rect y="4.8" width="24" height="2.4" fill="#B22234" />
          <rect y="9.6" width="24" height="2.4" fill="#B22234" />
          <rect y="14.4" width="24" height="2.4" fill="#B22234" />
          <rect y="19.2" width="24" height="2.4" fill="#B22234" />
          <rect y="22.4" width="24" height="1.6" fill="#B22234" />
          <rect width="12.5" height="12" fill="#3C3B6E" />
          <circle cx="3.2" cy="3.2" r="0.9" fill="#FFF" />
          <circle cx="6.4" cy="3.2" r="0.9" fill="#FFF" />
          <circle cx="9.6" cy="3.2" r="0.9" fill="#FFF" />
          <circle cx="4.8" cy="6.1" r="0.9" fill="#FFF" />
          <circle cx="8" cy="6.1" r="0.9" fill="#FFF" />
          <circle cx="3.2" cy="9" r="0.9" fill="#FFF" />
          <circle cx="6.4" cy="9" r="0.9" fill="#FFF" />
          <circle cx="9.6" cy="9" r="0.9" fill="#FFF" />
        </>
      );
    case 'EUR':
      return (
        <>
          <rect width="24" height="24" fill="#003399" />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <circle
                key={deg}
                cx={12 + Math.cos(rad) * 7.2}
                cy={12 + Math.sin(rad) * 7.2}
                r="1.05"
                fill="#FFCC00"
              />
            );
          })}
        </>
      );
    case 'GBP':
      return (
        <>
          <rect width="24" height="24" fill="#012169" />
          <path d="M0 0L24 24M24 0L0 24" stroke="#FFFFFF" strokeWidth="4.6" />
          <path d="M0 0L24 24M24 0L0 24" stroke="#C8102E" strokeWidth="2.1" />
          <path d="M12 0V24M0 12H24" stroke="#FFFFFF" strokeWidth="6.4" />
          <path d="M12 0V24M0 12H24" stroke="#C8102E" strokeWidth="3.6" />
        </>
      );
    case 'JPY':
      return (
        <>
          <rect width="24" height="24" fill="#F8F8F8" />
          <circle cx="12" cy="12" r="5.6" fill="#BC002D" />
        </>
      );
    case 'CHF':
      return (
        <>
          <rect width="24" height="24" fill="#D52B1E" />
          <rect x="9.6" y="5" width="4.8" height="14" rx="0.4" fill="#FFFFFF" />
          <rect x="5" y="9.6" width="14" height="4.8" rx="0.4" fill="#FFFFFF" />
        </>
      );
    case 'CAD':
      return (
        <>
          <rect width="24" height="24" fill="#FFFFFF" />
          <rect x="0" width="6.2" height="24" fill="#D80621" />
          <rect x="17.8" width="6.2" height="24" fill="#D80621" />
          <path d="M12 6.2L13.4 9.5L15.8 8.8L14.6 11.8L16.3 12.8L13.1 14.3L12.6 17.5H11.4L10.9 14.3L7.7 12.8L9.4 11.8L8.2 8.8L10.6 9.5Z" fill="#D80621" />
        </>
      );
    case 'AUD':
      return (
        <>
          <rect width="24" height="24" fill="#00008B" />
          <path d="M0 0L12 11M12 0L0 11" stroke="#FFF" strokeWidth="2.2" />
          <path d="M6 0V11M0 5.5H12" stroke="#FFF" strokeWidth="3.2" />
          <path d="M6 0V11M0 5.5H12" stroke="#E4002B" strokeWidth="1.7" />
          <circle cx="6.2" cy="17.2" r="1.7" fill="#FFF" />
          <circle cx="18" cy="7" r="1.2" fill="#FFF" />
          <circle cx="15.5" cy="12" r="1.1" fill="#FFF" />
          <circle cx="19.5" cy="12.8" r="1" fill="#FFF" />
          <circle cx="17.5" cy="17.8" r="1.2" fill="#FFF" />
        </>
      );
    case 'NZD':
      return (
        <>
          <rect width="24" height="24" fill="#00247D" />
          <path d="M0 0L12 11M12 0L0 11" stroke="#FFF" strokeWidth="2.2" />
          <path d="M6 0V11M0 5.5H12" stroke="#FFF" strokeWidth="3.2" />
          <path d="M6 0V11M0 5.5H12" stroke="#CC142B" strokeWidth="1.7" />
          <circle cx="17.5" cy="6.8" r="1.35" fill="#CC142B" stroke="#FFF" strokeWidth="0.55" />
          <circle cx="15" cy="12" r="1.2" fill="#CC142B" stroke="#FFF" strokeWidth="0.55" />
          <circle cx="19.8" cy="11.5" r="1.15" fill="#CC142B" stroke="#FFF" strokeWidth="0.55" />
          <circle cx="17.5" cy="17.6" r="1.45" fill="#CC142B" stroke="#FFF" strokeWidth="0.55" />
        </>
      );
    case 'GER':
      return (
        <>
          <rect y="0" width="24" height="8" fill="#18181B" />
          <rect y="8" width="24" height="8" fill="#DD0000" />
          <rect y="16" width="24" height="8" fill="#FFCE00" />
        </>
      );
    case 'CNH':
    case 'CNY':
      return (
        <>
          <rect width="24" height="24" fill="#DE2910" />
          <circle cx="7.5" cy="8.5" r="2.8" fill="#FFDE00" />
          <circle cx="12.5" cy="5.8" r="0.9" fill="#FFDE00" />
          <circle cx="14.2" cy="8.4" r="0.9" fill="#FFDE00" />
          <circle cx="13.8" cy="11.3" r="0.9" fill="#FFDE00" />
          <circle cx="11.8" cy="13.2" r="0.9" fill="#FFDE00" />
        </>
      );
    case 'SGD':
      return (
        <>
          <rect y="0" width="24" height="12" fill="#EF3340" />
          <rect y="12" width="24" height="12" fill="#FFFFFF" />
          <circle cx="7.5" cy="6.4" r="3" fill="#FFF" />
          <circle cx="8.8" cy="6.4" r="2.6" fill="#EF3340" />
        </>
      );
    case 'HKD':
      return (
        <>
          <rect width="24" height="24" fill="#DE2910" />
          <circle cx="12" cy="12" r="4.8" fill="#FFF" opacity="0.92" />
          <circle cx="12" cy="12" r="1.6" fill="#DE2910" />
        </>
      );
    case 'TRY':
      return (
        <>
          <rect width="24" height="24" fill="#E30A17" />
          <circle cx="10.2" cy="12" r="4.8" fill="#FFF" />
          <circle cx="11.8" cy="12" r="3.9" fill="#E30A17" />
          <circle cx="15.8" cy="12" r="1.4" fill="#FFF" />
        </>
      );
    case 'MXN':
      return (
        <>
          <rect x="0" width="8" height="24" fill="#006847" />
          <rect x="8" width="8" height="24" fill="#FFFFFF" />
          <rect x="16" width="8" height="24" fill="#CE1126" />
          <circle cx="12" cy="12" r="2.1" fill="#8B5A2B" />
        </>
      );
    case 'ZAR':
      return (
        <>
          <rect y="0" width="24" height="12" fill="#E03C31" />
          <rect y="12" width="24" height="12" fill="#001489" />
          <path d="M0 2L11 12L0 22" fill="#000" stroke="#FFB81C" strokeWidth="2.2" />
          <path d="M0 0L12 12H24M0 24L12 12" fill="none" stroke="#007749" strokeWidth="3.8" />
        </>
      );
    case 'SEK':
      return (
        <>
          <rect width="24" height="24" fill="#006AA7" />
          <rect x="7" width="3.8" height="24" fill="#FECC00" />
          <rect y="10.1" width="24" height="3.8" fill="#FECC00" />
        </>
      );
    case 'NOK':
      return (
        <>
          <rect width="24" height="24" fill="#BA0C2F" />
          <rect x="6.5" width="5.2" height="24" fill="#FFF" />
          <rect y="9.4" width="24" height="5.2" fill="#FFF" />
          <rect x="7.8" width="2.6" height="24" fill="#00205B" />
          <rect y="10.7" width="24" height="2.6" fill="#00205B" />
        </>
      );
    case 'PLN':
      return (
        <>
          <rect y="0" width="24" height="12" fill="#FFFFFF" />
          <rect y="12" width="24" height="12" fill="#DC143C" />
        </>
      );
    default:
      return (
        <>
          <rect width="24" height="24" fill="#27272A" />
          <text x="12" y="15.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#E4E4E7" fontFamily="sans-serif">
            {ccy.slice(0, 2)}
          </text>
        </>
      );
  }
}
