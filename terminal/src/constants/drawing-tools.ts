import type { DrawingToolId } from '@/lib/market/market.types';

export interface ToolCatalogItem {
  id: DrawingToolId;
  label: string;
  shortcut?: string;
  section: string;
}

export interface ToolRailGroup {
  id: string;
  title: string;
  defaultTool: DrawingToolId;
  items: ToolCatalogItem[];
}

export const TOOL_RAIL_GROUPS: ToolRailGroup[] = [
  {
    id: 'lines',
    title: 'Lines',
    defaultTool: 'trendline',
    items: [
      { id: 'trendline', label: 'Trend line', shortcut: 'Alt+T', section: 'LINES' },
      { id: 'ray', label: 'Ray', section: 'LINES' },
      { id: 'extended-line', label: 'Extended line', section: 'LINES' },
      { id: 'horizontal', label: 'Horizontal line', shortcut: 'Alt+H', section: 'LINES' },
      { id: 'horizontal-ray', label: 'Horizontal ray', shortcut: 'Alt+J', section: 'LINES' },
      { id: 'vertical', label: 'Vertical line', shortcut: 'Alt+V', section: 'LINES' },
      { id: 'cross-line', label: 'Cross line', shortcut: 'Alt+C', section: 'LINES' },
      { id: 'parallel-channel', label: 'Parallel channel', section: 'CHANNELS' },
    ],
  },
  {
    id: 'fib',
    title: 'Fibonacci & Gann',
    defaultTool: 'fib',
    items: [
      { id: 'fib', label: 'Fib retracement', shortcut: 'Alt+F', section: 'FIBONACCI' },
      { id: 'fib-extension', label: 'Trend-based fib extension', section: 'FIBONACCI' },
      { id: 'fib-channel', label: 'Fib channel', section: 'FIBONACCI' },
      { id: 'fib-time-zone', label: 'Fib time zone', section: 'FIBONACCI' },
      { id: 'fib-speed-fan', label: 'Fib speed resistance fan', section: 'FIBONACCI' },
      { id: 'fib-trend-time', label: 'Trend-based fib time', section: 'FIBONACCI' },
      { id: 'fib-circles', label: 'Fib circles', section: 'FIBONACCI' },
      { id: 'fib-spiral', label: 'Fib spiral', section: 'FIBONACCI' },
      { id: 'fib-arcs', label: 'Fib speed resistance arcs', section: 'FIBONACCI' },
      { id: 'fib-wedge', label: 'Fib wedge', section: 'FIBONACCI' },
      { id: 'pitchfan', label: 'Pitchfan', section: 'FIBONACCI' },
      { id: 'gann-box', label: 'Gann box', section: 'GANN' },
      { id: 'gann-square-fixed', label: 'Gann square fixed', section: 'GANN' },
      { id: 'gann-square', label: 'Gann square', section: 'GANN' },
      { id: 'gann-fan', label: 'Gann fan', section: 'GANN' },
    ],
  },
  {
    id: 'forecast',
    title: 'Forecasting, Volume & Measurement',
    defaultTool: 'long-position',
    items: [
      { id: 'long-position', label: 'Long position', shortcut: 'Alt+L', section: 'FORECASTING' },
      { id: 'short-position', label: 'Short position', shortcut: 'Alt+S', section: 'FORECASTING' },
      { id: 'forecast', label: 'Position forecast', section: 'FORECASTING' },
      { id: 'bars-pattern', label: 'Bars pattern', section: 'FORECASTING' },
      { id: 'ghost-feed', label: 'Ghost feed', section: 'FORECASTING' },
      { id: 'sector', label: 'Sector', section: 'FORECASTING' },
      { id: 'anchored-vwap', label: 'Anchored VWAP', section: 'VOLUME-BASED' },
      { id: 'frvp', label: 'Fixed range volume profile', section: 'VOLUME-BASED' },
      { id: 'anchored-vp', label: 'Anchored volume profile', section: 'VOLUME-BASED' },
      { id: 'price-range', label: 'Price range', section: 'MEASURERS' },
      { id: 'date-range', label: 'Date range', section: 'MEASURERS' },
      { id: 'date-price-range', label: 'Date and price range', section: 'MEASURERS' },
    ],
  },
  {
    id: 'shapes',
    title: 'Brushes, Arrows & Shapes',
    defaultTool: 'brush',
    items: [
      { id: 'brush', label: 'Brush', shortcut: 'Alt+B', section: 'BRUSHES' },
      { id: 'highlighter', label: 'Highlighter', section: 'BRUSHES' },
      { id: 'arrow-marker', label: 'Arrow marker', section: 'ARROWS' },
      { id: 'arrow', label: 'Arrow', section: 'ARROWS' },
      { id: 'arrow-mark-up', label: 'Arrow mark up', section: 'ARROWS' },
      { id: 'arrow-mark-down', label: 'Arrow mark down', section: 'ARROWS' },
      { id: 'rectangle', label: 'Rectangle', shortcut: 'Alt+R', section: 'SHAPES' },
      { id: 'rotated-rectangle', label: 'Rotated rectangle', section: 'SHAPES' },
      { id: 'path', label: 'Path', section: 'SHAPES' },
      { id: 'circle', label: 'Circle', section: 'SHAPES' },
      { id: 'ellipse', label: 'Ellipse', section: 'SHAPES' },
      { id: 'polyline', label: 'Polyline', section: 'SHAPES' },
      { id: 'triangle', label: 'Triangle', section: 'SHAPES' },
      { id: 'arc', label: 'Arc', section: 'SHAPES' },
      { id: 'curve', label: 'Curve', section: 'SHAPES' },
      { id: 'double-curve', label: 'Double curve', section: 'SHAPES' },
      { id: 'order-block', label: 'Order block zone', section: 'SMC ZONES' },
      { id: 'fvg', label: 'Fair value gap', shortcut: 'Alt+G', section: 'SMC ZONES' },
    ],
  },
  {
    id: 'text',
    title: 'Annotation',
    defaultTool: 'text',
    items: [
      { id: 'text', label: 'Text', shortcut: 'Alt+N', section: 'ANNOTATION' },
      { id: 'callout', label: 'Callout', section: 'ANNOTATION' },
    ],
  },
];

const EXTRA_TOOLS: ToolCatalogItem[] = [
  { id: 'crosshair', label: 'Crosshair', shortcut: 'Esc', section: 'CURSOR' },
  { id: 'emoji', label: 'Emoji', section: 'ANNOTATION' },
  { id: 'measure', label: 'Measure', shortcut: 'Shift', section: 'UTILITY' },
  { id: 'position-rr', label: 'Long position', shortcut: 'Alt+L', section: 'FORECASTING' },
];

export const ALL_TOOL_ITEMS = Object.fromEntries(
  [...EXTRA_TOOLS, ...TOOL_RAIL_GROUPS.flatMap((g) => g.items)].map((item) => [item.id, item]),
) as Record<DrawingToolId, ToolCatalogItem>;

export const DEFAULT_FAVORITE_TOOLS: DrawingToolId[] = [
  'horizontal',
  'horizontal-ray',
  'long-position',
  'short-position',
  'fib',
  'trendline',
  'rectangle',
  'measure',
];
