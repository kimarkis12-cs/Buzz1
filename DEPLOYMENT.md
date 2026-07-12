# Deployment Guide for BuzzNa D74 Enterprise Operating System

This handbook describes the procedure for deploying **BuzzNa D74 Enterprise Operating System** to production using **Vercel** (for the front-end) and **Supabase** (for backend databases and serverless functions).

---

## 1. Supabase Postgres DB & RLS Deployment

1. Create a new project in the [Supabase Dashboard](https://supabase.com).
2. Open the SQL Editor inside your project and copy the contents of `/supabase/migrations/20260711000000_init_schema.sql`.
3. Execute the SQL script. This will provision:
   - All relational tables (`businesses`, `tenant_integrations`, `users`, `products`, `contacts`, `inventory_events`, `till_sessions`, `sales_transactions`, `operational_expenses`, `sync_quarantine`)
   - Standard trigger handlers for inventory updating (`update_product_cached_stock`) and auth pipelines (`handle_new_auth_user`).
   - Dynamic Row-Level Security (RLS) tenant isolation policies separating sales ledger data.
   - Pgcrypto AES decryption utilities for the M-Pesa BYOK secrets manager.

---

## 2. Supabase Vault Secrets Configuration

Deploying the backend microservices requires registering credentials in your Supabase vault. Run the following CLI commands or configure them in **Settings > API > Edge Functions** in the Supabase dashboard:

```bash
# 1. Register Brevo REST API Key for onboarding/debt notifications & summaries
supabase secrets set BREVO_API_KEY="your_brevo_api_key_here"

# 2. Register Paystack API Secret for trial checks & webhook signature confirmation
supabase secrets set PAYSTACK_SECRET_KEY="your_paystack_secret_key_here"

# 3. Define the DB master AES decryption key used to read tenant Daraja certificates
supabase secrets set DB_ENCRYPTION_KEY="your_high_entropy_32_character_aes_key"
```

---

## 3. Deploying Supabase Serverless Edge Functions

To deploy the edge functions to Supabase, log in through the Supabase CLI and run:

```bash
# Deploy customer onboarding & debtor notification listener
supabase functions deploy brevo-webhook

# Deploy trial check billing gate webhook
supabase functions deploy paystack-sub

# Deploy shift closure email reporting service
supabase functions deploy till-closure

# Deploy dynamic BYOK Safaricom STK Push connector
supabase functions deploy mpesa-payment
```

Set the trigger URLs in your Paystack and Brevo panels:
- **Paystack Webhook URL:** `https://<ref_id>.supabase.co/functions/v1/paystack-sub`
- **Safaricom Webhook URL:** `https://<ref_id>.supabase.co/functions/v1/mpesa-callback`

---

## 4. Vercel Frontend Deployment (React SPA)

Vercel will build and serve your static React 19 / Vite SPA seamlessly.

1. Connect your GitHub/Git repository to Vercel.
2. In the project dashboard, select the **Vite** framework preset.
3. Configure your Environment Variables in **Project Settings > Environment Variables**:
   - `VITE_SUPABASE_URL`: Your Supabase API endpoint.
   - `VITE_SUPABASE_ANON_KEY`: Your Supabase client anonymous token.
4. Click **Deploy**. Vercel will bundle static files into `/dist` and distribute them over global CDNs with asset cache eviction enabled.

---

## 5. Walkaway Sync Quarantine & Physical Verification

The client database tracks pending items using the `isSynced` column inside IndexedDB.
- **Normal Protocol:** Reconnection pushes transactions directly to the Supabase sales ledger.
- **Walkaway Protocol:** If transactions are pushed while a product's physical stock is negative, the synchronization worker routes anomalies to `sync_quarantine`, registers a warning, and blocks further ledger updates until manual reconciliation.
