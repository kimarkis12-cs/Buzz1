import { useEffect, lazy, Suspense } from 'react';
import { Route, Switch, Redirect } from 'wouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/Toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import Layout from './components/Layout';
import Auth from './pages/Auth';
import { pullFromRemote } from './lib/sync';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const POS = lazy(() => import('./pages/POS'));
const Inventory = lazy(() => import('./pages/Inventory'));
const CRM = lazy(() => import('./pages/CRM'));
const Sales = lazy(() => import('./pages/Sales'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Shift = lazy(() => import('./pages/Shift'));
const Settings = lazy(() => import('./pages/Settings'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30000, retry: 1 },
  },
});

function PageLoader() {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="w-10 h-10 border-4 border-slate-200 border-t-[var(--theme-primary,#0d9488)] rounded-full animate-spin" />
    </div>
  );
}

function ThemeApplier() {
  const { business } = useAuth();
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', business?.theme ?? 'default');
  }, [business?.theme]);
  return null;
}

function ProtectedRoutes() {
  const { session, loading, business } = useAuth();

  useEffect(() => {
    if (business && session) {
      pullFromRemote(business.id).catch(() => {});
      const interval = setInterval(() => {
        import('./lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
      }, 30000);
      return () => clearInterval(interval);
    }
  }, [business?.id, session]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-500 text-sm">Loading BuzzNa D74...</p>
        </div>
      </div>
    );
  }

  if (!session || !business) return <Auth />;

  return (
    <Layout>
      <ErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Switch>
            <Route path="/" component={Dashboard} />
            <Route path="/pos" component={POS} />
            <Route path="/inventory" component={Inventory} />
            <Route path="/crm" component={CRM} />
            <Route path="/sales" component={Sales} />
            <Route path="/expenses" component={Expenses} />
            <Route path="/shift" component={Shift} />
            <Route path="/settings" component={Settings} />
            <Route><Redirect to="/" /></Route>
          </Switch>
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <ThemeApplier />
            <ProtectedRoutes />
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
