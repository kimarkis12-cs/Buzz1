import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  User, 
  LogOut, 
  LayoutDashboard, 
  ShoppingCart, 
  Package, 
  Key, 
  MoreVertical,
  HelpCircle,
  FileText,
  UserCheck,
  Shield,
  Briefcase,
  Users
} from 'lucide-react';
import { db, seedDemoData } from './db';
import { User as UserType, Tenant, TillSession } from './types';
import { THEMES, applyThemeVariables, applyTenantTheme } from './themes';
import AuthView from './components/AuthView';
import POSView from './components/POSView';
import RestockView from './components/RestockView';
import TillView from './components/TillView';
import DashboardView from './components/DashboardView';
import ContactsView from './components/ContactsView';

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserType | null>(null);
  const [currentTenant, setCurrentTenant] = useState<Tenant | null>(null);
  const [currentTill, setCurrentTill] = useState<TillSession | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'pos' | 'restock' | 'till' | 'contacts'>('pos');
  const [loading, setLoading] = useState(true);

  // Cashier Drawer
  const [showCashierMoreDrawer, setShowCashierMoreDrawer] = useState(false);

  useEffect(() => {
    initApp();
  }, []);

  const initApp = async () => {
    try {
      setLoading(true);
      await seedDemoData(); // Seeding database
      
      // Auto-load demo tenant
      const tenant = await db.tenants.toCollection().first();
      const user = await db.users.where('role').equals('owner').first(); // default demo owner
      
      if (tenant && user) {
        setCurrentTenant(tenant);
        applyThemeVariables(tenant.themeId);
        
        // Auto-load john cashier's till session
        const till = await db.tills.where('id').equals('till-john-session-1').first();
        if (till) {
          setCurrentTill(till);
        }
      }
    } catch (err) {
      console.error('Database initialization failed:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAuthSuccess = async (user: UserType, tenant: Tenant) => {
    setCurrentUser(user);
    setCurrentTenant(tenant);
    applyThemeVariables(tenant.themeId);

    // Load or create till session
    const till = await db.tills.where('tenantId').equals(tenant.id).first();
    if (till) {
      setCurrentTill(till);
    } else {
      const newTill: TillSession = {
        id: 'till-session-' + Math.random().toString(36).substring(2, 8),
        cashierId: user.id,
        cashierName: user.name,
        openedAt: new Date().toISOString(),
        openingFloat: 3000,
        status: 'OPEN',
        tenantId: tenant.id
      };
      await db.tills.add(newTill);
      setCurrentTill(newTill);
    }

    // Set responsive active tab based on role
    if (user.role === 'cashier') {
      setActiveTab('pos');
    } else {
      setActiveTab('dashboard');
    }
  };

  const handleRefreshMetrics = async () => {
    if (currentTenant) {
      const freshTenant = await db.tenants.get(currentTenant.id);
      if (freshTenant) {
        setCurrentTenant(freshTenant);
      }
    }
    if (currentTill) {
      const freshTill = await db.tills.get(currentTill.id);
      if (freshTill) {
        setCurrentTill(freshTill);
      }
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setShowCashierMoreDrawer(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-300 space-y-4">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-emerald-500"></div>
        <p className="text-sm font-mono text-slate-400">Loading BuzzNa D74 Enterprise Database...</p>
      </div>
    );
  }

  if (!currentUser || !currentTenant || !currentTill) {
    return <AuthView onAuthSuccess={handleAuthSuccess} />;
  }

  const isCashier = currentUser.role === 'cashier';

  return (
    <div className="min-h-screen bg-slate-100/60 text-slate-900 flex flex-col md:flex-row transition-colors duration-300" id="app-workspace">
      
      {/* 1. Left Sidebar Navigation for Desktop */}
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col border-r border-slate-800 shrink-0 hidden md:flex" id="sidebar-nav">
        <div className="p-6 flex items-center gap-3 border-b border-slate-800/80" id="sidebar-header">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center font-bold text-white text-md">B</div>
          <span className="text-md font-bold tracking-tight text-white">{currentTenant.businessName}</span>
        </div>
        <nav className="flex-1 px-4 py-6 space-y-1" id="sidebar-nav-links">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-extrabold px-3 py-2">Core Systems</div>
          
          {!isCashier && (
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
                activeTab === 'dashboard' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" /> Dashboard & BOS
            </button>
          )}

          <button
            onClick={() => setActiveTab('pos')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              activeTab === 'pos' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <ShoppingCart className="w-4 h-4" /> POS Register
          </button>

          <button
            onClick={() => setActiveTab('restock')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              activeTab === 'restock' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Package className="w-4 h-4" /> Stock & Ledger
          </button>

          <button
            onClick={() => setActiveTab('contacts')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              activeTab === 'contacts' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" /> Contacts & Debt
          </button>

          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-extrabold px-3 py-2 mt-4">Operations</div>

          <button
            onClick={() => setActiveTab('till')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              activeTab === 'till' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Key className="w-4 h-4" /> Till & Shifts
          </button>
        </nav>

        {/* Sidebar Footer status */}
        <div className="p-4 mt-auto border-t border-slate-800 bg-slate-900/50">
          <div className="flex items-center gap-2 mb-2">
            <span className="status-dot bg-green-500"></span>
            <span className="text-[11px] font-medium text-slate-400 uppercase">Dexie Sync Active</span>
          </div>
          <div className="flex items-center gap-3 px-3 py-2.5 bg-slate-800 rounded-xl border border-slate-700">
            <div className="w-8 h-8 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center font-bold text-xs uppercase">
              {currentUser.name.slice(0, 2)}
            </div>
            <div className="truncate">
              <div className="text-xs font-semibold text-white truncate">{currentUser.name}</div>
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-tighter truncate">{currentUser.role}</div>
            </div>
          </div>
        </div>
      </aside>

      {/* 2. Main content block */}
      <div className="flex-1 flex flex-col min-w-0" id="main-frame">
        
        {/* Global Navigation Header (Acts as mobile navbar + desktop top toolbar) */}
        <header className="sticky top-0 z-40 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 shadow-sm" id="global-header">
          <div className="max-w-7xl mx-auto flex justify-between items-center" id="header-wrapper">
            
            <div className="flex items-center space-x-3.5" id="header-brand">
              <div className="p-2.5 bg-indigo-50 border border-indigo-100 rounded-xl md:hidden" id="logo-wrapper">
                <Building2 className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <h1 className="text-md font-bold tracking-tight text-slate-800 leading-none">
                  {currentTenant.businessName}
                </h1>
                <div className="flex items-center space-x-1.5 mt-1.5" id="user-role-badge">
                  <span className="text-[10px] uppercase font-extrabold px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded border border-indigo-100">
                    {currentUser.role}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    {currentTenant.businessType}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick action info badge */}
            <div className="hidden md:flex items-center space-x-4" id="header-title-desktop">
              <h2 className="text-sm font-bold text-slate-700 tracking-tight capitalize">
                {activeTab === 'dashboard' ? 'SaaS Overview' : activeTab === 'pos' ? 'POS Register' : activeTab === 'restock' ? 'Stock & Ledger' : 'Till & Shifts'}
              </h2>
              <div className="h-4 w-px bg-slate-200"></div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 bg-slate-100 rounded text-[10px] font-bold text-slate-500">RLS: ISOLATED</span>
                <span className="text-xs text-slate-400 font-mono">TENANT_ID: #{currentTenant.id.slice(0, 10).toUpperCase()}</span>
              </div>
            </div>

            {/* Session Profile and Log out */}
            <div className="flex items-center space-x-3" id="user-profile-controls">
              <div className="text-right hidden sm:block">
                <div className="text-xs font-bold text-slate-800">{currentUser.name}</div>
                <div className="text-[10px] text-slate-400">Active operator</div>
              </div>
              <button
                onClick={handleLogout}
                className="p-2 bg-slate-100 border border-slate-200 hover:bg-slate-200 text-slate-600 hover:text-slate-900 rounded-xl transition"
                id="btn-logout"
                title="Logout session"
              >
                <LogOut className="w-4.5 h-4.5" />
              </button>
            </div>

          </div>
        </header>

        {/* 3. Main Scrollable Space */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6" id="main-content-pane">
          
          {/* Cashier Mobile Morph Layout (Section 4 access morphing rule) */}
          {isCashier && (
            <div className="space-y-6 md:hidden" id="cashier-mobile-controls">
              <div className="grid grid-cols-1 gap-4" id="cashier-action-buttons">
                
                <button
                  onClick={() => setActiveTab('pos')}
                  className={`w-full py-6 rounded-3xl border-2 text-left px-6 transition flex items-center justify-between ${
                    activeTab === 'pos' 
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-md' 
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                  id="cashier-btn-sell"
                >
                  <div>
                    <h3 className="text-md font-extrabold flex items-center">
                      <ShoppingCart className="w-5 h-5 mr-2 text-indigo-600" /> Point of Sale [Sell]
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Open basket & record checkout sales immediately</p>
                  </div>
                  <span className="text-sm">➜</span>
                </button>

                <button
                  onClick={() => setActiveTab('restock')}
                  className={`w-full py-6 rounded-3xl border-2 text-left px-6 transition flex items-center justify-between ${
                    activeTab === 'restock' 
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-md' 
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                  id="cashier-btn-restock"
                >
                  <div>
                    <h3 className="text-md font-extrabold flex items-center">
                      <Package className="w-5 h-5 mr-2 text-indigo-600" /> Restock Ledger & Add Product
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Append STOCK_ADD ledger, lock baseline pricing</p>
                  </div>
                  <span className="text-sm">➜</span>
                </button>

                <button
                  onClick={() => setActiveTab('contacts')}
                  className={`w-full py-6 rounded-3xl border-2 text-left px-6 transition flex items-center justify-between ${
                    activeTab === 'contacts' 
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-md' 
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                  id="cashier-btn-contacts"
                >
                  <div>
                    <h3 className="text-md font-extrabold flex items-center">
                      <Users className="w-5 h-5 mr-2 text-indigo-600" /> Contacts & Debts [Manage]
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Track outstanding balances, credit limits, and wholesalers</p>
                  </div>
                  <span className="text-sm">➜</span>
                </button>

                <button
                  onClick={() => setActiveTab('till')}
                  className={`w-full py-6 rounded-3xl border-2 text-left px-6 transition flex items-center justify-between ${
                    activeTab === 'till' 
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-md' 
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                  id="cashier-btn-till"
                >
                  <div>
                    <h3 className="text-md font-extrabold flex items-center">
                      <Key className="w-5 h-5 mr-2 text-indigo-600" /> Shift Logs & Open/Close Till
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Audit shift cash, count drawer variance & close</p>
                  </div>
                  <span className="text-sm">➜</span>
                </button>

              </div>

              {/* Mobile bottom drawer trigger labeled [More] */}
              <div className="flex justify-center" id="more-drawer-trigger-container">
                <button
                  onClick={() => setShowCashierMoreDrawer(true)}
                  className="px-6 py-3.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-full text-xs font-bold text-indigo-300 flex items-center space-x-2"
                  id="cashier-btn-more-trigger"
                >
                  <MoreVertical className="w-4 h-4 text-indigo-400" />
                  <span>More Utilities</span>
                </button>
              </div>
            </div>
          )}

          {/* Regular screen routing views or active viewport */}
          <div className={`${isCashier ? 'hidden md:block' : ''}`} id="viewport-view">
            {activeTab === 'dashboard' && !isCashier && (
              <DashboardView 
                currentUser={currentUser} 
                currentTenant={currentTenant} 
                onThemeChanged={async (newThemeId) => {
                  setCurrentTenant(prev => prev ? { ...prev, themeId: newThemeId } : null);
                  if (currentTenant) {
                    const freshTenant = await db.tenants.get(currentTenant.id);
                    if (freshTenant) {
                      setCurrentTenant(freshTenant);
                      applyTenantTheme(freshTenant);
                    }
                  }
                }}
                onBrandingUpdated={async () => {
                  if (currentTenant) {
                    const freshTenant = await db.tenants.get(currentTenant.id);
                    if (freshTenant) {
                      setCurrentTenant(freshTenant);
                      applyTenantTheme(freshTenant);
                    }
                  }
                }}
              />
            )}

            {activeTab === 'pos' && (
              <POSView 
                currentUser={currentUser} 
                currentTill={currentTill} 
                onRefreshMetrics={handleRefreshMetrics}
              />
            )}

            {activeTab === 'restock' && (
              <RestockView 
                currentUser={currentUser} 
                onRefreshMetrics={handleRefreshMetrics}
              />
            )}

            {activeTab === 'contacts' && (
              <ContactsView 
                currentUser={currentUser} 
                onRefreshMetrics={handleRefreshMetrics}
              />
            )}

            {activeTab === 'till' && (
              <TillView 
                currentUser={currentUser} 
                currentTill={currentTill} 
                onTillStatusChanged={handleRefreshMetrics}
              />
            )}
          </div>

          {/* Cashier Mobile Inline View when active */}
          {isCashier && (
            <div className="md:hidden mt-6" id="cashier-mobile-viewport-container">
              {activeTab === 'pos' && (
                <POSView 
                  currentUser={currentUser} 
                  currentTill={currentTill} 
                  onRefreshMetrics={handleRefreshMetrics}
                />
              )}

              {activeTab === 'restock' && (
                <RestockView 
                  currentUser={currentUser} 
                  onRefreshMetrics={handleRefreshMetrics}
                />
              )}

              {activeTab === 'contacts' && (
                <ContactsView 
                  currentUser={currentUser} 
                  onRefreshMetrics={handleRefreshMetrics}
                />
              )}

              {activeTab === 'till' && (
                <TillView 
                  currentUser={currentUser} 
                  currentTill={currentTill} 
                  onTillStatusChanged={handleRefreshMetrics}
                />
              )}
            </div>
          )}

        </main>

        {/* 4. Desktop/Tablet Footer */}
        <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500 mt-auto px-4" id="app-footer">
          <p>© 2026 {currentTenant.businessName} • Powered by BuzzNa D74 Enterprise Operating System.</p>
          <p className="text-[10px] text-slate-400 mt-1 font-mono">Dexie Client Database Sandbox • Multi-Tenant Isolated Environment</p>
        </footer>

      </div>

      {/* 5. Mobile Drawer [More] for Cashiers */}
      {showCashierMoreDrawer && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-end justify-center select-none" id="drawer-backdrop">
          <div className="bg-slate-900 border-t border-slate-800 w-full rounded-t-3xl p-6 pb-10 space-y-5 animate-slide-up max-w-lg" id="drawer-content">
            
            <div className="flex justify-between items-center border-b border-slate-800 pb-3" id="drawer-header">
              <h3 className="text-md font-bold text-white flex items-center">
                <HelpCircle className="w-5 h-5 mr-2 text-indigo-400" /> Cashier Bottom Utilities
              </h3>
              <button 
                onClick={() => setShowCashierMoreDrawer(false)}
                className="text-slate-500 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4" id="drawer-body">
              <div className="bg-slate-950 border border-slate-850 p-4.5 rounded-2xl space-y-2" id="drawer-security-warning">
                <h4 className="text-xs font-bold text-amber-500 flex items-center">
                  <Shield className="w-4 h-4 mr-1.5" /> Back-Office Access Blocked (RBAC)
                </h4>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Your Cashier & Accountant credentials prevent you from opening Corporate configuration key setup dashboards or selecting alternative business branding themes. Contact owner for access.
                </p>
              </div>

              <div className="space-y-2.5" id="drawer-actions">
                <button
                  onClick={() => {
                    setShowCashierMoreDrawer(false);
                    alert("This POS is pre-configured to automatically back up to local IndexedDB.");
                  }}
                  className="w-full py-3 bg-slate-850 hover:bg-slate-800 text-slate-200 text-xs font-bold rounded-xl text-left px-4 flex justify-between"
                >
                  <span>Check Offline Sync Health</span>
                  <span className="text-emerald-400 font-mono text-[10px]">IndexedDB Active</span>
                </button>

                <button
                  onClick={() => {
                    setShowCashierMoreDrawer(false);
                    handleLogout();
                  }}
                  className="w-full py-3 bg-rose-950/20 hover:bg-rose-950/40 border border-rose-900/30 text-rose-300 text-xs font-bold rounded-xl text-left px-4"
                >
                  Change Sandbox User Session
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
