import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Business, BusinessMember, Role } from '../lib/supabase';

interface AuthContextValue {
  session: Session | null;
  loading: boolean;
  business: Business | null;
  membership: BusinessMember | null;
  role: Role | null;
  signOut: () => Promise<void>;
  refreshBusiness: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  loading: true,
  business: null,
  membership: null,
  role: null,
  signOut: async () => {},
  refreshBusiness: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [business, setBusiness] = useState<Business | null>(null);
  const [membership, setMembership] = useState<BusinessMember | null>(null);

  async function loadBusiness(userId: string) {
    const { data: member } = await supabase
      .from('business_members')
      .select('*, businesses(*)')
      .eq('user_id', userId)
      .maybeSingle();

    if (member) {
      setMembership(member as BusinessMember);
      setBusiness((member as { businesses: Business }).businesses as Business);
    } else {
      setBusiness(null);
      setMembership(null);
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) {
        loadBusiness(data.session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
      if (sess) {
        (async () => {
          await loadBusiness(sess.user.id);
          setLoading(false);
        })();
      } else {
        setBusiness(null);
        setMembership(null);
        setLoading(false);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    setBusiness(null);
    setMembership(null);
  };

  const refreshBusiness = async () => {
    if (session) await loadBusiness(session.user.id);
  };

  return (
    <AuthContext.Provider value={{
      session, loading, business, membership,
      role: membership?.role ?? null,
      signOut, refreshBusiness,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
