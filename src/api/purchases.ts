import { apiClient } from './client';
import type { AxiosResponse } from 'axios';
import type { ApiPagination } from './client';

export type { ApiPagination };

/* ─── Types ─────────────────────────────────────────── */

export interface PurchaseItem {
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  purchasePrice: number;
  mrp: number;
  gstRate: number;
}

export interface Purchase {
  id: string;
  billNumber: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  subtotal: number;
  gstTotal: number;
  grandTotal: number;
  amountPaid: number;
  paymentStatus: string;
  status: string;
  createdAt: string;
}

/** Supabase `purchase_items` row + optional `medicines` join from GET /purchases/:id */
export interface PurchaseLineItemRow {
  medicine_id: string;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  purchase_price: number;
  mrp: number;
  gst_rate: number;
  medicines?: { name?: string | null; generic_name?: string | null } | null;
}

/**
 * GET /purchases/:id — Supabase row + `purchase_items`, optional `suppliers` join.
 * Numeric fields may be strings from Postgres; camelCase duplicates appear in some mocks.
 */
export interface PurchaseDetail {
  id: string;
  paid_amount?: number | string | null;
  net_amount?: number | string | null;
  gst_amount?: number | string | null;
  subtotal?: number | string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  payment_status?: string | null;
  created_at?: string | null;
  supplier_id?: string | null;
  purchase_items?: PurchaseLineItemRow[];
  suppliers?: { name?: string | null } | null;
  /** Legacy / list-view camelCase */
  billNumber?: string;
  supplierName?: string;
  supplierId?: string;
  items?: PurchaseItem[];
  gstTotal?: number | string | null;
  grandTotal?: number | string | null;
  amountPaid?: number | string | null;
  paymentStatus?: string | null;
  createdAt?: string | null;
}

export interface PaginatedPurchases {
  data: Purchase[];
  pagination: ApiPagination;
}

interface PurchaseParams {
  page?: number;
  limit?: number;
  supplier_id?: string;
  status?: string;
}

/** Matches `createPurchaseSchema` (`Medical POS Backend`). */
export interface CreatePurchaseItemBody {
  medicine_id: string;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  purchase_price: number;
  mrp: number;
  gst_rate: number;
  free_quantity?:number;pack_unit?:string;
  discount?: number;
}

export interface CreatePurchaseBody {
  invoice_import?: {request_id:string;source_filename:string;source_sha256:string;source_format:'csv'|'xlsx'|'pdf'|'image'};
  reorder_order_id?: string;
  reorder_receipt_id?: string;
  supplier_id?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  bill_image_url?: string | null;
  notes?: string | null;
  items: CreatePurchaseItemBody[];
}

/** One line from the Record Purchase screen before mapping to API. */
export interface PurchaseFormLineInput {
  free?:number;discount?:number;pack?:string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  purchasePrice: number;
  mrp: number;
  gstRate: number;
}

/** Backend requires `YYYY-MM-DD`. Accepts full date or `YYYY-MM` (→ first of month). */
export function normalizeExpiryDateForApi(input: string): string | null {
  const t = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    const d = new Date(t + 'T12:00:00Z');
    return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === t ? t : null;
  }
  if (/^\d{4}-\d{2}$/.test(t)) return normalizeExpiryDateForApi(`${t}-01`);
  const m = t.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return normalizeExpiryDateForApi(`${m[2]}-${m[1].padStart(2, '0')}-01`);
  return null;
}

function checkedGstRate(rate: number) {
  if (![0, 5, 12, 18, 28].includes(rate)) throw Error('Select a supported GST rate.');
  return rate;
}

/**
 * Builds POST `/purchases` JSON. Throws `Error` with a clear message if validation fails.
 */
export function buildCreatePurchaseBody(params: {
  supplierId?: string | null;
  invoiceNumber: string;
  invoiceDate?: string | null;
  notes?: string | null;
  items: PurchaseFormLineInput[];
}): CreatePurchaseBody {
  const supplierRaw = params.supplierId?.trim();
  const supplier_id = supplierRaw || null;

  const items: CreatePurchaseItemBody[] = params.items.map((line, idx) => {
    const mid = line.medicineId.trim();
    if (!mid) {
      throw new Error(`Line ${idx + 1}: choose a medicine from inventory.`);
    }
    const expiry = normalizeExpiryDateForApi(line.expiryDate);
    if (!expiry) {
      throw new Error(`Line ${idx + 1}: expiry must be YYYY-MM-DD, YYYY-MM, or MM/YYYY.`);
    }
    if (!line.batchNumber.trim()) throw Error('Enter a batch number for line ' + (idx + 1) + '.');
    const qty = Number(line.quantity);
    const pp = Number(line.purchasePrice);
    const mrp = Number(line.mrp);
    if (
      !Number.isInteger(qty) ||
      ![pp, mrp].every(Number.isFinite) ||
      !(qty > 0) ||
      !(pp > 0) ||
      !(mrp > 0)
    ) {
      throw new Error(`Line ${idx + 1}: quantity, purchase price, and MRP must be positive numbers.`);
    }
    return {
      medicine_id: mid,
      batch_number: line.batchNumber.trim(),
      expiry_date: expiry,
      quantity: qty,
      purchase_price: pp,
      mrp,
      gst_rate: checkedGstRate(Number(line.gstRate)),
      discount: Number(line.discount||0),
      ...(line.free!==undefined?{free_quantity:line.free}:{}),
      ...(line.pack?{pack_unit:line.pack}:{}),
    };
  });

  const invoice_number = params.invoiceNumber.trim() || null;

  let invoice_date: string | undefined;
  if (params.invoiceDate?.trim()) {
    const parsed = normalizeExpiryDateForApi(params.invoiceDate.trim());
    if (!parsed) throw new Error('Invoice date must be YYYY-MM-DD, YYYY-MM, or MM/YYYY.');
    invoice_date = parsed;
  }

  const body: CreatePurchaseBody = {
    supplier_id,
    invoice_number,
    items,
    notes: params.notes?.trim() || null,
  };
  if (invoice_date !== undefined) body.invoice_date = invoice_date;
  return body;
}

/** Matches Medical POS Backend updatePaymentSchema (purchase.schema.ts). */
export interface UpdatePaymentBody {
  paid_amount: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
}

/** Parsed bill shape from backend Claude extraction (nested under response `data`). */
interface BillScanResult {
  supplierName: string;
  invoiceDate: string;
  billNumber: string;
  items: Array<{
    name: string;
    gstRate: number;
    batchNumber: string;
    expiryDate: string;
    quantity: number;
    purchasePrice: number;
    mrp: number;
  }>;
  total: number;
}

/* ─── Helpers ───────────────────────────────────────── */

function extract<T>(res: AxiosResponse<{ data: T }>): T {
  return res.data.data;
}

function toNum(v: unknown): number {
  if (v == null) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Map a purchase header from the API (GET list or single row) to UI `Purchase`.
 * Backend uses snake_case (`invoice_number`, `net_amount`, nested `suppliers`).
 */
export function normalizePurchaseRow(raw: Record<string, unknown>): Purchase {
  const paymentStatus = String(raw.payment_status ?? '');
  return {
    id: String(raw.id ?? raw._local_id ?? ''),
    billNumber: String(raw.invoice_number ?? ''),
    supplierId: String(raw.supplier_id ?? ''),
    supplierName: String(raw.supplier_name ?? ''),
    items: [],
    subtotal: toNum(raw.subtotal),
    gstTotal: toNum(raw.gst_amount),
    grandTotal: toNum(raw.net_amount),
    amountPaid: toNum(raw.paid_amount),
    paymentStatus,
    status: paymentStatus || String(raw.status ?? ''),
    createdAt: String(raw.created_at ?? raw._updated_at ?? ''),
  };
}

/* ─── API ───────────────────────────────────────────── */

export const purchasesApi = {
  getPurchases: async (params?: PurchaseParams): Promise<PaginatedPurchases> => {
    const res = await apiClient.get('/purchases', { params });
    const raw = res.data;
    return {
      data: (raw.data ?? []).map((r: Record<string, unknown>) => normalizePurchaseRow(r)),
      pagination: raw.pagination ?? { page: 1, limit: 20, total: 0, totalPages: 0 },
    };
  },

  getPurchase: async (id: string): Promise<PurchaseDetail> => {
    const res = await apiClient.get(`/purchases/${id}`);
    return res.data.data ?? res.data;
  },

  createPurchase: async (_body: CreatePurchaseBody): Promise<Purchase> => {
    return normalizePurchaseRow((await apiClient.post('/purchases', _body)).data.data);
  },

  updatePayment: async (_id: string, _body: UpdatePaymentBody): Promise<PurchaseDetail> => {
    return (await apiClient.patch('/purchases/' + _id + '/payment', _body)).data.data;
  },

  scanBill: async (imageBase64: string, mimeType: string): Promise<BillScanResult> => {
    const res = await apiClient.post<{ data: Record<string, any> }>('/purchases/bill-scan', {
      imageBase64,
      mimeType,
    });
    return parseScannedBill(extract(res));
  },
} as const;

export function parseScannedBill(payload: Record<string, any>): BillScanResult {
  const scan = payload.extracted ?? payload;
  const items = scan.items ?? scan.line_items ?? scan.lineItems;
  if (!Array.isArray(items) || !items.length)
    throw new Error('No bill items recognized. Try a clearer photo.');
  return {
    supplierName: scan.supplierName ?? scan.supplier_name ?? '',
    invoiceDate: scan.invoice_date ?? scan.invoiceDate ?? '',
    billNumber: scan.invoice_number ?? scan.invoiceNumber ?? scan.billNumber ?? '',
    total: toNum(scan.total),
    items: items.map((i) => ({
      name: i.name ?? i.medicine_name ?? i.medicineName ?? '',
      batchNumber: String(i.batch_number ?? i.batchNumber ?? ''),
      expiryDate: i.expiry_date ?? i.expiryDate ?? '',
      quantity: toNum(i.quantity),
      purchasePrice: toNum(i.purchase_price ?? i.purchasePrice),
      mrp: toNum(i.mrp ?? i.MRP),
      gstRate: toNum(i.gst_rate ?? i.gstRate),
    })),
  };
}
