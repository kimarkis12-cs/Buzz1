import { useEffect, useState, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { db, uid, type LocalProduct, type LocalSale, type LocalSaleItem, type LocalCustomer } from '../lib/db';
import { formatKES, parseKES, generateReceiptNo } from '../lib/utils';
import { Search, ShoppingCart, Plus, Minus, Trash2, X, Check, Loader2, Smartphone, Banknote, CreditCard, Split, Printer, Package, Bluetooth } from 'lucide-react';
import { generateReceiptPDF, printBluetooth } from '../lib/receipt';

interface CartItem extends LocalSaleItem {
  stock: number;
}

type PayMethod = 'cash' | 'mpesa' | 'debt' | 'split';

export default function POS() {
  const { business, session } = useAuth();
  const { toast } = useToast();
  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [customers, setCustomers] = useState<LocalCustomer[]>([]);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  // Payment state
  const [payMethod, setPayMethod] = useState<PayMethod>('cash');
  const [cashReceived, setCashReceived] = useState('');
  const [mpesaAmount, setMpesaAmount] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [splitMpesa, setSplitMpesa] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<string | null>(null);
  const [bargainPrice, setBargainPrice] = useState<string | null>(null);
  const [bargainItemIdx, setBargainItemIdx] = useState<number | null>(null);

  const [processing, setProcessing] = useState(false);
  const [lastSale, setLastSale] = useState<LocalSale | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!business) return;
    (async () => {
      const prods = await db.products.where({ business_id: business.id }).toArray();
      setProducts(prods.filter(p => p.active).sort((a, b) => a.name.localeCompare(b.name)));
      const custs = await db.customers.where({ business_id: business.id }).toArray();
      setCustomers(custs.filter(c => c.type === 'customer'));
    })();
  }, [business]);

  const filteredProducts = useMemo(() => {
    if (!search) return products;
    const q = search.toLowerCase();
    return products.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.sku?.toLowerCase().includes(q) ||
      p.category?.toLowerCase().includes(q)
    );
  }, [products, search]);

  // Keyboard shortcuts: / to focus search, F2 to complete sale, Escape to clear search
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        document.getElementById('pos-search')?.focus();
      }
      if (e.key === 'Escape') {
        setSearch('');
        document.getElementById('pos-search')?.blur();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const totalCents = cart.reduce((sum, item) => sum + item.line_total_cents, 0);

  function addToCart(product: LocalProduct) {
    setCart(prev => {
      const existing = prev.find(i => i.product_id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) {
          setError(`Only ${product.stock} ${product.unit}(s) of ${product.name} in stock`);
          setTimeout(() => setError(''), 3000);
          return prev;
        }
        return prev.map(i =>
          i.product_id === product.id
            ? { ...i, quantity: i.quantity + 1, line_total_cents: (i.quantity + 1) * i.unit_price_cents }
            : i
        );
      }
      if (product.stock <= 0) {
        setError(`${product.name} is out of stock`);
        setTimeout(() => setError(''), 3000);
        return prev;
      }
      return [...prev, {
        product_id: product.id,
        product_name: product.name,
        quantity: 1,
        unit_price_cents: product.price_cents,
        line_total_cents: product.price_cents,
        stock: product.stock,
      }];
    });
  }

  function updateQty(idx: number, delta: number) {
    setCart(prev => {
      const item = prev[idx];
      const newQty = item.quantity + delta;
      if (newQty <= 0) return prev.filter((_, i) => i !== idx);
      if (newQty > item.stock) {
        setError(`Only ${item.stock} in stock`);
        setTimeout(() => setError(''), 3000);
        return prev;
      }
      return prev.map((i, ix) =>
        ix === idx
          ? { ...i, quantity: newQty, line_total_cents: newQty * i.unit_price_cents }
          : i
      );
    });
  }

  function removeItem(idx: number) {
    setCart(prev => prev.filter((_, i) => i !== idx));
  }

  function applyBargain(idx: number) {
    const newPrice = parseKES(bargainPrice || '0');
    if (newPrice <= 0) return;
    setCart(prev => prev.map((i, ix) =>
      ix === idx
        ? { ...i, unit_price_cents: newPrice, line_total_cents: i.quantity * newPrice }
        : i
    ));
    setBargainPrice(null);
    setBargainItemIdx(null);
  }

  const cashCents = payMethod === 'cash' ? parseKES(cashReceived) : payMethod === 'split' ? parseKES(splitCash) : 0;
  const mpesaCents = payMethod === 'mpesa' ? parseKES(mpesaAmount) || totalCents : payMethod === 'split' ? parseKES(splitMpesa) : 0;
  const paidCents = cashCents + mpesaCents;
  const changeCents = Math.max(0, paidCents - totalCents);
  const debtCents = payMethod === 'debt' ? totalCents : Math.max(0, totalCents - paidCents);

  const canComplete = useMemo(() => {
    if (cart.length === 0) return false;
    if (payMethod === 'cash') return parseKES(cashReceived) >= totalCents;
    if (payMethod === 'mpesa') return true;
    if (payMethod === 'debt') return !!selectedCustomer;
    if (payMethod === 'split') return (parseKES(splitCash) + parseKES(splitMpesa)) >= totalCents;
    return false;
  }, [cart.length, payMethod, cashReceived, splitCash, splitMpesa, totalCents, selectedCustomer]);

  async function completeSale() {
    if (!business || !canComplete) return;
    setProcessing(true);
    setError('');

    // Negative stock block
    for (const item of cart) {
      if (item.quantity > item.stock) {
        setError(`${item.product_name}: only ${item.stock} in stock`);
        setProcessing(false);
        return;
      }
    }

    const saleId = uid();
    const receiptNo = generateReceiptNo();
    const now = new Date().toISOString();

    const sale: LocalSale = {
      id: saleId,
      business_id: business.id,
      receipt_no: receiptNo,
      customer_id: selectedCustomer,
      customer_name: selectedCustomer ? customers.find(c => c.id === selectedCustomer)?.name ?? null : null,
      total_cents: totalCents,
      paid_cents: paidCents || totalCents,
      change_cents: changeCents,
      debt_cents: debtCents,
      payment_method: payMethod,
      cash_cents: cashCents,
      mpesa_cents: mpesaCents,
      status: 'completed',
      items: cart.map(({ stock, ...rest }) => rest),
      synced: false,
      created_at: now,
    };

    await db.sales.put(sale);

    // Inventory events (append-only SALE)
    for (const item of cart) {
      await db.inventoryEvents.put({
        id: uid(),
        business_id: business.id,
        product_id: item.product_id,
        event_type: 'SALE',
        quantity_delta: -item.quantity,
        ref_id: saleId,
        note: `Sale ${receiptNo}`,
        synced: false,
        created_at: now,
      });
      // Update local stock
      await db.products.update(item.product_id, {
        stock: item.stock - item.quantity,
      });
    }

    // Update customer balance if debt
    if (payMethod === 'debt' && selectedCustomer) {
      const cust = customers.find(c => c.id === selectedCustomer);
      if (cust) {
        await db.customers.update(selectedCustomer, {
          balance_cents: cust.balance_cents + totalCents,
        });
      }
    }

    setLastSale(sale);
    toast('Sale completed successfully!', 'success');
    setCart([]);
    setCartOpen(false);
    setCashReceived('');
    setMpesaAmount('');
    setSplitCash('');
    setSplitMpesa('');
    setSelectedCustomer(null);
    setProcessing(false);

    // Refresh products to show updated stock
    const prods = await db.products.where({ business_id: business.id }).toArray();
    setProducts(prods.filter(p => p.active));

    // Background sync attempt
    import('../lib/sync').then(({ syncPending }) => {
      syncPending(business.id).catch(() => {});
    });
  }

  if (!business) return null;

  const payMethods: { id: PayMethod; label: string; icon: typeof Banknote }[] = [
    { id: 'cash', label: 'Cash', icon: Banknote },
    { id: 'mpesa', label: 'M-Pesa', icon: Smartphone },
    { id: 'debt', label: 'Debt', icon: CreditCard },
    { id: 'split', label: 'Split', icon: Split },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      {error && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-red-600 text-white px-5 py-3 rounded-lg shadow-lg text-sm animate-slide-up">
          {error}
        </div>
      )}
      {success && lastSale && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl p-8 max-w-sm w-full text-center animate-slide-up">
            <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
              <Check className="w-8 h-8 text-emerald-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Sale Completed</h2>
            <p className="text-sm text-slate-500 mt-1">{lastSale.receipt_no}</p>
            <p className="text-2xl font-bold text-slate-900 mt-4">{formatKES(lastSale.total_cents)}</p>
            {lastSale.change_cents > 0 && (
              <p className="text-sm text-emerald-600 font-medium mt-2">Change: {formatKES(lastSale.change_cents)}</p>
            )}
            {lastSale.debt_cents > 0 && (
              <p className="text-sm text-amber-600 font-medium mt-2">Debt: {formatKES(lastSale.debt_cents)}</p>
            )}
            <div className="flex gap-2 mt-6">
              <button
                onClick={() => generateReceiptPDF(lastSale, business)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" /> PDF
              </button>
              <button
                onClick={async () => {
                  try {
                    await printBluetooth(lastSale, business);
                    toast('Receipt printed via Bluetooth', 'success');
                  } catch (err) {
                    toast(err instanceof Error ? err.message : 'Bluetooth print failed', 'error');
                  }
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Bluetooth className="w-4 h-4" /> Thermal
              </button>
              <button
                onClick={() => { setSuccess(''); setLastSale(null); }}
                className="flex-1 py-2.5 text-white font-medium rounded-lg transition-colors"
                style={{ backgroundColor: 'var(--theme-primary)' }}
              >
                New Sale
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">POS Terminal</h1>
          <p className="text-slate-500 text-sm mt-1">Select products to build a sale</p>
        </div>
        <button
          onClick={() => setCartOpen(true)}
          className="md:hidden relative px-4 py-2.5 rounded-lg text-white font-medium flex items-center gap-2"
          style={{ backgroundColor: 'var(--theme-primary)' }}
        >
          <ShoppingCart className="w-5 h-5" />
          Cart
          {cart.length > 0 && (
            <span className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center">
              {cart.length}
            </span>
          )}
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
        <input
          id="pos-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products by name, SKU, or category... (press /)"
          className="w-full pl-12 pr-4 py-3 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
        />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Product Grid */}
        <div className="lg:col-span-2">
          {filteredProducts.length === 0 ? (
            <div className="bg-white rounded-2xl p-12 border border-slate-200 text-center text-slate-400">
              <Package className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p>{products.length === 0 ? 'No products yet. Add some in Inventory.' : 'No products match your search.'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {filteredProducts.map((product) => (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  disabled={product.stock <= 0}
                  className="bg-white rounded-xl p-4 border border-slate-200 hover:border-teal-400 hover:shadow-md transition-all text-left group disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <p className="font-medium text-slate-900 text-sm line-clamp-2 min-h-[2.5rem]">{product.name}</p>
                  <p className="text-lg font-bold mt-2" style={{ color: 'var(--theme-primary)' }}>{formatKES(product.price_cents)}</p>
                  <div className="flex items-center justify-between mt-2">
                    <span className={`text-xs ${product.stock <= product.reorder_level ? 'text-red-500 font-medium' : 'text-slate-400'}`}>
                      {product.stock} {product.unit}
                    </span>
                    <Plus className="w-4 h-4 text-slate-300 group-hover:text-teal-500 transition-colors" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Cart Panel (desktop) */}
        <div className={`bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col ${cartOpen ? 'fixed inset-0 z-40 rounded-none' : 'hidden lg:flex'} lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)]`}>
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <ShoppingCart className="w-5 h-5" /> Cart
              {cart.length > 0 && <span className="text-sm text-slate-400">({cart.length})</span>}
            </h2>
            {cartOpen && (
              <button onClick={() => setCartOpen(false)} className="lg:hidden text-slate-400">
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {cart.length === 0 ? (
              <div className="text-center py-8 text-slate-400">
                <ShoppingCart className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Cart is empty</p>
              </div>
            ) : (
              <div className="space-y-3">
                {cart.map((item, idx) => (
                  <div key={idx} className="flex items-start gap-2 p-3 rounded-lg bg-slate-50">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.product_name}</p>
                      <p className="text-xs text-slate-500">{formatKES(item.unit_price_cents)} each</p>
                      {bargainItemIdx === idx ? (
                        <div className="flex gap-1 mt-1">
                          <input
                            type="number"
                            value={bargainPrice || ''}
                            onChange={(e) => setBargainPrice(e.target.value)}
                            placeholder="New price"
                            className="w-24 px-2 py-1 text-xs border border-slate-300 rounded outline-none focus:ring-1 focus:ring-teal-500"
                          />
                          <button onClick={() => applyBargain(idx)} className="px-2 py-1 text-xs bg-teal-600 text-white rounded">OK</button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setBargainItemIdx(idx); setBargainPrice(String(item.unit_price_cents / 100)); }}
                          className="text-xs text-teal-600 hover:underline mt-0.5"
                        >
                          Bargain
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => updateQty(idx, -1)} className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-100">
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-8 text-center text-sm font-medium">{item.quantity}</span>
                      <button onClick={() => updateQty(idx, 1)} className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-100">
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-slate-900">{formatKES(item.line_total_cents)}</p>
                      <button onClick={() => removeItem(idx)} className="text-red-400 hover:text-red-600 mt-1">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {cart.length > 0 && (
            <div className="p-4 border-t border-slate-200 space-y-3">
              {/* Payment Method */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-2">Payment Method</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {payMethods.map((pm) => {
                    const Icon = pm.icon;
                    return (
                      <button
                        key={pm.id}
                        onClick={() => setPayMethod(pm.id)}
                        className={`flex flex-col items-center gap-1 py-2 rounded-lg border text-xs transition-all ${
                          payMethod === pm.id ? 'text-white border-transparent' : 'border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                        style={payMethod === pm.id ? { backgroundColor: 'var(--theme-primary)' } : {}}
                      >
                        <Icon className="w-4 h-4" />
                        {pm.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {payMethod === 'cash' && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Cash Received</label>
                  <input
                    type="number"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900"
                  />
                  {parseKES(cashReceived) >= totalCents && (
                    <p className="text-xs text-emerald-600 font-medium mt-1">Change: {formatKES(changeCents)}</p>
                  )}
                </div>
              )}

              {payMethod === 'mpesa' && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">M-Pesa Amount (leave 0 for exact)</label>
                  <input
                    type="number"
                    value={mpesaAmount}
                    onChange={(e) => setMpesaAmount(e.target.value)}
                    placeholder={String(totalCents / 100)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900"
                  />
                  <p className="text-xs text-slate-400 mt-1">Customer will receive STK push{business.paybill_till ? ` to ${business.paybill_till}` : ''}</p>
                </div>
              )}

              {payMethod === 'debt' && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Select Customer</label>
                  <select
                    value={selectedCustomer || ''}
                    onChange={(e) => setSelectedCustomer(e.target.value || null)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900 bg-white"
                  >
                    <option value="">Choose customer...</option>
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>{c.name} {c.phone ? `— ${c.phone}` : ''}</option>
                    ))}
                  </select>
                  {selectedCustomer && (
                    <p className="text-xs text-amber-600 mt-1">
                      Current debt: {formatKES(customers.find(c => c.id === selectedCustomer)?.balance_cents ?? 0)}
                    </p>
                  )}
                </div>
              )}

              {payMethod === 'split' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Cash</label>
                    <input
                      type="number"
                      value={splitCash}
                      onChange={(e) => setSplitCash(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">M-Pesa</label>
                    <input
                      type="number"
                      value={splitMpesa}
                      onChange={(e) => setSplitMpesa(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm text-slate-500">Total</span>
                  <span className="text-xl font-bold text-slate-900">{formatKES(totalCents)}</span>
                </div>
                <button
                  onClick={completeSale}
                  disabled={!canComplete || processing}
                  className="w-full py-3 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ backgroundColor: 'var(--theme-primary)' }}
                >
                  {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Check className="w-5 h-5" /> Complete Sale</>}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


