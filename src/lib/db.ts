import Dexie, { type Table } from 'dexie';

export interface LocalProduct {
  id: string;
  business_id: string;
  name: string;
  sku: string | null;
  category: string | null;
  unit: string;
  cost_cents: number;
  price_cents: number;
  reorder_level: number;
  active: boolean;
  stock: number;
  synced: boolean;
  created_at: string;
  updated_at?: string;
}

export interface LocalSale {
  id: string;
  business_id: string;
  receipt_no: string;
  customer_id: string | null;
  customer_name: string | null;
  total_cents: number;
  paid_cents: number;
  change_cents: number;
  debt_cents: number;
  payment_method: string;
  cash_cents: number;
  mpesa_cents: number;
  status: string;
  items: LocalSaleItem[];
  synced: boolean;
  created_at: string;
  updated_at?: string;
}

export interface LocalSaleItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface LocalCustomer {
  id: string;
  business_id: string;
  name: string;
  phone: string | null;
  type: string;
  balance_cents: number;
  credit_limit_cents: number;
  synced: boolean;
  created_at: string;
  updated_at?: string;
}

export interface LocalInventoryEvent {
  id: string;
  business_id: string;
  product_id: string;
  event_type: string;
  quantity_delta: number;
  ref_id: string | null;
  note: string | null;
  synced: boolean;
  created_at: string;
}

export interface LocalTillSession {
  id: string;
  business_id: string;
  opening_cents: number;
  expected_cents: number;
  counted_cents: number | null;
  discrepancy_cents: number | null;
  status: string;
  opened_at: string;
  closed_at: string | null;
  note: string | null;
  synced: boolean;
  updated_at?: string;
}

export interface LocalExpense {
  id: string;
  business_id: string;
  category: string;
  description: string;
  amount_cents: number;
  expense_date: string;
  paid_by: string | null;
  created_at: string;
  updated_at?: string;
}

export interface SyncOp {
  id: string;
  entity: string;
  operation: string;
  payload: unknown;
  idempotency_key: string;
  created_at: string;
}

class BuzzNaDB extends Dexie {
  products!: Table<LocalProduct, string>;
  sales!: Table<LocalSale, string>;
  customers!: Table<LocalCustomer, string>;
  inventoryEvents!: Table<LocalInventoryEvent, string>;
  tillSessions!: Table<LocalTillSession, string>;
  expenses!: Table<LocalExpense, string>;
  syncQueue!: Table<SyncOp, string>;

  constructor() {
    super('buzzna_d74');
    this.version(1).stores({
      products: 'id, business_id, name, category, synced',
      sales: 'id, business_id, receipt_no, created_at, synced',
      customers: 'id, business_id, name, type, synced',
      inventoryEvents: 'id, business_id, product_id, created_at, synced',
      tillSessions: 'id, business_id, status, synced',
      syncQueue: 'id, entity, idempotency_key, created_at',
    });
    this.version(2).stores({
      products: 'id, business_id, name, category, synced, updated_at',
      sales: 'id, business_id, receipt_no, created_at, synced, updated_at',
      customers: 'id, business_id, name, type, synced, updated_at',
      inventoryEvents: 'id, business_id, product_id, created_at, synced',
      tillSessions: 'id, business_id, status, synced, updated_at',
      expenses: 'id, business_id, category, expense_date, synced',
      syncQueue: 'id, entity, idempotency_key, created_at',
    });
  }
}

export const db = new BuzzNaDB();

export function uid(): string {
  return crypto.randomUUID();
}
