import { supabase } from './supabase';
import { db } from './db';
import type { LocalProduct, LocalSale, LocalCustomer, LocalInventoryEvent, LocalTillSession } from './db';

interface SyncResult {
  synced: number;
  errors: number;
}

/**
 * Push pending local changes to Supabase.
 * Uses upsert with id-based dedup — if a record already exists remotely, it's updated.
 */
export async function syncPending(businessId: string): Promise<SyncResult> {
  let synced = 0;
  let errors = 0;

  // Sync products (exclude local-only fields: stock, synced)
  const unsyncedProducts = await db.products
    .where({ business_id: businessId })
    .filter(p => !p.synced)
    .toArray();
  for (const p of unsyncedProducts) {
    const { stock, synced: _s, ...rest } = p;
    const { error } = await supabase.from('products').upsert(rest);
    if (error) errors++;
    else {
      await db.products.update(p.id, { synced: true });
      synced++;
    }
  }

  // Sync inventory events (append-only, insert only — don't upsert to avoid overwriting)
  const unsyncedEvents = await db.inventoryEvents
    .where({ business_id: businessId })
    .filter(e => !e.synced)
    .toArray();
  for (const e of unsyncedEvents) {
    const { synced: _s, ...rest } = e;
    const { error } = await supabase.from('inventory_events').insert(rest);
    if (error) {
      // If it's a duplicate key error, mark as synced (already pushed)
      if (error.code === '23505') {
        await db.inventoryEvents.update(e.id, { synced: true });
        synced++;
      } else {
        errors++;
      }
    } else {
      await db.inventoryEvents.update(e.id, { synced: true });
      synced++;
    }
  }

  // Sync customers
  const unsyncedCustomers = await db.customers
    .where({ business_id: businessId })
    .filter(c => !c.synced)
    .toArray();
  for (const c of unsyncedCustomers) {
    const { synced: _s, ...rest } = c;
    const { error } = await supabase.from('customers').upsert(rest);
    if (error) errors++;
    else {
      await db.customers.update(c.id, { synced: true });
      synced++;
    }
  }

  // Sync sales + sale_items
  const unsyncedSales = await db.sales
    .where({ business_id: businessId })
    .filter(s => !s.synced)
    .toArray();
  for (const s of unsyncedSales) {
    const { synced: _s, items, ...saleData } = s;
    const { error: saleErr } = await supabase.from('sales').upsert(saleData);
    if (saleErr) {
      errors++;
      continue;
    }
    // Insert sale items only if they don't exist yet (check by sale_id)
    if (items && items.length > 0) {
      const { data: existingItems } = await supabase
        .from('sale_items')
        .select('id')
        .eq('sale_id', s.id)
        .limit(1);
      if (!existingItems || existingItems.length === 0) {
        const siRows = items.map(it => ({
          id: crypto.randomUUID(),
          business_id: s.business_id,
          sale_id: s.id,
          product_id: it.product_id,
          product_name: it.product_name,
          quantity: it.quantity,
          unit_price_cents: it.unit_price_cents,
          line_total_cents: it.line_total_cents,
        }));
        const { error: itemErr } = await supabase.from('sale_items').insert(siRows);
        if (itemErr) errors++;
      }
    }
    await db.sales.update(s.id, { synced: true });
    synced++;
  }

  // Sync till sessions
  const unsyncedTills = await db.tillSessions
    .where({ business_id: businessId })
    .filter(t => !t.synced)
    .toArray();
  for (const t of unsyncedTills) {
    const { synced: _s, ...rest } = t;
    const { error } = await supabase.from('till_sessions').upsert(rest);
    if (error) errors++;
    else {
      await db.tillSessions.update(t.id, { synced: true });
      synced++;
    }
  }

  return { synced, errors };
}

/**
 * Pull remote data and MERGE into local DB (not clear+replace).
 * Only updates local records that are older or not yet present.
 */
export async function pullFromRemote(businessId: string): Promise<void> {
  const [products, customers, sales, events, tillSess] = await Promise.all([
    supabase.from('products').select('*').eq('business_id', businessId),
    supabase.from('customers').select('*').eq('business_id', businessId),
    supabase.from('sales').select('*, sale_items(*)').eq('business_id', businessId).order('created_at', { ascending: false }).limit(200),
    supabase.from('inventory_events').select('*').eq('business_id', businessId),
    supabase.from('till_sessions').select('*').eq('business_id', businessId).order('opened_at', { ascending: false }).limit(50),
  ]);

  // Build stock map from inventory events
  const stockMap = new Map<string, number>();
  if (events.data) {
    for (const e of events.data as LocalInventoryEvent[]) {
      stockMap.set(e.product_id, (stockMap.get(e.product_id) ?? 0) + e.quantity_delta);
    }
  }

  // Merge products: update if remote updated_at is newer or local doesn't exist
  if (products.data) {
    for (const p of products.data as (LocalProduct & { updated_at?: string })[]) {
      const local = await db.products.get(p.id);
      if (!local) {
        await db.products.put({ ...p, stock: stockMap.get(p.id) ?? 0, synced: true });
      } else if (local.synced && p.updated_at && (!local.updated_at || new Date(p.updated_at) > new Date(local.updated_at))) {
        // Only overwrite if local is synced (no pending changes) and remote is newer
        await db.products.put({ ...p, stock: stockMap.get(p.id) ?? local.stock, synced: true });
      } else if (!local.synced) {
        // Local has unsynced changes — don't overwrite, but update stock from ledger
        await db.products.update(p.id, { stock: stockMap.get(p.id) ?? local.stock });
      }
    }
  }

  // Merge customers
  if (customers.data) {
    for (const c of customers.data as (LocalCustomer & { updated_at?: string })[]) {
      const local = await db.customers.get(c.id);
      if (!local) {
        await db.customers.put({ ...c, synced: true });
      } else if (local.synced && c.updated_at && (!local.updated_at || new Date(c.updated_at) > new Date(local.updated_at))) {
        await db.customers.put({ ...c, synced: true });
      }
    }
  }

  // Merge sales
  if (sales.data) {
    for (const s of sales.data as (LocalSale & { sale_items?: LocalSale['items'] })[]) {
      const local = await db.sales.get(s.id);
      if (!local) {
        await db.sales.put({
          ...s,
          items: s.sale_items ?? [],
          synced: true,
        });
      }
    }
  }

  // Merge inventory events (append-only — just add any missing)
  if (events.data) {
    for (const e of events.data as LocalInventoryEvent[]) {
      const local = await db.inventoryEvents.get(e.id);
      if (!local) {
        await db.inventoryEvents.put({ ...e, synced: true });
      }
    }
  }

  // Merge till sessions
  if (tillSess.data) {
    for (const t of tillSess.data as LocalTillSession[]) {
      const local = await db.tillSessions.get(t.id);
      if (!local) {
        await db.tillSessions.put({ ...t, synced: true });
      } else if (local.synced) {
        await db.tillSessions.put({ ...t, synced: true });
      }
    }
  }
}

/**
 * Pull expenses from remote (new table, not in Dexie schema — uses direct Supabase calls)
 */
export async function pullExpenses(businessId: string) {
  const { data, error } = await supabase
    .from('expenses')
    .select('*')
    .eq('business_id', businessId)
    .order('expense_date', { ascending: false });
  if (error) return [];
  return data;
}
