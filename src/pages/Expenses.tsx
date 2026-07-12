import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase, type Expense } from '../lib/supabase';
import { formatKES, formatDate, parseKES } from '../lib/utils';
import { useToast } from '../components/Toast';
import { Receipt, Plus, X, TrendingDown, Trash2, Calendar, Filter } from 'lucide-react';

const CATEGORIES = [
  { id: 'rent', label: 'Rent', color: 'bg-blue-100 text-blue-700' },
  { id: 'utilities', label: 'Utilities', color: 'bg-amber-100 text-amber-700' },
  { id: 'supplies', label: 'Supplies', color: 'bg-teal-100 text-teal-700' },
  { id: 'salaries', label: 'Salaries', color: 'bg-violet-100 text-violet-700' },
  { id: 'transport', label: 'Transport', color: 'bg-cyan-100 text-cyan-700' },
  { id: 'other', label: 'Other', color: 'bg-slate-100 text-slate-700' },
] as const;

export default function Expenses() {
  const { business, role } = useAuth();
  const { toast } = useToast();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [filterCat, setFilterCat] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  // Form
  const [category, setCategory] = useState<string>('supplies');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  async function load() {
    if (!business) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .eq('business_id', business.id)
      .order('expense_date', { ascending: false });
    if (error) {
      toast(`Failed to load expenses: ${error.message}`, 'error');
    } else {
      setExpenses(data as Expense[]);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [business]);

  const filtered = filterCat === 'all' ? expenses : expenses.filter(e => e.category === filterCat);

  const todayExpenses = expenses.filter(e => e.expense_date === new Date().toISOString().slice(0, 10));
  const todayTotal = todayExpenses.reduce((s, e) => s + e.amount_cents, 0);
  const monthTotal = expenses
    .filter(e => e.expense_date.startsWith(new Date().toISOString().slice(0, 7)))
    .reduce((s, e) => s + e.amount_cents, 0);

  async function saveExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!business) return;
    setSaving(true);
    const { data, error: err } = await supabase
      .from('expenses')
      .insert({
        business_id: business.id,
        category,
        description,
        amount_cents: parseKES(amount),
        expense_date: expenseDate,
      })
      .select()
      .single();
    if (err) {
      toast(`Failed to save: ${err.message}`, 'error');
    } else {
      toast('Expense recorded', 'success');
      setExpenses(prev => [data as Expense, ...prev]);
      setShowForm(false);
      setDescription('');
      setAmount('');
    }
    setSaving(false);
  }

  async function deleteExpense(id: string) {
    if (!confirm('Delete this expense record?')) return;
    const { error } = await supabase.from('expenses').delete().eq('id', id);
    if (error) {
      toast(`Delete failed: ${error.message}`, 'error');
    } else {
      toast('Expense deleted', 'success');
      setExpenses(prev => prev.filter(e => e.id !== id));
    }
  }

  if (!business) return null;
  const canEdit = role === 'owner' || role === 'manager';

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Expenses</h1>
          <p className="text-slate-500 text-sm mt-1">Track business expenses by category</p>
        </div>
        {canEdit && (
          <button
            onClick={() => setShowForm(true)}
            className="px-4 py-2.5 rounded-lg text-white font-medium flex items-center gap-2"
            style={{ backgroundColor: 'var(--theme-primary)' }}
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>
        )}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <p className="text-xs text-slate-500">Today</p>
          <p className="text-lg font-bold text-slate-900">{formatKES(todayTotal)}</p>
          <p className="text-xs text-slate-400">{todayExpenses.length} records</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <p className="text-xs text-slate-500">This Month</p>
          <p className="text-lg font-bold text-slate-900">{formatKES(monthTotal)}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <p className="text-xs text-slate-500">Total Records</p>
          <p className="text-lg font-bold text-slate-900">{expenses.length}</p>
        </div>
      </div>

      {/* Category filter */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <Filter className="w-4 h-4 text-slate-400 shrink-0" />
        <button
          onClick={() => setFilterCat('all')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
            filterCat === 'all' ? 'text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
          style={filterCat === 'all' ? { backgroundColor: 'var(--theme-primary)' } : {}}
        >
          All
        </button>
        {CATEGORIES.map(c => (
          <button
            key={c.id}
            onClick={() => setFilterCat(c.id)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
              filterCat === c.id ? 'text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
            style={filterCat === c.id ? { backgroundColor: 'var(--theme-primary)' } : {}}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="bg-white rounded-xl p-4 border border-slate-200 animate-pulse">
              <div className="h-5 bg-slate-100 rounded w-1/3 mb-2" />
              <div className="h-4 bg-slate-100 rounded w-1/4" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-slate-200 text-center text-slate-400">
          <TrendingDown className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No expenses recorded yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(e => {
            const cat = CATEGORIES.find(c => c.id === e.category);
            return (
              <div key={e.id} className="bg-white rounded-xl p-4 border border-slate-200 hover:shadow-sm transition-shadow flex items-center gap-3 group">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${cat?.color ?? 'bg-slate-100 text-slate-600'}`}>
                  <Receipt className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-900 truncate">{e.description}</p>
                  <p className="text-xs text-slate-400 flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> {formatDate(e.expense_date)}
                    <span className="mx-1">·</span>
                    <span className="capitalize">{e.category}</span>
                  </p>
                </div>
                <p className="text-sm font-semibold text-slate-900">{formatKES(e.amount_cents)}</p>
                {canEdit && (
                  <button
                    onClick={() => deleteExpense(e.id)}
                    className="p-1.5 rounded text-slate-300 hover:text-red-500 hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add Expense Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-900">Add Expense</h2>
              <button onClick={() => setShowForm(false)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveExpense} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Category</label>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORIES.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategory(c.id)}
                      className={`px-3 py-2 rounded-lg text-sm font-medium border transition-all ${
                        category === c.id ? 'border-transparent text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                      style={category === c.id ? { backgroundColor: 'var(--theme-primary)' } : {}}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Description</label>
                <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Shop rent for July" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Amount (KES)</label>
                  <input type="number" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Date</label>
                  <input type="date" required value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                </div>
              </div>
              <button type="submit" disabled={saving} className="w-full py-2.5 text-white font-medium rounded-lg flex items-center justify-center gap-2 disabled:opacity-50" style={{ backgroundColor: 'var(--theme-primary)' }}>
                {saving ? 'Saving...' : 'Save Expense'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
