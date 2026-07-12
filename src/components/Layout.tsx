import { type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useAuth } from '../context/AuthContext';
import { Store, LayoutDashboard, ShoppingCart, Package, Users, Receipt, Settings as SettingsIcon, LogOut, Clock, TrendingUp, TrendingDown } from 'lucide-react';
import { formatKES, daysBetween } from '../lib/utils';

const NAV = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/pos', label: 'POS', icon: ShoppingCart },
  { path: '/inventory', label: 'Inventory', icon: Package },
  { path: '/crm', label: 'CRM', icon: Users },
  { path: '/sales', label: 'Sales', icon: Receipt },
  { path: '/expenses', label: 'Expenses', icon: TrendingDown },
  { path: '/shift', label: 'Shift', icon: Clock },
  { path: '/settings', label: 'Settings', icon: SettingsIcon },
];

export default function Layout({ children }: { children: ReactNode }) {
  const { business, role, signOut } = useAuth();
  const [location] = useLocation();

  if (!business) return null;

  const trialDaysLeft = Math.max(0, 14 - daysBetween(business.created_at));
  const isTrial = business.plan === 'trial';
  const isActive = business.activated_at !== null;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col fixed h-screen z-20 hidden md:flex">
        <div className="p-5 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--theme-primary, #0d9488)' }}>
              {business.logo_url ? (
                <img src={business.logo_url} alt="" className="w-full h-full rounded-xl object-cover" />
              ) : (
                <Store className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 text-sm truncate">{business.name}</p>
              <p className="text-xs text-slate-500 capitalize">{business.category}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV.map((item) => {
            const active = location === item.path || (item.path !== '/' && location.startsWith(item.path));
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                href={item.path}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  active ? 'text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
                style={active ? { backgroundColor: 'var(--theme-primary, #0d9488)' } : {}}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          {isTrial && !isActive && (
            <div className={`px-3 py-2 rounded-lg text-xs ${trialDaysLeft <= 3 ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
              Trial: {trialDaysLeft} day{trialDaysLeft !== 1 ? 's' : ''} left
            </div>
          )}
          {isActive && (
            <div className="px-3 py-2 rounded-lg text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
              <TrendingUp className="w-3 h-3" /> Active
            </div>
          )}
          <div className="flex items-center justify-between px-3">
            <div className="text-xs text-slate-500">
              <p className="font-medium text-slate-700 capitalize">{role}</p>
            </div>
            <button onClick={signOut} className="text-slate-400 hover:text-red-600 transition-colors" title="Sign out">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 flex justify-around py-2 z-30 md:hidden">
        {NAV.slice(0, 5).map((item) => {
          const active = location === item.path || (item.path !== '/' && location.startsWith(item.path));
          const Icon = item.icon;
          return (
            <Link key={item.path} href={item.path} className="flex flex-col items-center gap-0.5 px-2 py-1">
              <Icon className="w-5 h-5" style={active ? { color: 'var(--theme-primary, #0d9488)' } : { color: '#94a3b8' }} />
              <span className="text-[10px]" style={active ? { color: 'var(--theme-primary, #0d9488)', fontWeight: 600 } : { color: '#94a3b8' }}>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Main content */}
      <div className="flex-1 md:ml-64 pb-16 md:pb-0">
        <header className="sticky top-0 bg-white/80 backdrop-blur-sm border-b border-slate-200 z-10 px-4 md:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="md:hidden flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg text-white flex items-center justify-center" style={{ backgroundColor: 'var(--theme-primary, #0d9488)' }}>
                <Store className="w-4 h-4" />
              </div>
              <span className="font-semibold text-slate-900 text-sm truncate max-w-[150px]">{business.name}</span>
            </div>
            <div className="hidden md:block">
              <p className="text-xs text-slate-500">
                {new Date().toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Daily Target</p>
              <p className="text-sm font-semibold text-slate-900">{formatKES(business.daily_target_cents)}</p>
            </div>
          </div>
        </header>
        <main className="p-4 md:p-8 max-w-7xl mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
