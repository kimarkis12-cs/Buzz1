import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: 'buzzna-auth',
  },
});

export type BusinessCategory =
  | 'Retail Shop' | 'Kiosk' | 'Salon' | 'Butchery' | 'Mitumba'
  | 'Hardware Store' | 'Agrovet' | 'Cyber Cafe' | 'Other';

export const BUSINESS_CATEGORIES: BusinessCategory[] = [
  'Retail Shop', 'Kiosk', 'Salon', 'Butchery', 'Mitumba',
  'Hardware Store', 'Agrovet', 'Cyber Cafe', 'Other',
];

export type Role = 'owner' | 'manager' | 'cashier' | 'accountant';

export interface Business {
  id: string;
  name: string;
  category: string;
  owner_email: string;
  owner_name: string | null;
  phone: string | null;
  paybill_till: string | null;
  theme: string;
  plan: string;
  trial_ends_at: string;
  activation_key: string | null;
  activated_at: string | null;
  logo_url: string | null;
  daily_target_cents: number;
  created_at: string;
}

export interface BusinessMember {
  id: string;
  business_id: string;
  user_id: string;
  role: Role;
  created_at: string;
}

export interface Product {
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
  created_at: string;
}

export interface InventoryEvent {
  id: string;
  business_id: string;
  product_id: string;
  event_type: 'INITIAL_STOCK' | 'PURCHASE' | 'SALE' | 'SALE_REFUND' | 'MANUAL_ADJUST' | 'SPOILT' | 'STOCKTAIR_RECOUNT';
  quantity_delta: number;
  ref_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  phone: string | null;
  type: 'customer' | 'supplier';
  balance_cents: number;
  credit_limit_cents: number | null;
  created_at: string;
}

export interface Sale {
  id: string;
  business_id: string;
  receipt_no: string;
  customer_id: string | null;
  total_cents: number;
  paid_cents: number;
  change_cents: number;
  debt_cents: number;
  payment_method: 'cash' | 'mpesa' | 'debt' | 'split';
  cash_cents: number;
  mpesa_cents: number;
  status: 'completed' | 'refunded' | 'partial_refund';
  cashier_id: string | null;
  till_session_id: string | null;
  created_at: string;
}

export interface SaleItem {
  id: string;
  business_id: string;
  sale_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
  created_at: string;
}

export interface TillSession {
  id: string;
  business_id: string;
  opened_by: string;
  closed_by: string | null;
  opening_cents: number;
  expected_cents: number;
  counted_cents: number | null;
  discrepancy_cents: number | null;
  status: 'open' | 'closed' | 'review_required';
  opened_at: string;
  closed_at: string | null;
  note: string | null;
}

export interface Expense {
  id: string;
  business_id: string;
  category: 'rent' | 'utilities' | 'supplies' | 'salaries' | 'transport' | 'other';
  description: string;
  amount_cents: number;
  paid_by: string | null;
  expense_date: string;
  created_at: string;
  updated_at: string;
}

export interface Invite {
  id: string;
  business_id: string;
  email: string;
  role: Role;
  status: 'pending' | 'accepted' | 'revoked';
  invited_by: string;
  accepted_by: string | null;
  created_at: string;
  accepted_at: string | null;
}
