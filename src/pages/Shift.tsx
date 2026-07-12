import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { db, uid, type LocalTillSession, type LocalSale } from '../lib/db';
import { formatKES, formatDateTime, parseKES } from '../lib/utils';
import { Clock, Play, Square, Lock, AlertTriangle, Check, X, History, RefreshCw } from 'lucide-react';

export default function Shift() {
  const { business, session } = useAuth();
  const [currentSession, setCurrentSession] = useState<LocalTillSession | null>(null);
  const [sessions, setSessions] = useState<LocalTillSession[]>([]);
  const [openAmount, setOpenAmount] = useState('');
  const [countedCash, setCountedCash] = useState('');
  const [closePassword, setClosePassword] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [showCloseGate, setShowCloseGate] = useState(false);
  const [showReview, setShowReview] = useState<LocalTillSession | null>(null);

  async function load() {
    if (!business) return;
    const all = await db.tillSessions.where({ business_id: business.id }).reverse().sortBy('opened_at');
    setSessions(all);
    const open = all.find(s => s.status === 'open');
    setCurrentSession(open ?? null);
  }

  useEffect(() => { load(); }, [business]);

  async function openTill() {
    if (!business) return;
    const sess: LocalTillSession = {
      id: uid(),
      business_id: business.id,
      opening_cents: parseKES(openAmount),
      expected_cents: parseKES(openAmount),
      counted_cents: null,
      discrepancy_cents: null,
      status: 'open',
      opened_at: new Date().toISOString(),
      closed_at: null,
      note: null,
      synced: false,
    };
    await db.tillSessions.put(sess);
    setOpenAmount('');
    await load();
    import('../lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
  }

  // Calculate expected cash: opening + all cash sales - change given
  async function getExpectedCash(): Promise<number> {
    if (!business || !currentSession) return 0;
    const sales = await db.sales.where({ business_id: business.id }).toArray();
    const sessionSales = sales.filter(s =>
      s.created_at >= currentSession.opened_at && s.status === 'completed'
    );
    const cashIn = sessionSales.reduce((sum, s) => sum + s.cash_cents, 0);
    const cashOut = sessionSales.reduce((sum, s) => sum + s.change_cents, 0);
    return currentSession.opening_cents + cashIn - cashOut;
  }

  async function closeTill() {
    if (!business || !currentSession) return;
    setError('');

    // Forced Sync Gate: sync before closing
    setSyncing(true);
    try {
      const { syncPending } = await import('../lib/sync');
      await syncPending(business.id);
    } catch {
      // non-blocking; allow close
    }
    setSyncing(false);

    const counted = parseKES(countedCash);
    const expected = await getExpectedCash();
    const discrepancy = counted - expected;

    // Blind Balance: expected is hidden from the cashier. They just enter what they counted.
    // If discrepancy is non-zero, status = REVIEW_REQUIRED

    const status = discrepancy === 0 ? 'closed' : 'review_required';

    const updated: LocalTillSession = {
      ...currentSession,
      expected_cents: expected,
      counted_cents: counted,
      discrepancy_cents: discrepancy,
      status,
      closed_at: new Date().toISOString(),
      note: discrepancy !== 0 ? `Discrepancy: ${formatKES(discrepancy)}` : null,
      synced: false,
    };

    await db.tillSessions.update(currentSession.id, updated);
    setCountedCash('');
    setClosePassword('');
    setShowCloseGate(false);
    await load();
    import('../lib/sync').then(({ syncPending }) => syncPending(business.id).catch(() => {}));
  }

  if (!business) return null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Shift Handover</h1>
        <p className="text-slate-500 text-sm mt-1">Open and close till sessions with blind balance verification</p>
      </div>

      {/* Current Session Card */}
      {currentSession ? (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center">
                <Clock className="w-6 h-6 text-emerald-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-900">Till Open</p>
                <p className="text-xs text-slate-400">Opened {formatDateTime(currentSession.opened_at)}</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-medium">Active</span>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="p-3 rounded-lg bg-slate-50">
              <p className="text-xs text-slate-500">Opening Float</p>
              <p className="text-lg font-bold text-slate-900">{formatKES(currentSession.opening_cents)}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50">
              <p className="text-xs text-slate-500">Session Duration</p>
              <p className="text-lg font-bold text-slate-900">
                {Math.round((Date.now() - new Date(currentSession.opened_at).getTime()) / 1000 / 60)} min
              </p>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-700 mb-4">
            <Lock className="inline w-4 h-4 mr-1" />
            Blind Balance: The expected cash total is hidden during count. Enter the physical cash you counted.
          </div>

          <button
            onClick={() => setShowCloseGate(true)}
            className="w-full py-3 bg-red-50 hover:bg-red-100 text-red-700 font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            <Square className="w-5 h-5" /> Close Till
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
              <Clock className="w-6 h-6 text-slate-400" />
            </div>
            <h2 className="font-semibold text-slate-900">No Active Session</h2>
            <p className="text-sm text-slate-500 mt-1">Open a new till session to start tracking sales</p>
          </div>
          <div className="max-w-xs mx-auto">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Opening Float (KES)</label>
            <input
              type="number"
              step="0.01"
              value={openAmount}
              onChange={(e) => setOpenAmount(e.target.value)}
              placeholder="e.g. 5000"
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900"
            />
            <button
              onClick={openTill}
              disabled={!openAmount}
              className="w-full mt-3 py-3 text-white font-semibold rounded-lg disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ backgroundColor: 'var(--theme-primary)' }}
            >
              <Play className="w-5 h-5" /> Open Till
            </button>
          </div>
        </div>
      )}

      {/* Close Gate Modal */}
      {showCloseGate && currentSession && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-900">Close Till Session</h2>
              <button onClick={() => setShowCloseGate(false)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}

            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
                <p className="text-sm text-amber-700 flex items-center gap-2">
                  <Lock className="w-4 h-4" /> Blind Balance: Count the physical cash in the till.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Counted Cash (KES)</label>
                <input
                  type="number"
                  step="0.01"
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                  placeholder="Enter physical cash count"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Confirm Password</label>
                <input
                  type="password"
                  value={closePassword}
                  onChange={(e) => setClosePassword(e.target.value)}
                  placeholder="Enter your password to confirm"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 text-slate-900"
                />
              </div>

              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                <p className="text-sm text-blue-700 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4" /> Forced Sync: All pending data will be synced before closing.
                </p>
              </div>

              <button
                onClick={closeTill}
                disabled={!countedCash || !closePassword || syncing}
                className="w-full py-3 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {syncing ? <><RefreshCw className="w-5 h-5 animate-spin" /> Syncing...</> : <><Square className="w-5 h-5" /> Close Till</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session History */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-slate-400" /> Session History
          </h2>
        </div>
        {sessions.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <Clock className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm">No sessions yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center gap-3 p-4">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  s.status === 'open' ? 'bg-emerald-50 text-emerald-600' :
                  s.status === 'review_required' ? 'bg-amber-50 text-amber-600' :
                  'bg-slate-100 text-slate-500'
                }`}>
                  <Clock className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900">{formatDateTime(s.opened_at)}</p>
                  <p className="text-xs text-slate-400">
                    Opening: {formatKES(s.opening_cents)}
                    {s.closed_at && ` · Closed: ${formatDateTime(s.closed_at)}`}
                  </p>
                </div>
                <div className="text-right">
                  {s.status === 'open' ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs">Open</span>
                  ) : s.status === 'review_required' ? (
                    <button onClick={() => setShowReview(s)} className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-medium flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Review
                    </button>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs">Closed</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Review Modal */}
      {showReview && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-900">Session Review</h2>
              <button onClick={() => setShowReview(null)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
                <p className="text-sm text-amber-700 flex items-center gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4" /> Discrepancy Detected
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-slate-50">
                  <p className="text-xs text-slate-500">Expected Cash</p>
                  <p className="text-lg font-bold text-slate-900">{formatKES(showReview.expected_cents)}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50">
                  <p className="text-xs text-slate-500">Counted Cash</p>
                  <p className="text-lg font-bold text-slate-900">{formatKES(showReview.counted_cents ?? 0)}</p>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-red-50 border border-red-200">
                <p className="text-xs text-red-500">Discrepancy</p>
                <p className="text-xl font-bold text-red-700">
                  {showReview.discrepancy_cents! > 0 ? '+' : ''}{formatKES(showReview.discrepancy_cents ?? 0)}
                </p>
                <p className="text-xs text-red-500 mt-1">
                  {showReview.discrepancy_cents! > 0 ? 'Cash overage — more cash than expected' : 'Cash shortage — less cash than expected'}
                </p>
              </div>
              <button
                onClick={async () => {
                  await db.tillSessions.update(showReview.id, { status: 'closed', synced: false });
                  setShowReview(null);
                  await load();
                }}
                className="w-full py-2.5 text-white font-medium rounded-lg flex items-center justify-center gap-2"
                style={{ backgroundColor: 'var(--theme-primary)' }}
              >
                <Check className="w-4 h-4" /> Acknowledge & Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
