import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { db, uid, type LocalSale } from '../lib/db';
import { formatKES, formatDateTime, isToday } from '../lib/utils';
import { generateReceiptPDF, printBluetooth } from '../lib/receipt';
import { useToast } from '../components/Toast';
import { Receipt, Search, Printer, RotateCcw, X, Check, AlertTriangle, ChevronRight, Bluetooth } from 'lucide-react';

export default function Sales() {
  const { business, role } = useAuth();
  const { toast } = useToast();
  const [sales, setSales] = useState<LocalSale[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'today' | 'refunded'>('all');
  const [selected, setSelected] = useState<LocalSale | null>(null);
  const [showRefund, setShowRefund] = useState<LocalSale | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [processing, setProcessing] = useState(false);

  async function load() {
    if (!business) return;
    const all = await db.sales.where({ business_id: business.id }).reverse().sortBy('created_at');
    setSales(all);
  }

  useEffect(() => { load(); }, [business]);

  const filtered = sales.filter(s => {
    if (filter === 'today' && !isToday(s.created_at)) return false;
    if (filter === 'refunded' && s.status === 'completed') return false;
    if (search && !s.receipt_no.toLowerCase().includes(search.toLowerCase()) &&
        !s.customer_name?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const totalRevenue = filtered.filter(s => s.status === 'completed').reduce((sum, s) => sum + s.total_cents, 0);
  const totalRefunded = filtered.filter(s => s.status === 'refunded').reduce((sum, s) => sum + s.total_cents, 0);

  async function processRefund() {
    if (!business || !showRefund) return;
    setProcessing(true);

    // Update sale status
    await db.sales.update(showRefund.id, { status: 'refunded', synced: false });

    // Create SALE_REFUND inventory events (return stock)
    const now = new Date().toISOString();
    for (const item of showRefund.items) {
      await db.inventoryEvents.put({
        id: uid(),
        business_id: business.id,
        product_id: item.product_id,
        event_type: 'SALE_REFUND',
        quantity_delta: item.quantity, // positive: stock returns
        ref_id: showRefund.id,
        note: `Refund: ${refundReason || 'Customer return'}`,
        synced: false,
        created_at: now,
      });
      // Restore local stock
      const product = await db.products.get(item.product_id);
      if (product) {
        await db.products.update(item.product_id, { stock: product.stock + item.quantity, synced: false });
      }
    }

    // If it was a debt sale, reduce customer balance
    if (showRefund.customer_id && showRefund.debt_cents > 0) {
      const cust = await db.customers.get(showRefund.customer_id);
      if (cust) {
        await db.customers.update(showRefund.customer_id, {
          balance_cents: Math.max(0, cust.balance_cents - showRefund.total_cents),
          synced: false,
        });
      }
    }

    setShowRefund(null);
    setRefundReason('');
    setProcessing(false);
    toast('Refund processed — stock returned and debt adjusted', 'success');
    await load();
    import('../lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
  }

  if (!business) return null;

  const canRefund = role === 'owner' || role === 'manager';

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Sales History</h1>
        <p className="text-slate-500 text-sm mt-1">View all transactions, print receipts, and process refunds</p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <p className="text-xs text-slate-500">Transactions</p>
          <p className="text-xl font-bold text-slate-900">{filtered.length}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <p className="text-xs text-slate-500">Revenue</p>
          <p className="text-xl font-bold text-emerald-600">{formatKES(totalRevenue)}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <p className="text-xs text-slate-500">Refunded</p>
          <p className="text-xl font-bold text-red-600">{formatKES(totalRefunded)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by receipt no or customer..."
            className="w-full pl-12 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-900"
          />
        </div>
        <div className="flex gap-1 p-1 bg-slate-100 rounded-xl">
          {(['all', 'today', 'refunded'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium capitalize transition-all ${
                filter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Sales List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-slate-200 text-center text-slate-400">
          <Receipt className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No sales found. Start selling from the POS terminal.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="divide-y divide-slate-100">
            {filtered.slice(0, 100).map((sale) => (
              <div
                key={sale.id}
                className="flex items-center gap-3 p-4 hover:bg-slate-50 cursor-pointer"
                onClick={() => setSelected(sale)}
              >
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                  sale.status === 'refunded' ? 'bg-red-50 text-red-600' : 'bg-teal-50 text-teal-600'
                }`}>
                  <Receipt className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{sale.receipt_no}</p>
                  <p className="text-xs text-slate-400">
                    {formatDateTime(sale.created_at)} · {sale.payment_method.toUpperCase()}
                    {sale.customer_name && ` · ${sale.customer_name}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className={`text-sm font-semibold ${sale.status === 'refunded' ? 'text-red-600 line-through' : 'text-slate-900'}`}>
                    {formatKES(sale.total_cents)}
                  </p>
                  {sale.status === 'refunded' && <p className="text-xs text-red-500">Refunded</p>}
                </div>
                <ChevronRight className="w-5 h-5 text-slate-300" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sale Detail Modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto animate-slide-up" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-900">Sale Details</h2>
              <button onClick={() => setSelected(null)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-sm text-slate-500">Receipt</span>
                <span className="text-sm font-medium text-slate-900">{selected.receipt_no}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-slate-500">Date</span>
                <span className="text-sm font-medium text-slate-900">{formatDateTime(selected.created_at)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-slate-500">Payment</span>
                <span className="text-sm font-medium text-slate-900 uppercase">{selected.payment_method}</span>
              </div>
              {selected.customer_name && (
                <div className="flex justify-between">
                  <span className="text-sm text-slate-500">Customer</span>
                  <span className="text-sm font-medium text-slate-900">{selected.customer_name}</span>
                </div>
              )}

              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs font-medium text-slate-500 mb-2">Items</p>
                <div className="space-y-2">
                  {selected.items.map((item, i) => (
                    <div key={i} className="flex justify-between text-sm">
                      <span className="text-slate-700">{item.quantity}x {item.product_name}</span>
                      <span className="text-slate-900 font-medium">{formatKES(item.line_total_cents)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-sm text-slate-500">Total</span>
                  <span className="text-lg font-bold text-slate-900">{formatKES(selected.total_cents)}</span>
                </div>
                {selected.cash_cents > 0 && (
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>Cash</span><span>{formatKES(selected.cash_cents)}</span>
                  </div>
                )}
                {selected.mpesa_cents > 0 && (
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>M-Pesa</span><span>{formatKES(selected.mpesa_cents)}</span>
                  </div>
                )}
                {selected.change_cents > 0 && (
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>Change</span><span>{formatKES(selected.change_cents)}</span>
                  </div>
                )}
                {selected.debt_cents > 0 && (
                  <div className="flex justify-between text-xs text-amber-600">
                    <span>Debt</span><span>{formatKES(selected.debt_cents)}</span>
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => generateReceiptPDF(selected, business)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" /> PDF
                </button>
                <button
                  onClick={async () => {
                    try {
                      await printBluetooth(selected, business);
                    } catch (err) {
                      toast(err instanceof Error ? err.message : 'Bluetooth print failed', 'error');
                    }
                  }}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg flex items-center justify-center gap-2"
                >
                  <Bluetooth className="w-4 h-4" /> Thermal
                </button>
                {canRefund && selected.status === 'completed' && (
                  <button
                    onClick={() => { setShowRefund(selected); setSelected(null); }}
                    className="flex-1 py-2.5 bg-red-50 hover:bg-red-100 text-red-700 font-medium rounded-lg flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" /> Refund
                  </button>
                )}
              </div>

              {selected.status === 'refunded' && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" /> This sale has been refunded.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {showRefund && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-red-700">Process Refund</h2>
              <button onClick={() => setShowRefund(null)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
                <p className="text-sm text-amber-700">
                  Refunding {showRefund.receipt_no} for {formatKES(showRefund.total_cents)}. Stock will be returned to inventory and customer debt (if any) will be reduced.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Refund Reason</label>
                <input
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="e.g. Customer return, damaged goods"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-red-500 text-slate-900"
                />
              </div>

              <div className="p-3 rounded-lg bg-slate-50">
                <p className="text-xs font-medium text-slate-500 mb-2">Items to return to stock:</p>
                {showRefund.items.map((item, i) => (
                  <div key={i} className="flex justify-between text-sm py-1">
                    <span className="text-slate-700">{item.quantity}x {item.product_name}</span>
                    <span className="text-slate-500">{formatKES(item.line_total_cents)}</span>
                  </div>
                ))}
              </div>

              <button
                onClick={processRefund}
                disabled={processing}
                className="w-full py-3 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {processing ? <Check className="w-5 h-5 animate-pulse" /> : <><RotateCcw className="w-5 h-5" /> Confirm Refund</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
