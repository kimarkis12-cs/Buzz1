import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { db, uid, type LocalProduct, type LocalInventoryEvent } from '../lib/db';
import { formatKES, formatDateTime, parseKES } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { Package, Plus, Search, AlertTriangle, TrendingUp, TrendingDown, History, X, Edit2, Trash2, Ban } from 'lucide-react';

type Tab = 'products' | 'ledger';

export default function Inventory() {
  const { business } = useAuth();
  const [tab, setTab] = useState<Tab>('products');
  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [events, setEvents] = useState<LocalInventoryEvent[]>([]);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<LocalProduct | null>(null);
  const [showAdjust, setShowAdjust] = useState<LocalProduct | null>(null);
  const [showSpoilt, setShowSpoilt] = useState<LocalProduct | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('pc');
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [reorder, setReorder] = useState('5');
  const [openingStock, setOpeningStock] = useState('0');

  // Adjust fields
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [spoiltQty, setSpoiltQty] = useState('');
  const [spoiltReason, setSpoiltReason] = useState('');

  async function load() {
    if (!business) return;
    const prods = await db.products.where({ business_id: business.id }).toArray();
    prods.sort((a, b) => a.name.localeCompare(b.name));
    setProducts(prods);
    const evs = await db.inventoryEvents.where({ business_id: business.id }).reverse().sortBy('created_at');
    setEvents(evs.slice(0, 100));
  }

  useEffect(() => { load(); }, [business]);

  const filtered = products.filter(p =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.sku?.toLowerCase().includes(search.toLowerCase()) ||
    p.category?.toLowerCase().includes(search.toLowerCase())
  );

  function openForm(product?: LocalProduct) {
    if (product) {
      setEditing(product);
      setName(product.name);
      setSku(product.sku || '');
      setCategory(product.category || '');
      setUnit(product.unit);
      setCost(String(product.cost_cents / 100));
      setPrice(String(product.price_cents / 100));
      setReorder(String(product.reorder_level));
      setOpeningStock('0');
    } else {
      setEditing(null);
      setName(''); setSku(''); setCategory(''); setUnit('pc');
      setCost(''); setPrice(''); setReorder('5'); setOpeningStock('0');
    }
    setShowForm(true);
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!business) return;
    const id = editing?.id ?? uid();
    const productData: LocalProduct = {
      id,
      business_id: business.id,
      name,
      sku: sku || null,
      category: category || null,
      unit,
      cost_cents: parseKES(cost),
      price_cents: parseKES(price),
      reorder_level: parseInt(reorder) || 0,
      active: true,
      stock: editing?.stock ?? (parseInt(openingStock) || 0),
      synced: false,
      created_at: editing?.created_at ?? new Date().toISOString(),
    };

    await db.products.put(productData);

    // If new product with opening stock, create INITIAL_STOCK event
    if (!editing && parseInt(openingStock) > 0) {
      await db.inventoryEvents.put({
        id: uid(),
        business_id: business.id,
        product_id: id,
        event_type: 'INITIAL_STOCK',
        quantity_delta: parseInt(openingStock),
        ref_id: null,
        note: 'Opening stock',
        synced: false,
        created_at: new Date().toISOString(),
      });
    }

    setShowForm(false);
    await load();
    import('../lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
  }

  async function applyAdjust() {
    if (!business || !showAdjust) return;
    const qty = parseInt(adjustQty);
    if (!qty) return;
    await db.inventoryEvents.put({
      id: uid(),
      business_id: business.id,
      product_id: showAdjust.id,
      event_type: 'MANUAL_ADJUST',
      quantity_delta: qty,
      ref_id: null,
      note: adjustNote || 'Manual adjustment',
      synced: false,
      created_at: new Date().toISOString(),
    });
    await db.products.update(showAdjust.id, { stock: showAdjust.stock + qty, synced: false });
    setShowAdjust(null);
    setAdjustQty(''); setAdjustNote('');
    await load();
    import('../lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
  }

  async function applySpoilt() {
    if (!business || !showSpoilt) return;
    const qty = parseInt(spoiltQty);
    if (!qty || qty <= 0) return;
    await db.inventoryEvents.put({
      id: uid(),
      business_id: business.id,
      product_id: showSpoilt.id,
      event_type: 'SPOILT',
      quantity_delta: -qty,
      ref_id: null,
      note: spoiltReason || 'Spoilt/damaged',
      synced: false,
      created_at: new Date().toISOString(),
    });
    await db.products.update(showSpoilt.id, { stock: Math.max(0, showSpoilt.stock - qty), synced: false });
    setShowSpoilt(null);
    setSpoiltQty(''); setSpoiltReason('');
    await load();
    import('../lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
  }

  async function deleteProduct(product: LocalProduct) {
    if (!confirm(`Delete ${product.name}? This will also remove all its inventory history.`)) return;
    await db.inventoryEvents.where({ product_id: product.id }).delete();
    await db.products.delete(product.id);
    await load();
  }

  if (!business) return null;

  const lowStock = products.filter(p => p.active && p.stock <= p.reorder_level);
  const totalStockValue = products.reduce((sum, p) => sum + p.stock * p.cost_cents, 0);

  const eventIcons: Record<string, typeof TrendingUp> = {
    INITIAL_STOCK: Package,
    PURCHASE: TrendingUp,
    SALE: TrendingDown,
    SALE_REFUND: TrendingUp,
    MANUAL_ADJUST: Edit2,
    SPOILT: Ban,
    STOCKTAIR_RECOUNT: History,
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Inventory</h1>
          <p className="text-slate-500 text-sm mt-1">Products, stock levels, and ledger history</p>
        </div>
        <button
          onClick={() => openForm()}
          className="px-4 py-2.5 rounded-lg text-white font-medium flex items-center gap-2 transition-colors"
          style={{ backgroundColor: 'var(--theme-primary)' }}
        >
          <Plus className="w-4 h-4" /> Add Product
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <p className="text-xs text-slate-500">Total Products</p>
          <p className="text-xl font-bold text-slate-900">{products.length}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <p className="text-xs text-slate-500">Stock Value</p>
          <p className="text-xl font-bold text-slate-900">{formatKES(totalStockValue)}</p>
        </div>
        <div className={`rounded-xl p-4 border ${lowStock.length > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
          <p className="text-xs text-slate-500">Low Stock</p>
          <p className={`text-xl font-bold ${lowStock.length > 0 ? 'text-amber-700' : 'text-slate-900'}`}>{lowStock.length}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        <button
          onClick={() => setTab('products')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab === 'products' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
        >
          Products
        </button>
        <button
          onClick={() => setTab('ledger')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab === 'ledger' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
        >
          Ledger History
        </button>
      </div>

      {tab === 'products' ? (
        <>
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products..."
              className="w-full pl-12 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-900"
            />
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white rounded-2xl p-12 border border-slate-200 text-center text-slate-400">
              <Package className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p>{products.length === 0 ? 'No products yet. Add your first product.' : 'No products match your search.'}</p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="text-left p-3 font-medium">Product</th>
                      <th className="text-left p-3 font-medium hidden sm:table-cell">Category</th>
                      <th className="text-right p-3 font-medium">Cost</th>
                      <th className="text-right p-3 font-medium">Price</th>
                      <th className="text-right p-3 font-medium">Stock</th>
                      <th className="text-right p-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="p-3">
                          <p className="font-medium text-slate-900">{p.name}</p>
                          {p.sku && <p className="text-xs text-slate-400">{p.sku}</p>}
                        </td>
                        <td className="p-3 text-slate-600 hidden sm:table-cell">{p.category || '—'}</td>
                        <td className="p-3 text-right text-slate-600">{formatKES(p.cost_cents)}</td>
                        <td className="p-3 text-right font-medium text-slate-900">{formatKES(p.price_cents)}</td>
                        <td className="p-3 text-right">
                          <span className={`font-medium ${p.stock <= p.reorder_level ? 'text-red-600' : 'text-slate-900'}`}>
                            {p.stock} {p.unit}
                          </span>
                          {p.stock <= p.reorder_level && <AlertTriangle className="inline w-3.5 h-3.5 text-amber-500 ml-1" />}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => setShowAdjust(p)} className="p-1.5 rounded hover:bg-slate-200 text-slate-500" title="Adjust stock">
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button onClick={() => setShowSpoilt(p)} className="p-1.5 rounded hover:bg-slate-200 text-slate-500" title="Record spoilt">
                              <Ban className="w-4 h-4" />
                            </button>
                            <button onClick={() => openForm(p)} className="p-1.5 rounded hover:bg-slate-200 text-slate-500" title="Edit">
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button onClick={() => deleteProduct(p)} className="p-1.5 rounded hover:bg-red-100 text-red-500" title="Delete">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <History className="w-5 h-5 text-slate-400" /> Inventory Ledger (Append-Only)
            </h2>
            <p className="text-xs text-slate-400 mt-1">Stock changes are immutable. Reversals and refunds are new entries, never edits.</p>
          </div>
          {events.length === 0 ? (
            <div className="p-12 text-center text-slate-400">
              <History className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No inventory events yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
              {events.map((e) => {
                const Icon = eventIcons[e.event_type] ?? Package;
                const product = products.find(p => p.id === e.product_id);
                return (
                  <div key={e.id} className="flex items-center gap-3 p-4">
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      e.quantity_delta > 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                    }`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {product?.name ?? 'Unknown product'}
                      </p>
                      <p className="text-xs text-slate-400">
                        {e.event_type.replace(/_/g, ' ')} · {formatDateTime(e.created_at)}
                        {e.note && ` · ${e.note}`}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold ${e.quantity_delta > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {e.quantity_delta > 0 ? '+' : ''}{e.quantity_delta}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Product Form Modal */}
      {showForm && (
        <Modal onClose={() => setShowForm(false)} title={editing ? 'Edit Product' : 'Add Product'}>
          <form onSubmit={saveProduct} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">SKU (optional)</label>
                <input value={sku} onChange={(e) => setSku(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Category</label>
                <input value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Unit</label>
                <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pc, kg, l" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Cost (KES)</label>
                <input type="number" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Price (KES)</label>
                <input type="number" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Reorder Level</label>
                <input type="number" value={reorder} onChange={(e) => setReorder(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              {!editing && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Opening Stock</label>
                  <input type="number" value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                </div>
              )}
            </div>
            <button type="submit" className="w-full py-2.5 text-white font-medium rounded-lg" style={{ backgroundColor: 'var(--theme-primary)' }}>
              {editing ? 'Save Changes' : 'Add Product'}
            </button>
          </form>
        </Modal>
      )}

      {/* Adjust Stock Modal */}
      {showAdjust && (
        <Modal onClose={() => setShowAdjust(null)} title={`Adjust Stock — ${showAdjust.name}`}>
          <div className="space-y-4">
            <p className="text-sm text-slate-500">Current stock: <span className="font-semibold text-slate-900">{showAdjust.stock} {showAdjust.unit}</span></p>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Quantity Change (+/-)</label>
              <input type="number" value={adjustQty} onChange={(e) => setAdjustQty(e.target.value)} placeholder="e.g. 10 or -5" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Reason</label>
              <input value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} placeholder="Stocktake, supplier return, etc." className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
            </div>
            <button onClick={applyAdjust} className="w-full py-2.5 text-white font-medium rounded-lg" style={{ backgroundColor: 'var(--theme-primary)' }}>
              Record Adjustment
            </button>
          </div>
        </Modal>
      )}

      {/* Spoilt Modal */}
      {showSpoilt && (
        <Modal onClose={() => setShowSpoilt(null)} title={`Record Spoilt — ${showSpoilt.name}`}>
          <div className="space-y-4">
            <div className="p-3 bg-amber-50 rounded-lg text-sm text-amber-700 border border-amber-200">
              This will reduce stock and create a SPOILT ledger entry.
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Spoilt Quantity</label>
              <input type="number" value={spoiltQty} onChange={(e) => setSpoiltQty(e.target.value)} placeholder="e.g. 3" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Reason</label>
              <input value={spoiltReason} onChange={(e) => setSpoiltReason(e.target.value)} placeholder="Expired, damaged, broken" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
            </div>
            <button onClick={applySpoilt} className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-lg transition-colors">
              Record Spoilt Goods
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Modal({ children, onClose, title }: { children: React.ReactNode; onClose: () => void; title: string }) {
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto animate-slide-up">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
