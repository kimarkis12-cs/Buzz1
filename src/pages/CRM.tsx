import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { db, uid, type LocalCustomer } from '../lib/db';
import { formatKES, formatDate, parseKES, daysBetween } from '../lib/utils';
import { Users, Plus, Search, X, Phone, ArrowUpRight, ArrowDownRight, User, Truck, AlertCircle } from 'lucide-react';

type Tab = 'customers' | 'suppliers';

export default function CRM() {
  const { business } = useAuth();
  const [tab, setTab] = useState<Tab>('customers');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [contacts, setContacts] = useState<LocalCustomer[]>([]);

  // Form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');

  // Payment form
  const [payContact, setPayContact] = useState<LocalCustomer | null>(null);
  const [payAmount, setPayAmount] = useState('');

  async function load() {
    if (!business) return;
    const all = await db.customers.where({ business_id: business.id }).toArray();
    all.sort((a, b) => a.name.localeCompare(b.name));
    setContacts(all);
  }

  useEffect(() => { load(); }, [business]);

  const filtered = contacts.filter(c =>
    c.type === tab &&
    (!search || c.name.toLowerCase().includes(search.toLowerCase()) || c.phone?.includes(search))
  );

  const totalDebt = contacts.filter(c => c.type === 'customer').reduce((s, c) => s + Math.max(0, c.balance_cents), 0);
  const totalOwed = contacts.filter(c => c.type === 'supplier').reduce((s, c) => s + Math.max(0, -c.balance_cents), 0);

  async function saveContact(e: React.FormEvent) {
    e.preventDefault();
    if (!business) return;
    const id = uid();
    const isSupplier = tab === 'suppliers';
    const opening = parseKES(openingBalance);
    await db.customers.put({
      id,
      business_id: business.id,
      name,
      phone: phone || null,
      type: isSupplier ? 'supplier' : 'customer',
      balance_cents: isSupplier ? -opening : opening,
      credit_limit_cents: parseKES(creditLimit),
      synced: false,
      created_at: new Date().toISOString(),
    });
    setShowForm(false);
    setName(''); setPhone(''); setCreditLimit(''); setOpeningBalance('');
    await load();
    import('../lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
  }

  async function recordPayment() {
    if (!business || !payContact) return;
    const amount = parseKES(payAmount);
    if (amount <= 0) return;
    // For customers: payment reduces what they owe (positive balance goes down)
    // For suppliers: payment reduces what we owe (negative balance goes up toward 0)
    const newBalance = payContact.type === 'customer'
      ? payContact.balance_cents - amount
      : payContact.balance_cents + amount;
    await db.customers.update(payContact.id, { balance_cents: newBalance, synced: false });
    setPayContact(null);
    setPayAmount('');
    await load();
    import('../lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
  }

  if (!business) return null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">CRM</h1>
          <p className="text-slate-500 text-sm mt-1">Customers, suppliers, and debt tracking</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="px-4 py-2.5 rounded-lg text-white font-medium flex items-center gap-2"
          style={{ backgroundColor: 'var(--theme-primary)' }}
        >
          <Plus className="w-4 h-4" /> Add {tab === 'customers' ? 'Customer' : 'Supplier'}
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4 text-amber-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Customers Owe You</p>
              <p className="text-lg font-bold text-slate-900">{formatKES(totalDebt)}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center">
              <ArrowDownRight className="w-4 h-4 text-red-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">You Owe Suppliers</p>
              <p className="text-lg font-bold text-slate-900">{formatKES(totalOwed)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        <button
          onClick={() => setTab('customers')}
          className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-all ${tab === 'customers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
        >
          <User className="w-4 h-4" /> Customers
        </button>
        <button
          onClick={() => setTab('suppliers')}
          className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-all ${tab === 'suppliers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
        >
          <Truck className="w-4 h-4" /> Suppliers
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${tab}...`}
          className="w-full pl-12 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-900"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-slate-200 text-center text-slate-400">
          <Users className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No {tab} yet. Add your first {tab === 'customers' ? 'customer' : 'supplier'}.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => {
            const isCustomer = c.type === 'customer';
            const owesUs = c.balance_cents > 0;
            const overdue = isCustomer && c.balance_cents > 0 && daysBetween(c.created_at) > 7;
            return (
              <div key={c.id} className="bg-white rounded-2xl p-5 border border-slate-200 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isCustomer ? 'bg-teal-50 text-teal-600' : 'bg-slate-100 text-slate-600'}`}>
                      {isCustomer ? <User className="w-5 h-5" /> : <Truck className="w-5 h-5" />}
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      {c.phone && <p className="text-xs text-slate-400 flex items-center gap-1"><Phone className="w-3 h-3" />{c.phone}</p>}
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">Balance</p>
                  <p className={`text-lg font-bold ${owesUs ? 'text-amber-600' : c.balance_cents < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                    {formatKES(Math.abs(c.balance_cents))}
                  </p>
                  <p className="text-xs text-slate-400">
                    {owesUs ? (isCustomer ? 'Owes you' : 'You owe') : c.balance_cents < 0 ? (isCustomer ? 'You owe them' : 'They owe you') : 'Settled'}
                  </p>
                  {overdue && (
                    <p className="text-xs text-red-600 flex items-center gap-1 mt-1">
                      <AlertCircle className="w-3 h-3" /> Overdue {daysBetween(c.created_at)} days
                    </p>
                  )}
                  {c.credit_limit_cents > 0 && isCustomer && (
                    <p className="text-xs text-slate-400">Credit limit: {formatKES(c.credit_limit_cents)}</p>
                  )}
                  <p className="text-xs text-slate-400">Since {formatDate(c.created_at)}</p>
                </div>
                {Math.abs(c.balance_cents) > 0 && (
                  <button
                    onClick={() => setPayContact(c)}
                    className="w-full mt-3 py-2 text-sm font-medium rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors"
                  >
                    Record Payment
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add Contact Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-900">Add {tab === 'customers' ? 'Customer' : 'Supplier'}</h2>
              <button onClick={() => setShowForm(false)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveContact} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Name</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Phone (optional)</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              {tab === 'customers' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Credit Limit (KES)</label>
                  <input type="number" step="0.01" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  {tab === 'customers' ? 'Opening Debt (they owe you)' : 'Opening Balance (you owe them)'} (KES)
                </label>
                <input type="number" step="0.01" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              <button type="submit" className="w-full py-2.5 text-white font-medium rounded-lg" style={{ backgroundColor: 'var(--theme-primary)' }}>
                Add {tab === 'customers' ? 'Customer' : 'Supplier'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {payContact && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-900">Record Payment</h2>
              <button onClick={() => setPayContact(null)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-sm text-slate-500 mb-1">{payContact.name}</p>
            <p className="text-lg font-bold text-slate-900 mb-4">Balance: {formatKES(Math.abs(payContact.balance_cents))}</p>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Payment Amount (KES)</label>
                <input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              <button onClick={recordPayment} className="w-full py-2.5 text-white font-medium rounded-lg" style={{ backgroundColor: 'var(--theme-primary)' }}>
                Record Payment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
