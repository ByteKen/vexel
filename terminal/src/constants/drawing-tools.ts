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
    title: 'Fibonacci',
    defaultTool: 'fib',
    items: [
      { id: 'fib', label: 'Fib retracement', shortcut: 'Alt+F', section: 'FIBONACCI' },
    ],
  },
  {
    id: 'forecast',
    title: 'Forecasting & Measurement',
    defaultTool: 'long-position',
    items: [
      { id: 'long-position', label: 'Long position', shortcut: 'Alt+L', section: 'FORECASTING' },
      { id: 'short-position', label: 'Short position', shortcut: 'Alt+S', section: 'FORECASTING' },
      { id: 'price-range', label: 'Price range', section: 'MEASURERS' },
      { id: 'date-range', label: 'Date range', section: 'MEASURERS' },
      { id: 'date-price-range', label: 'Date and price range', section: 'MEASURERS' },
    ],
  },
  {
    id: 'shapes',
    title: 'Geometric Shapes',
    defaultTool: 'rectangle',
    items: [
      { id: 'rectangle', label: 'Rectangle', shortcut: 'Alt+R', section: 'SHAPES' },
      { id: 'arrow', label: 'Arrow', section: 'SHAPES' },
      { id: 'order-block', label: 'Order block zone', section: 'SMC PRESETS' },
      { id: 'fvg', label: 'Fair value gap', shortcut: 'Alt+G', section: 'SMC PRESETS' },
    ],
  },
  {
    id: 'brushes',
    title: 'Brushes',
    defaultTool: 'brush',
    items: [
      { id: 'brush', label: 'Brush', shortcut: 'Alt+B', section: 'BRUSHES' },
      { id: 'highlighter', label: 'Highlighter', section: 'BRUSHES' },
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
