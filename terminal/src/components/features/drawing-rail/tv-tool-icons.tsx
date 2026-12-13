import { renderFibGannIcon } from './tv-fib-icons';
import { renderForecastVolumeIcon } from './tv-forecast-icons';
import type { DrawingToolId } from '@/lib/market/market.types';

interface IconProps {
  className?: string;
}

function Svg({ className = 'h-[16px] w-[16px]', children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function TvToolIcon({ id, className }: { id: DrawingToolId; className?: string }) {
  const custom = renderFibGannIcon(id, className) ?? renderForecastVolumeIcon(id, className);
  if (custom) return <>{custom}</>;
  switch (id) {
    case 'crosshair':
      return <Svg className={className}><path d="M10 2.5v4.5M10 13v4.5M2.5 10H7M13 10h4.5" /><circle cx="10" cy="10" r="1" fill="currentColor" stroke="none" /></Svg>;
    case 'trendline':
      return <Svg className={className}><line x1="4.7" y1="15.3" x2="15.3" y2="4.7" /><circle cx="4" cy="16" r="1.5" /><circle cx="16" cy="4" r="1.5" /></Svg>;
    case 'ray':
      return <Svg className={className}><line x1="4.7" y1="15.3" x2="17" y2="3" /><circle cx="4" cy="16" r="1.5" /><circle cx="10.5" cy="9.5" r="1.4" /></Svg>;
    case 'extended-line':
      return <Svg className={className}><line x1="2.5" y1="17.5" x2="17.5" y2="2.5" /><circle cx="7" cy="13" r="1.35" /><circle cx="13" cy="7" r="1.35" /></Svg>;
    case 'horizontal':
      return <Svg className={className}><line x1="2.5" y1="10" x2="8.4" y2="10" /><line x1="11.6" y1="10" x2="17.5" y2="10" /><circle cx="10" cy="10" r="1.5" /></Svg>;
    case 'horizontal-ray':
      return <Svg className={className}><circle cx="4.5" cy="10" r="1.5" /><line x1="6" y1="10" x2="17.5" y2="10" /></Svg>;
    case 'vertical':
      return <Svg className={className}><line x1="10" y1="2.5" x2="10" y2="8.4" /><line x1="10" y1="11.6" x2="10" y2="17.5" /><circle cx="10" cy="10" r="1.5" /></Svg>;
    case 'cross-line':
      return <Svg className={className}><line x1="2.5" y1="10" x2="17.5" y2="10" /><line x1="10" y1="2.5" x2="10" y2="17.5" /><circle cx="10" cy="10" r="1.4" fill="currentColor" /></Svg>;
    case 'parallel-channel':
      return <Svg className={className}><line x1="3" y1="11.5" x2="14" y2="3.5" /><line x1="6" y1="16.5" x2="17" y2="8.5" /><line x1="4.5" y1="14" x2="15.5" y2="6" strokeDasharray="2 2" strokeOpacity="0.6" /><circle cx="14" cy="3.5" r="1.2" /><circle cx="6" cy="16.5" r="1.2" /></Svg>;
    case 'arrow':
      return <Svg className={className}><line x1="4.5" y1="15.5" x2="15" y2="5" /><path d="M10.5 5h4.5v4.5" /><circle cx="4" cy="16" r="1.2" /><circle cx="15.5" cy="4.5" r="1.1" fill="currentColor" stroke="none" /></Svg>;
    case 'arrow-marker':
      return <Svg className={className}><path d="M4 16l8.5-8.5-1.6-1.6L16 4l-1.9 5.1-1.6-1.6L4 16z" /></Svg>;
    case 'arrow-mark-up':
      return <Svg className={className}><path d="M10 3.5l5.5 6H12v7H8v-7H4.5l5.5-6z" /></Svg>;
    case 'arrow-mark-down':
      return <Svg className={className}><path d="M10 16.5l-5.5-6H8v-7h4v7h3.5l-5.5 6z" /></Svg>;
    case 'rectangle':
      return <Svg className={className}><rect x="4" y="5.5" width="12" height="9" rx="0.6" /><circle cx="4" cy="5.5" r="1.2" fill="var(--bg-surface)" /><circle cx="16" cy="5.5" r="1.2" fill="var(--bg-surface)" /><circle cx="4" cy="14.5" r="1.2" fill="var(--bg-surface)" /><circle cx="16" cy="14.5" r="1.2" fill="var(--bg-surface)" /></Svg>;
    case 'rotated-rectangle':
      return <Svg className={className}><polygon points="4.5,11.5 11.5,4.5 15.5,8.5 8.5,15.5" /><circle cx="4.5" cy="11.5" r="1.15" fill="var(--bg-surface)" /><circle cx="11.5" cy="4.5" r="1.15" fill="var(--bg-surface)" /><circle cx="15.5" cy="8.5" r="1.15" fill="var(--bg-surface)" /></Svg>;
    case 'path':
      return <Svg className={className}><polyline points="3,14 7,9 11,13 16,6" /><path d="M13 6h3v3" /><circle cx="7" cy="9" r="1.1" fill="var(--bg-surface)" /><circle cx="11" cy="13" r="1.1" fill="var(--bg-surface)" /></Svg>;
    case 'circle':
      return <Svg className={className}><circle cx="10" cy="10" r="6" /><circle cx="10" cy="10" r="1.1" fill="currentColor" stroke="none" /><circle cx="16" cy="10" r="1.15" fill="var(--bg-surface)" /></Svg>;
    case 'ellipse':
      return <Svg className={className}><ellipse cx="10" cy="10" rx="6.5" ry="4.2" /><circle cx="3.5" cy="10" r="1.1" fill="var(--bg-surface)" /><circle cx="16.5" cy="10" r="1.1" fill="var(--bg-surface)" /><circle cx="10" cy="5.8" r="1.1" fill="var(--bg-surface)" /></Svg>;
    case 'polyline':
      return <Svg className={className}><polyline points="4,15 4,9.5 9.5,9.5 9.5,4.5 15.5,4.5 15.5,12" /><circle cx="4" cy="15" r="1.1" fill="var(--bg-surface)" /><circle cx="9.5" cy="9.5" r="1.1" fill="var(--bg-surface)" /><circle cx="15.5" cy="4.5" r="1.1" fill="var(--bg-surface)" /></Svg>;
    case 'triangle':
      return <Svg className={className}><polygon points="4.5,15.5 4.5,5 15.5,15.5" /><circle cx="4.5" cy="5" r="1.15" fill="var(--bg-surface)" /><circle cx="4.5" cy="15.5" r="1.15" fill="var(--bg-surface)" /><circle cx="15.5" cy="15.5" r="1.15" fill="var(--bg-surface)" /></Svg>;
    case 'arc':
      return <Svg className={className}><path d="M4.5 14.5 Q14 15 15.5 5" /><line x1="4.5" y1="14.5" x2="15.5" y2="5" strokeOpacity="0.45" /><circle cx="4.5" cy="14.5" r="1.1" fill="var(--bg-surface)" /><circle cx="15.5" cy="5" r="1.1" fill="var(--bg-surface)" /><circle cx="12.2" cy="12.2" r="1.1" fill="var(--bg-surface)" /></Svg>;
    case 'curve':
      return <Svg className={className}><path d="M4 15.5 Q5.5 5 16 5.5" /><circle cx="4" cy="15.5" r="1.1" fill="var(--bg-surface)" /><circle cx="16" cy="5.5" r="1.1" fill="var(--bg-surface)" /><circle cx="7.8" cy="7.8" r="1.1" fill="var(--bg-surface)" /></Svg>;
    case 'double-curve':
      return <Svg className={className}><path d="M4 15 C4 7, 16 13, 16 5" /><circle cx="4" cy="15" r="1.1" fill="var(--bg-surface)" /><circle cx="16" cy="5" r="1.1" fill="var(--bg-surface)" /><circle cx="7" cy="9.5" r="1" fill="var(--bg-surface)" /><circle cx="13" cy="10.5" r="1" fill="var(--bg-surface)" /></Svg>;
    case 'order-block':
      return <Svg className={className}><rect x="3.5" y="5" width="13" height="10" rx="0.8" fill="currentColor" fillOpacity="0.16" /><line x1="3.5" y1="10" x2="16.5" y2="10" strokeDasharray="2 2" /></Svg>;
    case 'fvg':
      return <Svg className={className}><rect x="3.5" y="5.5" width="13" height="9" rx="0.8" strokeDasharray="2.4 1.8" /><line x1="3.5" y1="10" x2="16.5" y2="10" strokeOpacity="0.55" /></Svg>;
    case 'long-position':
    case 'position-rr':
      return <Svg className={className}><line x1="4.5" y1="4.5" x2="16.5" y2="4.5" /><line x1="3" y1="11.5" x2="16.5" y2="11.5" /><line x1="4.5" y1="15.5" x2="16.5" y2="15.5" /><circle cx="3.5" cy="4.5" r="1.15" /><circle cx="3.5" cy="15.5" r="1.15" /><path d="M8.5 6.3v3.3h2.4" strokeWidth="1.2" /></Svg>;
    case 'short-position':
      return <Svg className={className}><line x1="4.5" y1="4.5" x2="16.5" y2="4.5" /><line x1="3" y1="8.5" x2="16.5" y2="8.5" /><line x1="4.5" y1="15.5" x2="16.5" y2="15.5" /><circle cx="3.5" cy="4.5" r="1.15" /><circle cx="3.5" cy="15.5" r="1.15" /><path d="M11 10.6c-.8-.3-2.2-.2-2.2.6 0 .8 2.2.6 2.2 1.5 0 .8-1.4 1-2.3.6" strokeWidth="1.15" /></Svg>;
    case 'price-range':
      return <Svg className={className}><line x1="4" y1="4" x2="16" y2="4" /><line x1="4" y1="16" x2="16" y2="16" /><line x1="10" y1="5.2" x2="10" y2="14.8" /><path d="M7.5 7.5L10 5l2.5 2.5" /><circle cx="5" cy="16" r="1.15" /></Svg>;
    case 'date-range':
      return <Svg className={className}><line x1="4" y1="4" x2="4" y2="16" /><line x1="16" y1="4" x2="16" y2="16" /><line x1="5.2" y1="10" x2="14.8" y2="10" /><path d="M12.5 7.5L15 10l-2.5 2.5" /><circle cx="4" cy="15" r="1.15" /></Svg>;
    case 'date-price-range':
      return <Svg className={className}><rect x="4" y="4" width="12" height="12" rx="0.8" /><line x1="10" y1="6" x2="10" y2="14" /><line x1="6" y1="10" x2="14" y2="10" /><path d="M8.2 7.8L10 6l1.8 1.8M12.2 8.2L14 10l-1.8 1.8" strokeWidth="1.1" /><circle cx="4" cy="16" r="1.15" /></Svg>;
    case 'brush':
      return <Svg className={className}><path d="M14.8 3.8l1.4 1.4-6.8 6.8-2.4.8.8-2.4 7-6.6z" /><path d="M6.8 12.8c-1.8.2-2.4 1.6-3.3 2.7 1.7.4 3.6.1 4.2-1.2" /></Svg>;
    case 'highlighter':
      return <Svg className={className}><path d="M12.5 3.5l4 4-6.8 6.8-4-4 6.8-6.8z" /><path d="M5.7 10.3L4 14l2 2 3.7-1.7" /><line x1="3" y1="17" x2="11" y2="17" strokeOpacity="0.6" /></Svg>;
    case 'text':
      return <Svg className={className}><path d="M4.5 5.5V4h11v1.5M10 4v12M7.5 16h5" /></Svg>;
    case 'callout':
      return <Svg className={className}><rect x="5" y="3.5" width="11.5" height="8" rx="1.4" /><path d="M8.5 11.5L4 16.5l1.5-5" /></Svg>;
    case 'emoji':
      return (
        <Svg className={className}>
          <circle cx="10" cy="10" r="6.8" />
          <circle cx="7.7" cy="8.5" r="0.85" fill="currentColor" stroke="none" />
          <circle cx="12.3" cy="8.5" r="0.85" fill="currentColor" stroke="none" />
          <path d="M7.1 12.1c.75 1.15 1.8 1.65 2.9 1.65s2.15-.5 2.9-1.65" />
        </Svg>
      );
    case 'measure':
      return <Svg className={className}><path d="M4.2 12.8l8.6-8.6 3 3-8.6 8.6-3-3z" /><path d="M8.5 8.5l1.3 1.3M10.8 6.2l1.3 1.3M6.2 10.8l1.3 1.3" /></Svg>;
    default:
      return null;
  }
}

export function StayInDrawingIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M11.8 3.2l2.5 2.5-7.2 7.2-3 .7.7-3 7-7.4z" />
      <rect x="11.8" y="12.2" width="5.2" height="4.2" rx="0.7" />
      <path d="M13.1 12.2v-1.1a1.3 1.3 0 0 1 2.6 0v1.1" />
    </Svg>
  );
}
