import { apiClient } from './client';
import type { ApiPagination } from './client';

export type { ApiPagination };

/* ─── Types ─────────────────────────────────────────── */

export interface SaleItem {
  saleItemId: string;
  returnableQuantity: number;
  refundablePaise?: number;
  batchNumber: string;
  medicineId: string;
  batchId: string;
  medicineName: string;
  quantity: number;
  mrp: number;
  discount: number;
  gstRate: number;
  total: number;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  customerId: string | null;
  customerName: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  gstTotal: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  isReturn: boolean;
  paymentMode: string;
  paymentStatus: string;
  createdAt: string;
}

export interface PaginatedSales {
  data: Sale[];
  pagination: ApiPagination;
}

interface SalesParams {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
  payment_status?: string;
  medicine_id?: string;
}

/** Matches Medical POS Backend createSaleSchema (sale.schema.ts) — wire format only (snake_case). */
export interface CreateSaleBody {
  price_includes_tax?: boolean;
  received_mode?: 'cash' | 'upi' | 'card';
  idempotency_key?: string;
  customer_id?: string | null;
  visit_prescription_id?:string;
  pricing_mode?: 'RETAIL' | 'WHOLESALE';
  allow_loss?: boolean;
  discount: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'credit';
  payment_status: 'paid' | 'partial' | 'credit';
  paid_amount: number;
  items: Array<{
    visit_prescription_line_id?:string;
    prescription_item_id?:string;
    expected_revision?:number;
    line_id?: string;
    pricing_mode?: 'RETAIL' | 'WHOLESALE';
    unit_type?: 'BASE' | 'STRIP' | 'BOX';
    unit_price?: number;
    strip_rate_paise?: number;
    free_quantity?: number;
    medicine_id: string;
    batch_id: string;
    quantity: number;
    mrp: number;
    discount_pct: number;
    gst_rate: number;
  }>;
}

interface CreateReturnBody {
  refundMode?: string;
  refundReference?: string;
  expectedPayout?: number;
  requestId?: string;
  saleId: string;
  items: Array<{
    saleItemId: string;
    quantity: number;
    reason: string;
    disposition?: string;
  }>;
}

interface InvoiceData {
  url: string;
  html: string;
}

const ALLOWED_GST_RATES = [0, 5, 12, 18, 28] as const;
type AllowedGstRate = (typeof ALLOWED_GST_RATES)[number];

/** The server rounds the gross and discount separately to the nearest paise. */
export function saleLinePaise(item: CreateSaleBody['items'][number]) {
  const gross = Math.round((item.quantity * item.mrp + Number.EPSILON) * 100);
  const discount = Math.round((((gross / 100) * (item.discount_pct ?? 0)) / 100 + Number.EPSILON) * 100);
  return gross - discount;
}
export function invoiceTotals(rows: Record<string, any>[]) {
  let billed = 0,
    received = 0,
    pending = 0;
  for (const r of rows) {
    const sign = r.is_return ? -1 : 1;
    const amount = Number(r.final_amount ?? r.net_amount ?? 0);
    const paid = Number(r.paid_amount ?? ((r.payment_status ?? 'paid') === 'paid' ? amount : 0));
    billed += sign * Math.abs(amount);
    received += sign * Math.abs(paid);
    if (!r.is_return) pending += Number(r.balance_due ?? Math.max(0, amount - paid));
  }
  return { billed, received, pending };
}
/** Build POST /sales body — mirrors web `BillingService.finalizeSale` + backend `createSaleSchema`. */
export function buildCreateSalePayload(body: CreateSaleBody): CreateSaleBody {
  let subtotal = 0;
  if (!body.items.length) throw Error('Add a medicine to the invoice.');
  const items = body.items.map((item) => {
    const { quantity: qty, mrp, discount_pct = 0, gst_rate } = item;
    if (
      !item.medicine_id ||
      !item.batch_id ||
      !Number.isInteger(qty) ||
      qty <= 0 ||
      !Number.isFinite(mrp) ||
      mrp <= 0 ||
      !Number.isFinite(discount_pct) ||
      discount_pct < 0 ||
      discount_pct > 100 ||
      !ALLOWED_GST_RATES.includes(gst_rate as AllowedGstRate)
    )
      throw Error('Invalid sale line');
    subtotal += saleLinePaise(item);
    return {
      ...(body.visit_prescription_id?{visit_prescription_line_id:item.visit_prescription_line_id,prescription_item_id:item.prescription_item_id,expected_revision:item.expected_revision}:{}),
      ...(item.line_id ? { line_id: item.line_id } : {}),
      ...(item.pricing_mode ? { pricing_mode: item.pricing_mode } : {}),
      ...(item.unit_type ? { unit_type: item.unit_type } : {}),
      ...(item.unit_price != null ? { unit_price: item.unit_price } : {}),
      ...(item.strip_rate_paise != null ? { strip_rate_paise: item.strip_rate_paise } : {}),
      ...(item.free_quantity ? { free_quantity: item.free_quantity } : {}),
      medicine_id: String(item.medicine_id),
      batch_id: String(item.batch_id),
      quantity: qty,
      mrp,
      discount_pct,
      gst_rate,
    };
  });

  const discount = Number(body.discount ?? 0);
  if (
    !Number.isFinite(discount) ||
    discount < 0 ||
    !Number.isFinite(body.paid_amount) ||
    body.paid_amount < 0
  )
    throw Error('Invalid payment or discount');
  const net_amount = Math.max(0, subtotal - Math.round(discount * 100)) / 100;

  let paid_amount = Number(body.paid_amount);
  let payment_status = body.payment_status;
  if (body.payment_mode === 'credit') {
    paid_amount = Math.min(net_amount, Math.max(0, Number(body.paid_amount) || 0));
    payment_status = 'credit';
  } else if (payment_status === 'paid') {
    paid_amount = net_amount;
  }

  return {
    ...(body.visit_prescription_id?{visit_prescription_id:body.visit_prescription_id}:{}),
    ...(body.pricing_mode ? { pricing_mode: body.pricing_mode } : {}),
    ...(body.allow_loss ? { allow_loss: true } : {}),
    price_includes_tax: true,
    ...(body.received_mode ? { received_mode: body.received_mode } : {}),
    ...(body.idempotency_key ? { idempotency_key: body.idempotency_key } : {}),
    customer_id: body.customer_id || null,
    discount,
    payment_mode: body.payment_mode,
    payment_status,
    paid_amount,
    items,
  };
}

function extractApiErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'response' in error) {
    const data = (error as { response?: { data?: unknown } }).response?.data;
    if (data && typeof data === 'object') {
      const d = data as Record<string, unknown>;
      if (typeof d.message === 'string') return d.message;
      if (typeof d.error === 'string') return d.error;
      if (
        d.error &&
        typeof d.error === 'object' &&
        typeof (d.error as { message?: string }).message === 'string'
      ) {
        return (d.error as { message: string }).message;
      }
    }
  }
  if (error instanceof Error) return error.message;
  return 'Failed to create sale';
}

/* ─── Helpers ───────────────────────────────────────── */

export function normalizeSaleRow(raw: Record<string, any>): Sale {
  const items: SaleItem[] = (raw.sale_items ?? raw.items ?? []).map((i: Record<string, any>) => ({
    saleItemId: String(i.id || i._local_id || ''),
    batchNumber: String(i.medicine_batches?.batch_number ?? i.batch_number ?? ''),
    refundablePaise: i.refundable_paise == null ? undefined : Number(i.refundable_paise),
    returnableQuantity: Math.max(0, Number(i.quantity || 0) - Number(i.returned_quantity || 0)),
    medicineId: String(i.medicine_id ?? ''),
    batchId: String(i.batch_id ?? ''),
    medicineName: String(i.medicines?.name ?? i.medicine_name ?? i.medicineName ?? ''),
    quantity: Number(i.quantity ?? 0),
    mrp: Number(i.mrp ?? 0),
    discount: Number(i.discount_pct ?? i.discount ?? 0),
    gstRate: Number(i.gst_rate ?? i.gstRate ?? 0),
    total: Number(i.total ?? 0),
  }));

  return {
    id: String(raw.id ?? ''),
    invoiceNumber: String(raw.invoice_number ?? raw.invoiceNumber ?? ''),
    customerId: raw.customer_id ? String(raw.customer_id) : null,
    customerName: String(raw.customers?.name ?? raw.customer_name ?? raw.customerName ?? ''),
    items,
    subtotal: Number(raw.subtotal ?? 0),
    discount: Number(raw.discount ?? 0),
    gstTotal: Number(raw.gst_amount ?? raw.gstTotal ?? 0),
    grandTotal: Math.abs(Number(raw.net_amount ?? raw.grand_total ?? raw.grandTotal ?? 0)),
    paidAmount: Math.abs(Number(raw.paid_amount ?? (raw.payment_status === 'paid' ? raw.net_amount : 0) ?? 0)),
    balanceDue: Number(raw.balance_due ?? 0),
    isReturn: Boolean(raw.is_return || raw.payment_status === 'returned'),
    paymentMode: String(raw.payment_mode ?? raw.paymentMode ?? 'cash'),
    paymentStatus: String(raw.payment_status ?? raw.paymentStatus ?? 'paid'),
    createdAt: String(raw.created_at ?? raw.createdAt ?? ''),
  };
}

/* ─── API — All reads from remote ────────────────────── */

export const salesApi = {
  /**
   * Fetch sales from the remote backend API.
   */
  getSales: async (params?: SalesParams): Promise<PaginatedSales> => {
    const res = await apiClient.get('/sales', { params });
    const raw = res.data;

    return {
      data: (raw.data ?? []).map((r: Record<string, any>) => normalizeSaleRow(r)),
      pagination: raw.pagination ?? { page: 1, limit: 20, total: 0, totalPages: 0 },
    };
  },

  /**
   * Fetch a single sale from the remote backend API.
   */
  getSale: async (id: string): Promise<Sale> => {
    const res = await apiClient.get(`/sales/${id}`);
    return normalizeSaleRow(res.data.data ?? res.data);
  },

  /**
   * Create a sale via POST /sales (same contract as web BillingService.finalizeSale).
   */
  createSale: async (body: CreateSaleBody): Promise<{ success: boolean; localId: string }> => {
    try {
      const payload = buildCreateSalePayload(body);
      const res = await apiClient.post('/sales', payload, { 'axios-retry': { retries: 0 } });
      const sale = res.data?.data ?? res.data;
      const localId = String(sale?._local_id ?? sale?.id ?? '');
      if (!localId) {
        throw new Error('Sale created but no id returned');
      }
      return { success: true, localId };
    } catch (error) {
      throw new Error(extractApiErrorMessage(error));
    }
  },

  createReturn: async (_body: CreateReturnBody): Promise<{ returnId: string }> => {
    const { data } = await apiClient.post('/sales/returns', {
      expected_payout_paise: _body.expectedPayout,
      original_sale_id: _body.saleId,refund_mode:_body.refundMode, refund_reference:_body.refundReference,
      _local_id: _body.requestId,
      items: _body.items.map((i) => ({ sale_item_id: i.saleItemId, quantity: i.quantity, reason: i.reason, disposition: i.disposition })),
    });
    return { returnId: data.data?._local_id || data.data?.id || data.id };
  },

  /**
   * Fetch invoice data from the remote backend API.
   */
  getInvoice: async (id: string): Promise<InvoiceData> => {
    const res = await apiClient.get(`/sales/${id}/invoice`);
    const raw = res.data?.data ?? res.data;
    return {
      url: String(raw?.url ?? ''),
      html: String(raw?.html ?? ''),
    };
  },
} as const;
