import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase, BUSINESS_CATEGORIES, type BusinessCategory } from '../lib/supabase';
import { Store, Eye, EyeOff, ArrowRight, Check, Loader2, AlertCircle } from 'lucide-react';

export default function Auth() {
  const { refreshBusiness } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Registration fields
  const [bizName, setBizName] = useState('');
  const [category, setCategory] = useState<BusinessCategory>('Retail Shop');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [paybill, setPaybill] = useState('');
  const [plan, setPlan] = useState<'monthly' | 'yearly'>('monthly');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    const { error: err } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password: loginPassword,
    });
    if (err) {
      setError(err.message);
      setLoading(false);
    } else {
      await refreshBusiness();
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    const { data: authData, error: authErr } = await supabase.auth.signUp({
      email: ownerEmail,
      password,
    });

    if (authErr) {
      setError(authErr.message);
      setLoading(false);
      return;
    }

    const userId = authData.user?.id;
    if (!userId) {
      setError('Failed to create account.');
      setLoading(false);
      return;
    }

    const bizId = crypto.randomUUID();
    const { error: bizErr } = await supabase.from('businesses').insert({
      id: bizId,
      name: bizName,
      category,
      owner_email: ownerEmail,
      owner_name: ownerName,
      phone,
      paybill_till: paybill || null,
      plan,
      theme: 'default',
    });

    if (bizErr) {
      setError(`Business creation failed: ${bizErr.message}`);
      setLoading(false);
      return;
    }

    const { error: memberErr } = await supabase.from('business_members').insert({
      business_id: bizId,
      user_id: userId,
      role: 'owner',
    });

    if (memberErr) {
      setError(`Membership failed: ${memberErr.message}`);
      setLoading(false);
      return;
    }

    // Send welcome email via edge function
    try {
      await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/welcome-email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ email: ownerEmail, businessName: bizName, ownerName }),
      });
    } catch {
      // non-blocking
    }

    setSuccess('Account created! A welcome email has been sent. You can now sign in.');
    setMode('login');
    setLoginEmail(ownerEmail);
    setLoading(false);
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50 to-slate-100 p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-teal-600 text-white mb-4 shadow-lg shadow-teal-600/20">
            <Store className="w-8 h-8" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900">BuzzNa D74</h1>
          <p className="text-slate-500 mt-2">Zero-attendance POS for Kenyan MSMEs</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/50 p-8 border border-slate-100">
          <div className="flex gap-1 p-1 bg-slate-100 rounded-xl mb-6">
            <button
              onClick={() => { setMode('login'); setError(''); setSuccess(''); }}
              className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-all ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => { setMode('register'); setError(''); setSuccess(''); }}
              className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-all ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Register Business
            </button>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">
              <Check className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
                  placeholder="owner@business.com"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full px-4 py-2.5 pr-11 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Sign In <ArrowRight className="w-4 h-4" /></>}
              </button>
              <p className="text-center text-sm text-slate-500">
                New business? <button type="button" onClick={() => setMode('register')} className="text-teal-600 font-medium hover:underline">Register here</button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Business Name</label>
                <input
                  required
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
                  placeholder="e.g. Mama Mercy General Shop"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Business Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as BusinessCategory)}
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900 bg-white"
                >
                  {BUSINESS_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Owner Name</label>
                  <input
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
                    placeholder="Jane Doe"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Phone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
                    placeholder="0712 345 678"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Owner Email</label>
                <input
                  type="email"
                  required
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
                  placeholder="owner@business.com"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
                  placeholder="Min 6 characters"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">M-Pesa Paybill / Till (optional)</label>
                <input
                  value={paybill}
                  onChange={(e) => setPaybill(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none transition-all text-slate-900"
                  placeholder="e.g. 542542 / 174379"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Billing Plan</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPlan('monthly')}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      plan === 'monthly' ? 'border-teal-500 bg-teal-50 ring-1 ring-teal-500' : 'border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <p className="font-semibold text-slate-900 text-sm">Monthly</p>
                    <p className="text-xs text-slate-500">14-day free trial</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlan('yearly')}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      plan === 'yearly' ? 'border-teal-500 bg-teal-50 ring-1 ring-teal-500' : 'border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <p className="font-semibold text-slate-900 text-sm">Yearly</p>
                    <p className="text-xs text-slate-500">Save 2 months</p>
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                A 14-day free trial starts immediately. After the trial, you'll receive an activation key from our team to continue using BuzzNa D74.
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Create Business <ArrowRight className="w-4 h-4" /></>}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-xs text-slate-400 mt-6">
          Works offline. Your data syncs automatically when you're online.
        </p>
      </div>
    </div>
  );
}
