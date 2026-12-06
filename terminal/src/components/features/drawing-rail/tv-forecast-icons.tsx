import type { DrawingToolId } from '@/lib/market/market.types';

function FvSvg({ className = 'h-[16px] w-[16px]', children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function renderForecastVolumeIcon(id: DrawingToolId, className?: string): React.ReactNode | null {
  switch (id) {
    case 'forecast':
      return <FvSvg className={className}><line x1="5" y1="5" x2="5" y2="15" /><rect x="4" y="8" width="2" height="4.5" fill="var(--bg-surface)" /><line x1="9.5" y1="4.5" x2="9.5" y2="14.5" /><rect x="8.5" y="7" width="2" height="5" fill="var(--bg-surface)" /><line x1="14.5" y1="5" x2="14.5" y2="9" /><path d="M13 11.5l1.5 2 1.5-2" /><circle cx="14.5" cy="10" r="0.7" fill="currentColor" stroke="none" /></FvSvg>;
    case 'bars-pattern':
      return <FvSvg className={className}><line x1="4.5" y1="7" x2="4.5" y2="15" /><rect x="3.5" y="9" width="2" height="4" fill="var(--bg-surface)" /><line x1="8.2" y1="4.5" x2="8.2" y2="13.5" /><rect x="7.2" y="6.8" width="2" height="4.5" fill="var(--bg-surface)" /><line x1="11.8" y1="6.5" x2="11.8" y2="15.5" /><rect x="10.8" y="8.5" width="2" height="4.5" fill="var(--bg-surface)" /><line x1="15.5" y1="5" x2="15.5" y2="12.5" /><rect x="14.5" y="6.8" width="2" height="3.5" fill="var(--bg-surface)" /></FvSvg>;
    case 'ghost-feed':
      return <FvSvg className={className}><line x1="3.5" y1="14.5" x2="16.5" y2="8" strokeDasharray="1.8 1.5" /><line x1="7.5" y1="7" x2="7.5" y2="14.5" strokeOpacity="0.8" /><rect x="6.5" y="9.2" width="2" height="3.5" fill="var(--bg-surface)" /><line x1="11.5" y1="4.5" x2="11.5" y2="12.5" strokeOpacity="0.85" /><rect x="10.5" y="6.5" width="2" height="4" fill="var(--bg-surface)" /><line x1="15" y1="6" x2="15" y2="11.5" strokeOpacity="0.75" /><circle cx="4" cy="14.2" r="1.1" fill="var(--bg-surface)" /></FvSvg>;
    case 'sector':
      return <FvSvg className={className}><path d="M5 15V5A10 10 0 0 1 15 15Z" fill="currentColor" fillOpacity="0.1" /><circle cx="5" cy="5" r="1.15" fill="var(--bg-surface)" /><circle cx="5" cy="15" r="1.15" fill="var(--bg-surface)" /><circle cx="15" cy="15" r="1.15" fill="var(--bg-surface)" /></FvSvg>;
    case 'anchored-vwap':
      return <FvSvg className={className}><line x1="6.5" y1="5.5" x2="6.5" y2="14" strokeOpacity="0.7" /><rect x="5.5" y="8" width="2" height="4" fill="var(--bg-surface)" /><line x1="10.5" y1="4" x2="10.5" y2="13" strokeOpacity="0.7" /><rect x="9.5" y="6.5" width="2" height="4" fill="var(--bg-surface)" /><line x1="14.5" y1="3.5" x2="14.5" y2="10.5" strokeOpacity="0.7" /><path d="M4.5 14.5C7.5 13 11.5 10.5 16.5 6" strokeWidth="1.45" /><circle cx="4.5" cy="14.5" r="1.2" fill="var(--bg-surface)" /></FvSvg>;
    case 'frvp':
      return <FvSvg className={className}><line x1="4.5" y1="4.5" x2="4.5" y2="15.5" /><line x1="15.5" y1="4.5" x2="15.5" y2="15.5" /><rect x="4.5" y="6" width="4.5" height="2" /><rect x="4.5" y="8.5" width="7" height="2" fill="currentColor" fillOpacity="0.35" /><rect x="4.5" y="11" width="3.5" height="2" /><circle cx="4.5" cy="15.5" r="1.1" fill="var(--bg-surface)" /><circle cx="15.5" cy="4.5" r="1.1" fill="var(--bg-surface)" /></FvSvg>;
    case 'anchored-vp':
      return <FvSvg className={className}><line x1="15.5" y1="3.5" x2="15.5" y2="16.5" /><rect x="11" y="6" width="4.5" height="2" /><rect x="8.5" y="8.5" width="7" height="2" fill="currentColor" fillOpacity="0.35" /><rect x="12" y="11" width="3.5" height="2" /><line x1="4.5" y1="10" x2="8.5" y2="10" strokeDasharray="1.5 1.5" /><circle cx="4.5" cy="10" r="1.2" fill="var(--bg-surface)" /></FvSvg>;
    default:
      return null;
  }
}
