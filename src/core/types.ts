export type UUID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISODateTime = string; // ISO 8601

// Common interface for ALL mutable tables
export interface BaseEntity {
  id: UUID; // Also serves as _local_id (client-generated UUID)
  created_at: ISODateTime;
  updated_at: ISODateTime;
  last_modified: number; // Legacy — kept for backward compat
  // ── Offline-First Sync Columns ──
  _local_id?: UUID; // Client-generated UUID, primary key for local ops
  _synced?: 0 | 1; // 0 = unsynced, 1 = synced
  _deleted?: 0 | 1; // Soft-delete flag (NEVER hard delete)
  _updated_at?: ISODateTime; // ISO timestamp of last local mutation
  server_id?: UUID | null; // Server-side UUID (from Supabase)
}

export interface Product extends BaseEntity {
  name: string;
  composition: string;
  manufacturer: string;
  type: string; // e.g., 'TABLET', 'SYRUP'
  /** Therapeutic / shelf category for reporting (e.g. Antibiotic, OTC) */
  category?: string;
  /** Schedule H — prescription mandatory at billing */
  schedule_h?: boolean;
  hsn_code: string;
  gst_rate: number;
  min_stock_alert: number;
  barcode?: string;
  is_active: boolean;
}

export interface Batch extends BaseEntity {
  product_id: UUID;
  purchase_id: UUID; // Link to inward supply
  batch_number: string;
  expiry_date: ISODate; // Critical for FEFO
  mrp: number;
  purchase_rate: number;
  sales_rate: number;
  pack?: number;
  retail_rate?: number | null;
  wholesale_rate?: number | null;
  wholesale?: number | null;
  barcode?: string; // Optional batch-specific barcode
}
