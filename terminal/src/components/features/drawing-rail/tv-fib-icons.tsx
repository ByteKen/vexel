import type { DrawingToolId } from '@/lib/market/market.types';

function FibSvg({ className = 'h-[16px] w-[16px]', children }: { className?: string; children: React.ReactNode }) {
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

export function renderFibGannIcon(id: DrawingToolId, className?: string): React.ReactNode | null {
  switch (id) {
    case 'fib':
      return <FibSvg className={className}><line x1="3" y1="4.5" x2="14.5" y2="4.5" /><circle cx="16" cy="4.5" r="1.25" /><line x1="3" y1="8.2" x2="17" y2="8.2" strokeOpacity="0.7" /><line x1="3" y1="11.8" x2="17" y2="11.8" strokeOpacity="0.7" /><line x1="5.5" y1="15.5" x2="17" y2="15.5" /><circle cx="4" cy="15.5" r="1.25" /></FibSvg>;
    case 'fib-extension':
      return <FibSvg className={className}><path d="M4 9.5L12 4.5" strokeDasharray="1.8 1.6" /><line x1="4" y1="12" x2="16.5" y2="12" /><line x1="4" y1="15.5" x2="16.5" y2="15.5" /><line x1="4" y1="8.8" x2="14.5" y2="8.8" strokeOpacity="0.6" /><circle cx="4" cy="12" r="1.1" fill="var(--bg-surface)" /><circle cx="12" cy="4.5" r="1.1" fill="var(--bg-surface)" /><circle cx="6.5" cy="15.5" r="1.1" fill="var(--bg-surface)" /></FibSvg>;
    case 'fib-channel':
      return <FibSvg className={className}><line x1="3" y1="11" x2="14.5" y2="4" /><line x1="4.5" y1="13.5" x2="16" y2="6.5" strokeOpacity="0.7" /><line x1="6" y1="16" x2="17.5" y2="9" /><circle cx="4.2" cy="10.2" r="1.05" fill="var(--bg-surface)" /><circle cx="14.5" cy="4" r="1.05" fill="var(--bg-surface)" /><circle cx="6" cy="16" r="1.05" fill="var(--bg-surface)" /></FibSvg>;
    case 'fib-time-zone':
      return <FibSvg className={className}><line x1="4" y1="3.5" x2="4" y2="16.5" /><line x1="7" y1="3.5" x2="7" y2="16.5" strokeOpacity="0.75" /><line x1="11" y1="3.5" x2="11" y2="16.5" strokeOpacity="0.75" /><line x1="16" y1="3.5" x2="16" y2="16.5" /><line x1="4" y1="7" x2="11" y2="13.5" strokeDasharray="1.6 1.5" /><circle cx="4" cy="7" r="1.1" fill="var(--bg-surface)" /><circle cx="11" cy="13.5" r="1.1" fill="var(--bg-surface)" /></FibSvg>;
    case 'fib-speed-fan':
      return <FibSvg className={className}><path d="M4 16V4M4 16H16" /><line x1="4" y1="16" x2="16" y2="4" /><line x1="4" y1="16" x2="16" y2="9.5" strokeOpacity="0.75" /><line x1="4" y1="16" x2="10.5" y2="4" strokeOpacity="0.75" /><path d="M4 9.5H13.5V16" strokeOpacity="0.45" /><circle cx="4" cy="16" r="1.1" fill="var(--bg-surface)" /><circle cx="16" cy="4" r="1.1" fill="var(--bg-surface)" /></FibSvg>;
    case 'fib-trend-time':
      return <FibSvg className={className}><line x1="3.5" y1="3.5" x2="3.5" y2="11" /><line x1="11" y1="3.5" x2="11" y2="16.5" /><line x1="14" y1="3.5" x2="14" y2="16.5" strokeOpacity="0.75" /><line x1="16.8" y1="3.5" x2="16.8" y2="16.5" strokeOpacity="0.6" /><polyline points="3.5,8.5 7,14.5 11,11" strokeOpacity="0.85" /><circle cx="7" cy="14.5" r="1.05" fill="var(--bg-surface)" /><circle cx="11" cy="11" r="1.05" fill="var(--bg-surface)" /></FibSvg>;
    case 'fib-circles':
      return <FibSvg className={className}><circle cx="10" cy="10" r="6.5" /><circle cx="10" cy="10" r="4.1" strokeOpacity="0.8" /><circle cx="10" cy="10" r="1.8" strokeOpacity="0.65" /><circle cx="10" cy="10" r="0.8" fill="currentColor" stroke="none" /></FibSvg>;
    case 'fib-spiral':
      return <FibSvg className={className}><path d="M10.5 10.5a1 1 0 1 1-1.6-.8 2.2 2.2 0 0 1 3.1 1.6 3.7 3.7 0 0 1-4.8 3.2 5.3 5.3 0 0 1-3.1-6.5 6.4 6.4 0 0 1 7.6-4.1" /><circle cx="10" cy="10" r="0.9" fill="currentColor" stroke="none" /></FibSvg>;
    case 'fib-arcs':
      return <FibSvg className={className}><path d="M3 8a7 7 0 0 0 14 0" /><path d="M5.5 8a4.5 4.5 0 0 0 9 0" strokeOpacity="0.8" /><path d="M8 8a2 2 0 0 0 4 0" strokeOpacity="0.65" /><circle cx="10" cy="8" r="1" fill="currentColor" stroke="none" /></FibSvg>;
    case 'fib-wedge':
      return <FibSvg className={className}><line x1="4.5" y1="15.5" x2="4.5" y2="4.5" /><line x1="4.5" y1="15.5" x2="15.5" y2="15.5" /><path d="M4.5 7.2a8.3 8.3 0 0 1 8.3 8.3" /><path d="M4.5 10.4a5.1 5.1 0 0 1 5.1 5.1" strokeOpacity="0.75" /><circle cx="4.5" cy="15.5" r="1.1" fill="var(--bg-surface)" /><circle cx="4.5" cy="4.5" r="1.1" fill="var(--bg-surface)" /><circle cx="15.5" cy="15.5" r="1.1" fill="var(--bg-surface)" /></FibSvg>;
    case 'pitchfan':
      return <FibSvg className={className}><line x1="4" y1="16" x2="16" y2="4" /><line x1="4" y1="16" x2="10" y2="3.5" strokeOpacity="0.75" /><line x1="4" y1="16" x2="16.5" y2="9.5" strokeOpacity="0.75" /><line x1="4" y1="16" x2="16.5" y2="13.5" strokeOpacity="0.5" /><line x1="7" y1="7" x2="13.5" y2="13.5" strokeDasharray="1.5 1.5" /><circle cx="4" cy="16" r="1.1" fill="var(--bg-surface)" /><circle cx="8" cy="8" r="1" fill="var(--bg-surface)" /><circle cx="12.5" cy="12.5" r="1" fill="var(--bg-surface)" /></FibSvg>;
    case 'gann-box':
      return <FibSvg className={className}><rect x="4" y="4" width="12" height="12" rx="0.5" /><line x1="8" y1="4" x2="8" y2="16" strokeOpacity="0.7" /><line x1="12" y1="4" x2="12" y2="16" strokeOpacity="0.7" /><line x1="4" y1="8" x2="16" y2="8" strokeOpacity="0.7" /><line x1="4" y1="12" x2="16" y2="12" strokeOpacity="0.7" /><circle cx="4" cy="16" r="1.05" fill="var(--bg-surface)" /><circle cx="16" cy="4" r="1.05" fill="var(--bg-surface)" /></FibSvg>;
    case 'gann-square-fixed':
      return <FibSvg className={className}><rect x="4" y="4" width="12" height="12" rx="0.5" /><line x1="4" y1="16" x2="16" y2="4" strokeOpacity="0.8" /><line x1="4" y1="4" x2="16" y2="16" strokeOpacity="0.6" /><line x1="4" y1="16" x2="10" y2="4" strokeOpacity="0.55" /><line x1="4" y1="16" x2="16" y2="10" strokeOpacity="0.55" /><path d="M4 10L10 4L16 10L10 16Z" strokeOpacity="0.5" /></FibSvg>;
    case 'gann-square':
      return <FibSvg className={className}><rect x="4" y="4" width="12" height="12" rx="0.5" /><line x1="4" y1="16" x2="16" y2="4" /><line x1="4" y1="10" x2="16" y2="10" strokeOpacity="0.6" /><line x1="10" y1="4" x2="10" y2="16" strokeOpacity="0.6" /><path d="M4 16a12 12 0 0 1 12-12" strokeOpacity="0.55" /><circle cx="4" cy="16" r="1.05" fill="var(--bg-surface)" /><circle cx="16" cy="4" r="1.05" fill="var(--bg-surface)" /></FibSvg>;
    case 'gann-fan':
      return <FibSvg className={className}><line x1="4" y1="16" x2="7.5" y2="3.5" strokeOpacity="0.65" /><line x1="4" y1="16" x2="11.5" y2="3.5" strokeOpacity="0.8" /><line x1="4" y1="16" x2="16" y2="4" /><line x1="4" y1="16" x2="16.5" y2="8.5" strokeOpacity="0.8" /><line x1="4" y1="16" x2="16.5" y2="13" strokeOpacity="0.65" /><circle cx="4" cy="16" r="1.15" fill="var(--bg-surface)" /><circle cx="16" cy="4" r="1.1" fill="var(--bg-surface)" /></FibSvg>;
    default:
      return null;
  }
}
