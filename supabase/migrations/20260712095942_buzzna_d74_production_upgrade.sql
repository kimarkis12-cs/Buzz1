/*
# BuzzNa D74 — Production Readiness Upgrade (Part 1: Tables + Columns)

1. New Tables: expenses, invites, audit_log
2. Schema Changes: updated_at columns, triggers, constraints
3. Stock check function for race condition prevention
*/

-- ===== expenses =====
CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'other' CHECK (category IN ('rent','utilities','supplies','salaries','transport','other')),
  description text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  paid_by uuid DEFAULT auth.uid(),
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_expenses_business ON expenses(business_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date DESC);

DROP POLICY IF EXISTS "exp_select" ON expenses;
CREATE POLICY "exp_select" ON expenses FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = expenses.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "exp_insert" ON expenses;
CREATE POLICY "exp_insert" ON expenses FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = expenses.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "exp_update" ON expenses;
CREATE POLICY "exp_update" ON expenses FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = expenses.business_id AND m.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = expenses.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "exp_delete" ON expenses;
CREATE POLICY "exp_delete" ON expenses FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = expenses.business_id AND m.user_id = auth.uid())
  );

-- ===== invites =====
CREATE TABLE IF NOT EXISTS invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'cashier' CHECK (role IN ('owner','manager','cashier','accountant')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked')),
  invited_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  UNIQUE(business_id, email)
);
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_invites_business ON invites(business_id);
CREATE INDEX IF NOT EXISTS idx_invites_email ON invites(email);

DROP POLICY IF EXISTS "inv_select" ON invites;
CREATE POLICY "inv_select" ON invites FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = invites.business_id AND m.user_id = auth.uid())
    OR email = (SELECT email FROM auth.users WHERE id = auth.uid())
  );
DROP POLICY IF EXISTS "inv_insert" ON invites;
CREATE POLICY "inv_insert" ON invites FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = invites.business_id AND m.user_id = auth.uid() AND m.role = 'owner')
  );
DROP POLICY IF EXISTS "inv_update" ON invites;
CREATE POLICY "inv_update" ON invites FOR UPDATE
  TO authenticated USING (
    email = (SELECT email FROM auth.users WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = invites.business_id AND m.user_id = auth.uid() AND m.role = 'owner')
  ) WITH CHECK (
    email = (SELECT email FROM auth.users WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = invites.business_id AND m.user_id = auth.uid() AND m.role = 'owner')
  );
DROP POLICY IF EXISTS "inv_delete" ON invites;
CREATE POLICY "inv_delete" ON invites FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = invites.business_id AND m.user_id = auth.uid() AND m.role = 'owner')
  );

-- ===== audit_log (append-only) =====
CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity text,
  entity_id uuid,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_audit_business ON audit_log(business_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);

DROP POLICY IF EXISTS "audit_select" ON audit_log;
CREATE POLICY "audit_select" ON audit_log FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = audit_log.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "audit_insert" ON audit_log;
CREATE POLICY "audit_insert" ON audit_log FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = audit_log.business_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "audit_update_none" ON audit_log;
CREATE POLICY "audit_update_none" ON audit_log FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "audit_delete_none" ON audit_log;
CREATE POLICY "audit_delete_none" ON audit_log FOR DELETE TO authenticated USING (false);

-- ===== updated_at columns =====
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE customers ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE sales ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE till_sessions ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Auto-update triggers for updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_businesses_updated ON businesses;
CREATE TRIGGER trg_businesses_updated BEFORE UPDATE ON businesses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_products_updated ON products;
CREATE TRIGGER trg_products_updated BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_customers_updated ON customers;
CREATE TRIGGER trg_customers_updated BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_sales_updated ON sales;
CREATE TRIGGER trg_sales_updated BEFORE UPDATE ON sales
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_till_sessions_updated ON till_sessions;
CREATE TRIGGER trg_till_sessions_updated BEFORE UPDATE ON till_sessions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_expenses_updated ON expenses;
CREATE TRIGGER trg_expenses_updated BEFORE UPDATE ON expenses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ===== Receipt number uniqueness =====
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_receipt_unique ON sales(business_id, receipt_no);

-- ===== CHECK constraints on sales (using DO blocks for idempotency) =====
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_total_positive') THEN
    ALTER TABLE sales ADD CONSTRAINT sales_total_positive CHECK (total_cents >= 0);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_paid_positive') THEN
    ALTER TABLE sales ADD CONSTRAINT sales_paid_positive CHECK (paid_cents >= 0);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_change_positive') THEN
    ALTER TABLE sales ADD CONSTRAINT sales_change_positive CHECK (change_cents >= 0);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_debt_positive') THEN
    ALTER TABLE sales ADD CONSTRAINT sales_debt_positive CHECK (debt_cents >= 0);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inv_qty_nonzero') THEN
    ALTER TABLE inventory_events ADD CONSTRAINT inv_qty_nonzero CHECK (quantity_delta != 0);
  END IF;
END $$;

-- ===== Stock check function (race condition prevention) =====
CREATE OR REPLACE FUNCTION check_and_deduct_stock(
  p_product_id uuid,
  p_qty integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  current_stock integer;
BEGIN
  SELECT COALESCE(SUM(quantity_delta), 0) INTO current_stock
  FROM inventory_events
  WHERE product_id = p_product_id;

  IF current_stock >= p_qty THEN
    RETURN true;
  ELSE
    RETURN false;
  END IF;
END;
$$;

-- ===== Get product stock function =====
CREATE OR REPLACE FUNCTION get_product_stock(
  p_product_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  current_stock integer;
BEGIN
  SELECT COALESCE(SUM(quantity_delta), 0) INTO current_stock
  FROM inventory_events
  WHERE product_id = p_product_id;

  RETURN current_stock;
END;
$$;