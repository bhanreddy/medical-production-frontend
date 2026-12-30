import { create } from 'zustand';

/* ─── Types ─────────────────────────────────────────── */

interface Product {
  id: string;
  name: string;
  genericName: string;
  manufacturer: string;
  schedule: string;
  prescriptionRequired?: boolean;
}

export interface SellableBatchOption {
  id: string;
  batchNumber: string;
  expiry: string;
  maxQty: number;
  mrp: number;
  salesRate?: number;
  purchasePrice?: number | null;
  packSize?: number;
  retailRate?: number | null;
  wholesaleRate?: number | null;
  wholesale?: number | null;
}

export interface CartItem {
  product: Product;
  lineId?: string;
  batchId: string;
  allocation?: { visit_prescription_line_id: string; prescription_item_id: string; expected_revision: number };
  cartKey?: string;
  batchNumber?: string;
  expiry?: string;
  qty: number;
  freeQty?: number;
  unitType?: 'BASE' | 'STRIP' | 'BOX';
  packSize?: number;
  stripsPerBox?: number;
  customUnitPrice?: number | null;
  customRatePaise?: number | null;
  retailRate?: number | null;
  wholesaleRate?: number | null;
  wholesalePrice?: number | null;
  purchasePrice?: number | null;
  mrp: number;
  discountPct: number;
  gstRate: number;
  maxQty: number;
  batches?: SellableBatchOption[];
}

export function allocateMedicineAcrossBatches({
  batches,
  requestedQty,
  preferredBatchId,
}: {
  batches: SellableBatchOption[];
  requestedQty: number;
  preferredBatchId?: string | null;
}) {
  if (!Number.isInteger(requestedQty) || requestedQty < 1) {
    throw new Error('Quantity must be a positive whole number.');
  }
  const eligible = batches
    .filter((b) => Number(b.maxQty) > 0)
    .sort((a, b) => String(a.expiry || '').localeCompare(String(b.expiry || '')));
  const ordered = preferredBatchId
    ? [
        ...eligible.filter((b) => b.id === preferredBatchId),
        ...eligible.filter((b) => b.id !== preferredBatchId),
      ]
    : eligible;
  const totalAvailable = ordered.reduce((sum, b) => sum + Number(b.maxQty || 0), 0);
  if (totalAvailable < requestedQty) {
    throw new Error(
      totalAvailable === 0
        ? 'No sellable stock available.'
        : `Only ${totalAvailable} unit${totalAvailable === 1 ? '' : 's'} available across ${ordered.length} batch${ordered.length === 1 ? '' : 'es'}.`,
    );
  }
  let remaining = requestedQty;
  const allocations: Array<SellableBatchOption & { qty: number }> = [];
  for (const batch of ordered) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, Number(batch.maxQty));
    if (take <= 0) continue;
    allocations.push({ ...batch, qty: take });
    remaining -= take;
  }
  return { allocations, totalAvailable };
}

export type PaymentMode = 'cash' | 'upi' | 'card' | 'credit';

interface CartState {
  checkout: { body: string; key: string } | null;
  items: CartItem[];
  customerId: string | null;
  discountPct: number;
  paymentMode: PaymentMode;
}

interface CartActions {
  addItem: (item: CartItem) => void;
  removeItem: (batchId: string) => void;
  updateQty: (batchId: string, qty: number) => void;
  setItems: (items: CartItem[]) => void;
  setCustomer: (customerId: string | null) => void;
  setDiscount: (pct: number) => void;
  setPaymentMode: (mode: PaymentMode) => void;
  clearCart: () => void;
  checkoutKey: (payload: unknown, generate: () => string) => string;
  getSubtotal: () => number;
  getDiscountAmount: () => number;
  getTotal: () => number;
  getGstTotal: () => number;
  getItemCount: () => number;
}

type CartStore = CartState & CartActions;

/* ─── Helpers ───────────────────────────────────────── */

function calcLineTotal(item: CartItem): number {
  const unitPrice = item.customUnitPrice != null ? item.customUnitPrice : item.mrp;
  const base = unitPrice * item.qty;
  const afterDiscount = base * (1 - item.discountPct / 100);
  return afterDiscount;
}

function calcLineGst(item: CartItem): number {
  const lineTotal = calcLineTotal(item);
  // GST is inclusive in MRP for pharma — extract taxable value
  const taxableValue = lineTotal / (1 + item.gstRate / 100);
  return lineTotal - taxableValue;
}

/* ─── Store ─────────────────────────────────────────── */

const initialState: CartState = {
  checkout: null,
  items: [],
  customerId: null,
  discountPct: 0,
  paymentMode: 'cash',
};

export const createCartStore = () =>
  create<CartStore>((set, get) => ({
    ...initialState,
    checkoutKey: (payload, generate) => {
      const body = JSON.stringify(payload);
      const current = get().checkout;
      if (current?.body === body) return current.key;
      const key = generate();
      set({ checkout: { body, key } });
      return key;
    },

    addItem: (item) =>
      set((state) => {
        const cappedQty = Math.min(item.qty, item.maxQty);
        const existing = state.items.find((i) => (i.cartKey ?? i.batchId) === (item.cartKey ?? item.batchId));
        if (existing) {
          return {
            items: state.items.map((i) =>
              (i.cartKey ?? i.batchId) === (item.cartKey ?? item.batchId)
                ? { ...i, qty: Math.min(i.qty + item.qty, i.maxQty) }
                : i,
            ),
          };
        }
        return { items: [...state.items, { ...item, qty: cappedQty }] };
      }),

    removeItem: (batchId) =>
      set((state) => ({
        items: state.items.filter((i) => (i.cartKey ?? i.batchId) !== batchId),
      })),

    updateQty: (batchId, qty) =>
      set((state) => ({
        items: state.items.map((i) =>
          (i.cartKey ?? i.batchId) === batchId ? { ...i, qty: Math.min(Math.max(0, qty), i.maxQty) } : i,
        ),
      })),

    setItems: (items) => set({ items }),

    setCustomer: (customerId) => set({ customerId }),

    setDiscount: (pct) => set({ discountPct: Math.min(100, Math.max(0, pct)) }),

    setPaymentMode: (mode) => set({ paymentMode: mode }),

    clearCart: () => {
      set(initialState);
      for (const listener of clearListeners) listener();
    },

    getSubtotal: () => {
      const { items } = get();
      return items.reduce((sum, item) => sum + calcLineTotal(item), 0);
    },

    getDiscountAmount: () => {
      const { items, discountPct } = get();
      const subtotal = items.reduce((sum, item) => sum + calcLineTotal(item), 0);
      return subtotal * (discountPct / 100);
    },

    getTotal: () => {
      const { items, discountPct } = get();
      const subtotal = items.reduce((sum, item) => sum + calcLineTotal(item), 0);
      return subtotal * (1 - discountPct / 100);
    },

    getGstTotal: () => {
      const { items } = get();
      return items.reduce((sum, item) => sum + calcLineGst(item), 0);
    },

    getItemCount: () => {
      return get().items.reduce((sum, item) => sum + item.qty, 0);
    },
  }));

const clearListeners = new Set<() => void>();
const tabCartStores = new Map<string, ReturnType<typeof createCartStore>>();

export const useCartStore = createCartStore();

export function getTabCartStore(tabId: string) {
  let store = tabCartStores.get(tabId);
  if (!store) {
    store = createCartStore();
    tabCartStores.set(tabId, store);
  }
  return store;
}

export function dropTabCartStore(tabId: string) {
  const store = tabCartStores.get(tabId);
  if (store) {
    store.setState(initialState);
    tabCartStores.delete(tabId);
  }
}

export function clearAllTabCartStores() {
  for (const store of tabCartStores.values()) {
    store.setState(initialState);
  }
  tabCartStores.clear();
}

clearListeners.add(() => {
  for (const store of tabCartStores.values()) {
    store.setState(initialState);
  }
  tabCartStores.clear();
});
