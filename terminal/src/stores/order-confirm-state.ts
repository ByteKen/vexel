import { create } from 'zustand';
import type { OrderSide, OrderType, SymbolCode } from '@/lib/market/market.types';

export interface PendingOrderConfirm {
  symbol: SymbolCode;
  side: OrderSide;
  orderType: OrderType;
  lots: number;
  entry: number;
  sl: number;
  tp: number;
  isReplay: boolean;
  source: 'ticket' | 'hotkey';
  onConfirm: () => void;
}

interface OrderConfirmStore {
  pending: PendingOrderConfirm | null;
  requestConfirm: (order: PendingOrderConfirm) => void;
  confirm: () => void;
  cancel: () => void;
}

export const useOrderConfirmStore = create<OrderConfirmStore>((set, get) => ({
  pending: null,
  requestConfirm: (pending) => set({ pending }),
  confirm: () => {
    const cur = get().pending;
    set({ pending: null });
    cur?.onConfirm();
  },
  cancel: () => set({ pending: null }),
}));
