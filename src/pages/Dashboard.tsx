import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/db';
import { formatKES, formatTime, isToday } from '../lib/utils';
import { TrendingUp, DollarSign, Package, AlertTriangle, ShoppingCart, ArrowUpRight, Receipt } from 'lucide-react';
import { Link } from 'wouter';

interface KPIData {
  todaySales: number;
  todayCount: number;
  todayProfit: number;
  totalDebt: number;
  lowStockCount: number;
  recentSales: { id: string; receipt_no: string; total_cents: number; payment_method: string; created_at: string; status: string }[];
}

export default function Dashboard() {
  const { business } = useAuth();
  const [data, setData] = useState<KPIData>({
    todaySales: 0, todayCount: 0, todayProfit: 0, totalDebt: 0, lowStockCount: 0, recentSales: [],
  });
  const [targetProgress, setTargetProgress] = useState(0);

  useEffect(() => {
    if (!business) return;
    (async () => {
      const sales = await db.sales.where({ business_id: business.id }).reverse().sortBy('created_at');
      const todaySales = sales.filter(s => isToday(s.created_at));
      const todayRevenue = todaySales.reduce((sum, s) => sum + s.total_cents, 0);

      const products = await db.products.where({ business_id: business.id }).toArray();
      let todayProfit = 0;
      for (const s of todaySales) {
        for (const item of s.items) {
          const product = products.find(p => p.id === item.product_id);
          if (product) {
            todayProfit += item.line_total_cents - (product.cost_cents * item.quantity);
          }
        }
      }

      const customers = await db.customers.where({ business_id: business.id }).toArray();
      const totalDebt = customers.filter(c => c.type === 'customer').reduce((sum, c) => sum + Math.max(0, c.balance_cents), 0);

      const lowStockCount = products.filter(p => p.active && p.stock <= p.reorder_level).length;

      setData({
        todaySales: todayRevenue,
        todayCount: todaySales.length,
        todayProfit,
        totalDebt,
        lowStockCount,
        recentSales: sales.slice(0, 8),
      });

      if (business.daily_target_cents > 0) {
        setTargetProgress(Math.min(100, (todayRevenue / business.daily_target_cents) * 100));
      }
    })();
  }, [business]);

  if (!business) return null;

  const kpis = [
    {
      label: "Today's Sales",
      value: formatKES(data.todaySales),
      icon: DollarSign,
      color: 'bg-teal-50 text-teal-700',
      sub: `${data.todayCount} transactions`,
    },
    {
      label: "Today's Profit",
      value: formatKES(data.todayProfit),
      icon: TrendingUp,
      color: 'bg-emerald-50 text-emerald-700',
      sub: data.todayProfit >= 0 ? 'Profit' : 'Loss',
    },
    {
      label: 'Unpaid Debts',
      value: formatKES(data.totalDebt),
      icon: Receipt,
      color: 'bg-amber-50 text-amber-700',
      sub: 'Customer balances',
    },
    {
      label: 'Low Stock Items',
      value: String(data.lowStockCount),
      icon: AlertTriangle,
      color: data.lowStockCount > 0 ? 'bg-red-50 text-red-700' : 'bg-slate-50 text-slate-600',
      sub: data.lowStockCount > 0 ? 'Needs restocking' : 'All stocked',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="text-slate-500 text-sm mt-1">Overview of your business performance</p>
      </div>

      {/* Target Progress */}
      {business.daily_target_cents > 0 && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-sm text-slate-500">Daily Target Progress</p>
              <p className="text-lg font-semibold text-slate-900">
                {formatKES(data.todaySales)} <span className="text-slate-400 font-normal">/ {formatKES(business.daily_target_cents)}</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold" style={{ color: targetProgress >= 100 ? '#16a34a' : 'var(--theme-primary)' }}>
                {targetProgress.toFixed(0)}%
              </p>
              {targetProgress >= 100 && <p className="text-xs text-emerald-600 font-medium">Target reached!</p>}
            </div>
          </div>
          <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${targetProgress}%`, backgroundColor: 'var(--theme-primary, #0d9488)' }}
            />
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${kpi.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <p className="text-sm text-slate-500">{kpi.label}</p>
              <p className="text-xl font-bold text-slate-900 mt-1">{kpi.value}</p>
              <p className="text-xs text-slate-400 mt-1">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Recent Sales */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-900">Recent Sales</h2>
            <Link href="/sales" className="text-sm font-medium hover:underline" style={{ color: 'var(--theme-primary)' }}>
              View all
            </Link>
          </div>
          {data.recentSales.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <ShoppingCart className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p>No sales yet. Start selling from the POS.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.recentSales.map((sale) => (
                <div key={sale.id} className="flex items-center justify-between p-3 rounded-lg hover:bg-slate-50 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <Receipt className="w-4 h-4 text-slate-500" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{sale.receipt_no}</p>
                      <p className="text-xs text-slate-400">{formatTime(sale.created_at)} · {sale.payment_method}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-slate-900">{formatKES(sale.total_cents)}</p>
                    {sale.status === 'refunded' && <p className="text-xs text-red-500">Refunded</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions / Alerts */}
        <div className="space-y-4">
          {data.lowStockCount > 0 && (
            <div className="bg-amber-50 rounded-2xl p-5 border border-amber-200">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <h3 className="font-semibold text-amber-900">Stock Alerts</h3>
              </div>
              <p className="text-sm text-amber-700">
                {data.lowStockCount} product{data.lowStockCount !== 1 ? 's' : ''} at or below reorder level.
              </p>
              <Link href="/inventory" className="inline-flex items-center gap-1 text-sm font-medium text-amber-700 mt-2 hover:underline">
                Review stock <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
          )}

          {data.totalDebt > 0 && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
              <div className="flex items-center gap-2 mb-2">
                <Receipt className="w-5 h-5 text-amber-500" />
                <h3 className="font-semibold text-slate-900">Outstanding Debt</h3>
              </div>
              <p className="text-2xl font-bold text-slate-900">{formatKES(data.totalDebt)}</p>
              <Link href="/crm" className="inline-flex items-center gap-1 text-sm font-medium mt-2 hover:underline" style={{ color: 'var(--theme-primary)' }}>
                Manage debts <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
          )}

          <Link href="/pos" className="block bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-all group">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white" style={{ backgroundColor: 'var(--theme-primary)' }}>
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 group-hover:text-[var(--theme-primary)] transition-colors">Open POS</h3>
                <p className="text-xs text-slate-500">Start a new sale</p>
              </div>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
