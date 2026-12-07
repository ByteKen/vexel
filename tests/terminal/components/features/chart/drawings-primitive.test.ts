import { describe, expect, it } from 'vitest';
import { VexelDrawingsPrimitive } from '@/components/features/chart/primitives/drawings-primitive';
import type { SymbolSpec } from '@/lib/market/market.types';

const SPEC: SymbolSpec = {
  code: 'XAUUSD',
  name: 'Gold',
  category: 'Metals',
  precision: 2,
  pipSize: 0.1,
  pipValuePerLot: 10,
  marginPerLot: 1000,
};

describe('VexelDrawingsPrimitive z-order layering', () => {
  it('renders the live price-axis badge on normal layer so crosshair and order/alert pills stay above it', () => {
    const primitive = new VexelDrawingsPrimitive({
      drawings: [],
      draft: null,
      visible: true,
      selectedId: null,
      hoveredId: null,
      snapHint: null,
      ghostOrders: [],
      spec: SPEC,
      stepSec: 300,
      getBars: () => [],
    });

    const axisViews = primitive.priceAxisPaneViews();
    expect(axisViews).toHaveLength(1);
    expect(axisViews[0]?.zOrder?.()).toBe('normal');
    expect(primitive.paneViews().map((v) => v.zOrder?.())).toEqual(['bottom', 'top']);
  });
});
