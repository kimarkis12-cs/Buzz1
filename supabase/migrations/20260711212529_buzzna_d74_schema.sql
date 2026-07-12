/*
# BuzzNa D74 — Core MSME POS Schema

Multi-tenant SaaS POS for Kenyan MSMEs.

1. New Tables
- businesses, business_members, products, inventory_events, customers,
  sales, sale_items, till_sessions, sync_queue
2. Money stored as BIGINT cents. Stock derived from inventory_events (append-only).
3. RLS enabled on all tables; membership-based policies.
4. inventory_events is append-only (no UPDATE/DELETE via API).
*/

-- Create all tables first (no policies yet to avoid forward refs)
CREATE TABLE IF NOT EXISTS businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL,
  owner_email text NOT NULL,
  owner_name text,
  phone text,
  paybill_till text,
  theme text NOT NULL DEFAULT 'default',
  plan text NOT NULL DEFAULT 'trial',
  trial_ends_at timestamptz DEFAULT (now() + interval '14 days'),
  activation_key text,
  activated_at timestamptz,
  logo_url text,
  daily_target_cents bigint DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','manager','cashier','accountant')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, user_id)
);

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  sku text,
  category text,
  unit text NOT NULL DEFAULT 'pc',
  cost_cents bigint NOT NULL DEFAULT 0,
  price_cents bigint NOT NULL DEFAULT 0,
  reorder_level integer NOT NULL DEFAULT 5,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_products_business ON products(business_id);

CREATE TABLE IF NOT EXISTS inventory_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('INITIAL_STOCK','PURCHASE','SALE','SALE_REFUND','MANUAL_ADJUST','SPOILT','STOCKTAIR_RECOUNT')),
  quantity_delta integer NOT NULL,
  ref_id uuid,
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_events_product ON inventory_events(product_id);
CREATE INDEX IF NOT EXISTS idx_inv_events_business ON inventory_events(business_id);

CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text,
  type text NOT NULL DEFAULT 'customer' CHECK (type IN ('customer','supplier')),
  balance_cents bigint NOT NULL DEFAULT 0,
  credit_limit_cents bigint DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_customers_business ON customers(business_id);

CREATE TABLE IF NOT EXISTS sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  receipt_no text NOT NULL,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  total_cents bigint NOT NULL DEFAULT 0,
  paid_cents bigint NOT NULL DEFAULT 0,
  change_cents bigint NOT NULL DEFAULT 0,
  debt_cents bigint NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash','mpesa','debt','split')),
  cash_cents bigint NOT NULL DEFAULT 0,
  mpesa_cents bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','refunded','partial_refund')),
  cashier_id uuid DEFAULT auth.uid(),
  till_session_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sales_business ON sales(business_id);
CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at DESC);

CREATE TABLE IF NOT EXISTS sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  quantity integer NOT NULL,
  unit_price_cents bigint NOT NULL,
  line_total_cents bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);

CREATE TABLE IF NOT EXISTS till_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  opened_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  opening_cents bigint NOT NULL DEFAULT 0,
  expected_cents bigint NOT NULL DEFAULT 0,
  counted_cents bigint DEFAULT 0,
  discrepancy_cents bigint DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','review_required')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  note text
);
CREATE INDEX IF NOT EXISTS idx_till_business ON till_sessions(business_id);

CREATE TABLE IF NOT EXISTS sync_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  entity text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('insert','update','delete')),
  payload jsonb NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','done','error')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_sync_business ON sync_queue(business_id);

-- Enable RLS on all tables
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE till_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_queue ENABLE ROW LEVEL SECURITY;

-- ===== Policies (all tables exist now) =====

-- businesses
DROP POLICY IF EXISTS "biz_select_member" ON businesses;
CREATE POLICY "biz_select_member" ON businesses FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = businesses.id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "biz_insert_self_owner" ON businesses;
CREATE POLICY "biz_insert_self_owner" ON businesses FOR INSERT
  TO authenticated WITH CHECK (owner_email = (select email from auth.users where id = auth.uid()));
DROP POLICY IF EXISTS "biz_update_member" ON businesses;
CREATE POLICY "biz_update_member" ON businesses FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = businesses.id AND m.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = businesses.id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "biz_delete_owner" ON businesses;
CREATE POLICY "biz_delete_owner" ON businesses FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = businesses.id AND m.user_id = auth.uid() AND m.role = 'owner')
  );

-- business_members
DROP POLICY IF EXISTS "bm_select_member" ON business_members;
CREATE POLICY "bm_select_member" ON business_members FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = business_members.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "bm_insert_owner" ON business_members;
CREATE POLICY "bm_insert_owner" ON business_members FOR INSERT
  TO authenticated WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM business_members m
      WHERE m.business_id = business_members.business_id AND m.user_id = auth.uid() AND m.role = 'owner'
    )
  );
DROP POLICY IF EXISTS "bm_update_owner" ON business_members;
CREATE POLICY "bm_update_owner" ON business_members FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = business_members.business_id AND m.user_id = auth.uid() AND m.role = 'owner')
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = business_members.business_id AND m.user_id = auth.uid() AND m.role = 'owner')
  );
DROP POLICY IF EXISTS "bm_delete_owner" ON business_members;
CREATE POLICY "bm_delete_owner" ON business_members FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = business_members.business_id AND m.user_id = auth.uid() AND m.role = 'owner')
  );

-- products
DROP POLICY IF EXISTS "prod_select" ON products;
CREATE POLICY "prod_select" ON products FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = products.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "prod_insert" ON products;
CREATE POLICY "prod_insert" ON products FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = products.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "prod_update" ON products;
CREATE POLICY "prod_update" ON products FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = products.business_id AND m.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = products.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "prod_delete" ON products;
CREATE POLICY "prod_delete" ON products FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = products.business_id AND m.user_id = auth.uid())
  );

-- inventory_events (append-only: SELECT + INSERT only)
DROP POLICY IF EXISTS "inv_select" ON inventory_events;
CREATE POLICY "inv_select" ON inventory_events FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = inventory_events.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "inv_insert" ON inventory_events;
CREATE POLICY "inv_insert" ON inventory_events FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = inventory_events.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "inv_update_none" ON inventory_events;
CREATE POLICY "inv_update_none" ON inventory_events FOR UPDATE
  TO authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "inv_delete_none" ON inventory_events;
CREATE POLICY "inv_delete_none" ON inventory_events FOR DELETE
  TO authenticated USING (false);

-- customers
DROP POLICY IF EXISTS "cust_select" ON customers;
CREATE POLICY "cust_select" ON customers FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = customers.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "cust_insert" ON customers;
CREATE POLICY "cust_insert" ON customers FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = customers.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "cust_update" ON customers;
CREATE POLICY "cust_update" ON customers FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = customers.business_id AND m.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = customers.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "cust_delete" ON customers;
CREATE POLICY "cust_delete" ON customers FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = customers.business_id AND m.user_id = auth.uid())
  );

-- sales
DROP POLICY IF EXISTS "sales_select" ON sales;
CREATE POLICY "sales_select" ON sales FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sales.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "sales_insert" ON sales;
CREATE POLICY "sales_insert" ON sales FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sales.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "sales_update" ON sales;
CREATE POLICY "sales_update" ON sales FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sales.business_id AND m.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sales.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "sales_delete" ON sales;
CREATE POLICY "sales_delete" ON sales FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sales.business_id AND m.user_id = auth.uid())
  );

-- sale_items
DROP POLICY IF EXISTS "si_select" ON sale_items;
CREATE POLICY "si_select" ON sale_items FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sale_items.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "si_insert" ON sale_items;
CREATE POLICY "si_insert" ON sale_items FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sale_items.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "si_update" ON sale_items;
CREATE POLICY "si_update" ON sale_items FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sale_items.business_id AND m.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sale_items.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "si_delete" ON sale_items;
CREATE POLICY "si_delete" ON sale_items FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sale_items.business_id AND m.user_id = auth.uid())
  );

-- till_sessions
DROP POLICY IF EXISTS "till_select" ON till_sessions;
CREATE POLICY "till_select" ON till_sessions FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = till_sessions.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "till_insert" ON till_sessions;
CREATE POLICY "till_insert" ON till_sessions FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = till_sessions.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "till_update" ON till_sessions;
CREATE POLICY "till_update" ON till_sessions FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = till_sessions.business_id AND m.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = till_sessions.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "till_delete" ON till_sessions;
CREATE POLICY "till_delete" ON till_sessions FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = till_sessions.business_id AND m.user_id = auth.uid())
  );

-- sync_queue
DROP POLICY IF EXISTS "sync_select" ON sync_queue;
CREATE POLICY "sync_select" ON sync_queue FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = sync_queue.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "sync_insert" ON sync_queue;
CREATE POLICY "sync_insert" ON sync_queue FOR INSERT
  TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "sync_update" ON sync_queue;
CREATE POLICY "sync_update" ON sync_queue FOR UPDATE
  TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "sync_delete" ON sync_queue;
CREATE POLICY "sync_delete" ON sync_queue FOR DELETE
  TO authenticated USING (user_id = auth.uid());

-- Helpful view: current stock per product
CREATE OR REPLACE VIEW product_stock AS
SELECT
  p.id AS product_id,
  p.business_id,
  COALESCE(SUM(e.quantity_delta), 0) AS stock_on_hand
FROM products p
LEFT JOIN inventory_events e ON e.product_id = p.id
GROUP BY p.id, p.business_id;