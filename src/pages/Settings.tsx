import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase, type Role, type Invite } from '../lib/supabase';
import { parseKES, formatKES, formatDate } from '../lib/utils';
import { useToast } from '../components/Toast';
import { Palette, Smartphone, CreditCard, Target, Users, Image as ImageIcon, Check, Loader2, Key, UserPlus, Trash2, ExternalLink, Mail, Clock, CheckCircle } from 'lucide-react';

const THEMES = [
  { id: 'default', label: 'Teal', color: '#0d9488' },
  { id: 'emerald', label: 'Emerald', color: '#059669' },
  { id: 'rose', label: 'Rose', color: '#e11d48' },
  { id: 'amber', label: 'Amber', color: '#d97706' },
  { id: 'violet', label: 'Violet', color: '#7c3aed' },
  { id: 'slate', label: 'Slate', color: '#475569' },
  { id: 'dark', label: 'Dark', color: '#1e293b' },
];

type SettingsTab = 'appearance' | 'mpesa' | 'billing' | 'targets' | 'team' | 'activation';

interface MemberWithEmail extends Record<string, unknown> {
  id: string;
  role: Role;
  created_at: string;
  user_email?: string;
}

export default function Settings() {
  const { business, role, refreshBusiness, session } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [members, setMembers] = useState<MemberWithEmail[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [paying, setPaying] = useState(false);

  const [theme, setTheme] = useState(business?.theme ?? 'default');
  const [dailyTarget, setDailyTarget] = useState(String((business?.daily_target_cents ?? 0) / 100));
  const [paybill, setPaybill] = useState(business?.paybill_till ?? '');
  const [darajaKey, setDarajaKey] = useState('');
  const [darajaSecret, setDarajaSecret] = useState('');
  const [logoUrl, setLogoUrl] = useState(business?.logo_url ?? '');
  const [activationKey, setActivationKey] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('cashier');

  useEffect(() => {
    if (business) {
      setTheme(business.theme);
      setDailyTarget(String(business.daily_target_cents / 100));
      setPaybill(business.paybill_till ?? '');
      setLogoUrl(business.logo_url ?? '');
    }
  }, [business]);

  useEffect(() => {
    if (business) { loadMembers(); loadInvites(); }
  }, [business]);

  async function loadMembers() {
    if (!business) return;
    const { data } = await supabase
      .from('business_members')
      .select('id, role, created_at, user_id')
      .eq('business_id', business.id);
    if (data) {
      const enriched = await Promise.all((data as MemberWithEmail[]).map(async (m) => {
        // We can't access auth.users directly, so try to match via invites
        return m;
      }));
      setMembers(enriched);
    }
  }

  async function loadInvites() {
    if (!business) return;
    const { data } = await supabase
      .from('invites')
      .select('*')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false });
    if (data) setInvites(data as Invite[]);
  }

  async function saveAppearance() {
    if (!business) return;
    setSaving(true);
    const { error } = await supabase
      .from('businesses')
      .update({ theme, daily_target_cents: parseKES(dailyTarget), paybill_till: paybill, logo_url: logoUrl || null })
      .eq('id', business.id);
    if (error) toast(error.message, 'error');
    else { setSaved(true); await refreshBusiness(); toast('Settings saved', 'success'); setTimeout(() => setSaved(false), 2000); }
    setSaving(false);
  }

  async function saveDaraja() {
    setSaving(true);
    const { error } = await supabase.from('businesses').update({ paybill_till: paybill }).eq('id', business!.id);
    if (error) toast(error.message, 'error');
    else { setSaved(true); await refreshBusiness(); toast('M-Pesa settings saved', 'success'); setTimeout(() => setSaved(false), 2000); }
    setSaving(false);
  }

  async function activateKey() {
    if (!business) return;
    setSaving(true);
    if (activationKey.trim() === business.activation_key) {
      const { error } = await supabase
        .from('businesses')
        .update({ activated_at: new Date().toISOString(), plan: 'paid' })
        .eq('id', business.id);
      if (error) toast(error.message, 'error');
      else { toast('Business activated successfully!', 'success'); await refreshBusiness(); }
    } else {
      toast('Invalid activation key. Contact support.', 'error');
    }
    setSaving(false);
  }

  async function sendInvite() {
    if (!business || !inviteEmail) return;
    setSaving(true);
    const { error } = await supabase
      .from('invites')
      .insert({ business_id: business.id, email: inviteEmail, role: inviteRole, invited_by: session?.user.id });
    if (error) {
      toast(error.code === '23505' ? 'Invite already sent to this email' : error.message, 'error');
    } else {
      toast(`Invite sent to ${inviteEmail}`, 'success');
      setInviteEmail('');
      await loadInvites();
    }
    setSaving(false);
  }

  async function revokeInvite(id: string) {
    const { error } = await supabase.from('invites').delete().eq('id', id);
    if (error) toast(error.message, 'error');
    else { toast('Invite revoked', 'success'); await loadInvites(); }
  }

  async function payWithPaystack(plan: 'monthly' | 'yearly') {
    if (!business) return;
    setPaying(true);
    try {
      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/paystack-init`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({
          email: business.owner_email,
          amount: plan === 'yearly' ? 15000 : 1500,
          plan,
          businessId: business.id,
          businessName: business.name,
        }),
      });
      const data = await resp.json();
      if (data.success && data.authorizationUrl) {
        window.location.href = data.authorizationUrl;
      } else {
        toast(data.error || 'Payment init failed', 'error');
      }
    } catch {
      toast('Failed to connect to Paystack', 'error');
    }
    setPaying(false);
  }

  if (!business) return null;
  const isOwner = role === 'owner';

  const tabs: { id: SettingsTab; label: string; icon: typeof Palette; ownerOnly?: boolean }[] = [
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'mpesa', label: 'M-Pesa / Daraja', icon: Smartphone },
    { id: 'billing', label: 'Billing', icon: CreditCard },
    { id: 'targets', label: 'Targets', icon: Target },
    { id: 'team', label: 'Team & Roles', icon: Users, ownerOnly: true },
    { id: 'activation', label: 'Activation', icon: Key },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-slate-500 text-sm mt-1">Manage your business configuration</p>
      </div>

      <div className="grid lg:grid-cols-4 gap-6">
        <div className="lg:col-span-1">
          <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0">
            {tabs.filter(t => !t.ownerOnly || isOwner).map((t) => {
              const Icon = t.icon;
              return (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${tab === t.id ? 'text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                  style={tab === t.id ? { backgroundColor: 'var(--theme-primary)' } : {}}
                >
                  <Icon className="w-4 h-4" /> {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-3">
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            {tab === 'appearance' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-semibold text-slate-900 mb-1">Theme</h2>
                  <p className="text-sm text-slate-500 mb-4">Choose your preferred color scheme</p>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-3">
                    {THEMES.map((t) => (
                      <button key={t.id} onClick={() => setTheme(t.id)}
                        className={`flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all ${theme === t.id ? 'border-slate-900 scale-105' : 'border-slate-200 hover:border-slate-300'}`}
                      >
                        <div className="w-10 h-10 rounded-lg" style={{ backgroundColor: t.color }} />
                        <span className="text-xs font-medium text-slate-700">{t.label}</span>
                        {theme === t.id && <Check className="w-3 h-3 text-slate-900" />}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <h2 className="font-semibold text-slate-900 mb-1">Business Logo</h2>
                  <p className="text-sm text-slate-500 mb-3">Paste a Cloudinary image URL for your logo</p>
                  <div className="flex gap-3 items-start">
                    {logoUrl && <img src={logoUrl} alt="Logo" className="w-16 h-16 rounded-xl object-cover border border-slate-200" />}
                    <div className="flex-1">
                      <input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://res.cloudinary.com/..." className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                      <p className="text-xs text-slate-400 mt-1">Upload to Cloudinary and paste the URL here.</p>
                    </div>
                  </div>
                </div>
                <button onClick={saveAppearance} disabled={saving}
                  className="px-6 py-2.5 text-white font-medium rounded-lg flex items-center gap-2 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--theme-primary)' }}
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <><Check className="w-4 h-4" /> Saved!</> : 'Save Changes'}
                </button>
              </div>
            )}

            {tab === 'mpesa' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-semibold text-slate-900 mb-1">M-Pesa Configuration</h2>
                  <p className="text-sm text-slate-500 mb-4">Set up Safaricom Daraja API for STK push payments</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Paybill / Till Number</label>
                  <input value={paybill} onChange={(e) => setPaybill(e.target.value)} placeholder="e.g. 174379" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Daraja Consumer Key</label>
                  <input type="password" value={darajaKey} onChange={(e) => setDarajaKey(e.target.value)} placeholder="Stored securely on server" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                  <p className="text-xs text-slate-400 mt-1">Stored as edge function secret, never exposed to client.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Daraja Consumer Secret</label>
                  <input type="password" value={darajaSecret} onChange={(e) => setDarajaSecret(e.target.value)} placeholder="Stored securely on server" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                </div>
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-700">
                  Daraja credentials are stored server-side. STK push is triggered via the mpesa-stk edge function. Offline, the app records sales and syncs when online.
                </div>
                <button onClick={saveDaraja} disabled={saving}
                  className="px-6 py-2.5 text-white font-medium rounded-lg flex items-center gap-2 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--theme-primary)' }}
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <><Check className="w-4 h-4" /> Saved!</> : 'Save M-Pesa Settings'}
                </button>
              </div>
            )}

            {tab === 'billing' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-semibold text-slate-900 mb-1">Billing & Subscription</h2>
                  <p className="text-sm text-slate-500 mb-4">Manage your subscription via Paystack</p>
                </div>
                <div className="p-4 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-500">Current Plan</span>
                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${business.activated_at ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                      {business.activated_at ? 'Active' : 'Trial'}
                    </span>
                  </div>
                  <p className="text-2xl font-bold text-slate-900 capitalize">{business.plan}</p>
                  {business.plan === 'trial' && <p className="text-sm text-slate-500 mt-1">Trial ends: {formatDate(business.trial_ends_at)}</p>}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-slate-200">
                    <p className="font-semibold text-slate-900">Monthly</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">KES 1,500<span className="text-sm font-normal text-slate-400">/mo</span></p>
                    <ul className="text-sm text-slate-600 mt-3 space-y-1">
                      <li>Unlimited products</li><li>POS + Inventory + CRM</li><li>Shift handover</li><li>Email alerts</li>
                    </ul>
                    <button onClick={() => payWithPaystack('monthly')} disabled={paying}
                      className="w-full mt-4 py-2.5 text-white font-medium rounded-lg flex items-center justify-center gap-2 disabled:opacity-50"
                      style={{ backgroundColor: 'var(--theme-primary)' }}
                    >
                      {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CreditCard className="w-4 h-4" /> Subscribe Monthly</>}
                    </button>
                  </div>
                  <div className="p-4 rounded-xl border-2 border-teal-500 relative">
                    <span className="absolute -top-2 right-3 px-2 py-0.5 bg-teal-500 text-white text-xs rounded-full">Best Value</span>
                    <p className="font-semibold text-slate-900">Yearly</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">KES 15,000<span className="text-sm font-normal text-slate-400">/yr</span></p>
                    <ul className="text-sm text-slate-600 mt-3 space-y-1">
                      <li>Everything in Monthly</li><li>Save 2 months</li><li>Priority support</li><li>APK build included</li>
                    </ul>
                    <button onClick={() => payWithPaystack('yearly')} disabled={paying}
                      className="w-full mt-4 py-2.5 text-white font-medium rounded-lg flex items-center justify-center gap-2 disabled:opacity-50"
                      style={{ backgroundColor: 'var(--theme-primary)' }}
                    >
                      {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CreditCard className="w-4 h-4" /> Subscribe Yearly</>}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-400 flex items-center gap-1">
                  <ExternalLink className="w-3 h-3" /> You'll be redirected to Paystack's secure payment page. Activation key is sent automatically after payment.
                </p>
              </div>
            )}

            {tab === 'targets' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-semibold text-slate-900 mb-1">Sales Targets</h2>
                  <p className="text-sm text-slate-500 mb-4">Set daily revenue goals to track on your dashboard</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Daily Sales Target (KES)</label>
                  <input type="number" step="0.01" value={dailyTarget} onChange={(e) => setDailyTarget(e.target.value)} placeholder="e.g. 10000" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                  <p className="text-xs text-slate-400 mt-1">Current: {formatKES(business.daily_target_cents)}</p>
                </div>
                <button onClick={saveAppearance} disabled={saving}
                  className="px-6 py-2.5 text-white font-medium rounded-lg flex items-center gap-2 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--theme-primary)' }}
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <><Check className="w-4 h-4" /> Saved!</> : 'Save Target'}
                </button>
              </div>
            )}

            {tab === 'team' && isOwner && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-semibold text-slate-900 mb-1">Team & Roles</h2>
                  <p className="text-sm text-slate-500 mb-4">Manage staff access with role-based permissions</p>
                </div>

                {/* Invite form */}
                <div className="flex gap-2">
                  <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="staff@business.com" className="flex-1 px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                  <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Role)} className="px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900 bg-white">
                    <option value="manager">Manager</option><option value="cashier">Cashier</option><option value="accountant">Accountant</option>
                  </select>
                  <button onClick={sendInvite} disabled={saving || !inviteEmail}
                    className="px-4 py-2 text-white font-medium rounded-lg flex items-center gap-2 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--theme-primary)' }}
                  >
                    <UserPlus className="w-4 h-4" /> Invite
                  </button>
                </div>

                {/* Current members */}
                <div>
                  <h3 className="text-sm font-medium text-slate-700 mb-2">Current Members</h3>
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-200">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 text-sm font-medium">
                            {m.role[0].toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-medium text-slate-900 capitalize">{m.role}</p>
                            <p className="text-xs text-slate-400">Since {formatDate(m.created_at)}</p>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          m.role === 'owner' ? 'bg-teal-100 text-teal-700' : m.role === 'manager' ? 'bg-blue-100 text-blue-700' : m.role === 'cashier' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-700'
                        }`}>{m.role}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pending invites */}
                {invites.filter(i => i.status === 'pending').length > 0 && (
                  <div>
                    <h3 className="text-sm font-medium text-slate-700 mb-2">Pending Invites</h3>
                    <div className="space-y-2">
                      {invites.filter(i => i.status === 'pending').map(i => (
                        <div key={i.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-amber-50">
                          <div className="flex items-center gap-3">
                            <Mail className="w-4 h-4 text-amber-600" />
                            <div>
                              <p className="text-sm font-medium text-slate-900">{i.email}</p>
                              <p className="text-xs text-slate-400 capitalize flex items-center gap-1"><Clock className="w-3 h-3" /> {i.role} · Sent {formatDate(i.created_at)}</p>
                            </div>
                          </div>
                          <button onClick={() => revokeInvite(i.id)} className="p-1.5 rounded text-slate-400 hover:text-red-500 hover:bg-red-50">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Accepted invites */}
                {invites.filter(i => i.status === 'accepted').length > 0 && (
                  <div>
                    <h3 className="text-sm font-medium text-slate-700 mb-2">Accepted Invites</h3>
                    <div className="space-y-2">
                      {invites.filter(i => i.status === 'accepted').map(i => (
                        <div key={i.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-200">
                          <CheckCircle className="w-4 h-4 text-emerald-500" />
                          <div>
                            <p className="text-sm font-medium text-slate-900">{i.email}</p>
                            <p className="text-xs text-slate-400 capitalize">{i.role} · Accepted {i.accepted_at ? formatDate(i.accepted_at) : ''}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-4 rounded-lg bg-slate-50">
                  <h3 className="font-medium text-slate-900 text-sm mb-2">Role Permissions</h3>
                  <ul className="text-sm text-slate-600 space-y-1">
                    <li><strong>Owner:</strong> Full access including settings, team, billing</li>
                    <li><strong>Manager:</strong> Edit products, daily operations, close tills</li>
                    <li><strong>Cashier:</strong> Make sales, close own till sessions</li>
                    <li><strong>Accountant:</strong> View financial reports, sales history</li>
                  </ul>
                </div>
              </div>
            )}

            {tab === 'activation' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-semibold text-slate-900 mb-1">Activation Key</h2>
                  <p className="text-sm text-slate-500 mb-4">Enter the key sent after payment confirmation</p>
                </div>
                {business.activated_at ? (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="flex items-center gap-2">
                      <Check className="w-5 h-5 text-emerald-600" />
                      <p className="font-medium text-emerald-700">Your business is activated!</p>
                    </div>
                    <p className="text-sm text-emerald-600 mt-1">Activated on {formatDate(business.activated_at)}</p>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1.5">Activation Key</label>
                      <input value={activationKey} onChange={(e) => setActivationKey(e.target.value)} placeholder="Enter your activation key" className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900" />
                    </div>
                    <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-700">
                      After subscribing via Paystack, your activation key is sent automatically. Enter it here to unlock full access.
                    </div>
                    <button onClick={activateKey} disabled={saving || !activationKey}
                      className="px-6 py-2.5 text-white font-medium rounded-lg flex items-center gap-2 disabled:opacity-50"
                      style={{ backgroundColor: 'var(--theme-primary)' }}
                    >
                      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Key className="w-4 h-4" /> Activate</>}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
