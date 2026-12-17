import { apiClient } from './client';

/* ─── Types ─────────────────────────────────────────── */

export interface ShortbookItem {
  id: string;
  medicineName: string;
  genericName: string;
  requestedQty: number;
  isOrdered: boolean;
  addedAt: string;
  orderedAt: string | null;
}

/** Matches Medical POS Backend addToShortbookSchema (shortbook.schema.ts) — snake_case wire format. */
export interface AddToShortbookBody {
  medicine_id: string;
  reason?: 'low_stock' | 'expired' | 'manual';
  quantity_needed?: number;
  preferred_supplier_id?: string | null;
}

const normalize = (r: Record<string, any>) => ({
  id: String(r.id ?? ''),
  medicineName: String(r.medicines?.name ?? r.medicine_name ?? r.medicine_id ?? ''),
  genericName: String(r.generic_name ?? ''),
  requestedQty: Number(r.quantity_needed ?? 0),
  isOrdered: Boolean(r.is_ordered),
  addedAt: String(r.created_at ?? ''),
  orderedAt: r.ordered_at ? String(r.ordered_at) : null,
});
export const shortbookApi = {
  getShortbook: async (): Promise<ShortbookItem[]> => {
    const res = await apiClient.get('/shortbook');
    const raw = res.data.data ?? res.data;
    return (Array.isArray(raw) ? raw : []).map(normalize);
  },

  addToShortbook: async (_body: AddToShortbookBody): Promise<ShortbookItem> => {
    return normalize((await apiClient.post('/shortbook', _body)).data.data);
  },

  markOrdered: async (_id: string): Promise<ShortbookItem> => {
    return normalize((await apiClient.patch('/shortbook/' + _id + '/ordered')).data.data);
  },

  removeFromShortbook: async (_id: string): Promise<void> => {
    await apiClient.delete('/shortbook/' + _id);
  },
} as const;
