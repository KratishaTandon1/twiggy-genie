import { useEffect, useState } from 'react';
import { X, ShieldCheck, ShieldAlert, RefreshCw, Lock } from 'lucide-react';
import { api } from '../api';

interface SecEvent {
  id: string;
  event_type: string;
  details_json: string;
  created_at: string;
}

const BADGE_MAP: Record<string, { label: string; color: string }> = {
  PROMPT_INJECTION_NEUTRALIZED: { label: 'Injection Blocked', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  ALLERGEN_VIOLATION: { label: 'Allergen Blocked', color: 'bg-red-100 text-red-800 border-red-200' },
  DIET_VIOLATION: { label: 'Diet Blocked', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  RESTAURANT_CLOSED: { label: 'Closed Kitchen Blocked', color: 'bg-stone-200 text-stone-800 border-stone-300' },
  HIGH_VALUE_RECONFIRM_REQUIRED: { label: '₹2,000+ Gate Triggered', color: 'bg-purple-100 text-purple-800 border-purple-200' },
  INVALID_CONFIRMATION: { label: 'Invalid Confirm ID', color: 'bg-red-100 text-red-800 border-red-200' },
  CONSUMED_CONFIRMATION: { label: 'Replay Blocked', color: 'bg-red-100 text-red-800 border-red-200' },
  EXPIRED_CONFIRMATION: { label: 'Expired Confirm ID', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  CART_MISMATCH: { label: 'Cart Tamper Blocked', color: 'bg-red-100 text-red-800 border-red-200' },
};

export function SecurityModal({ onClose }: { onClose: () => void }) {
  const [events, setEvents] = useState<SecEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getSecurityEvents();
      setEvents(res.events);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-stone-900">Guardrails & Security Audit Log</h2>
              <p className="text-[11px] text-stone-500">Live blocks & neutralized prompt injections for your session.</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={load}
              className="p-1.5 rounded-lg border border-stone-200 bg-white text-stone-500 hover:text-stone-900"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-500">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-3">
          {loading ? (
            <div className="text-center py-8 text-xs text-stone-500">Loading security events…</div>
          ) : events.length === 0 ? (
            <div className="text-center py-10 text-stone-500 space-y-2">
              <Lock className="w-8 h-8 mx-auto opacity-35 text-emerald-600" />
              <p className="text-sm font-semibold text-stone-700">No guardrail blocks yet</p>
              <p className="text-xs max-w-xs mx-auto">
                Try browsing a restaurant with an injected description (like <code>R007</code> or <code>R023</code>) or trying to add an allergen/non-veg item—every block appears here live.
              </p>
            </div>
          ) : (
            events.map((ev) => {
              const badge = BADGE_MAP[ev.event_type] ?? {
                label: ev.event_type,
                color: 'bg-stone-100 text-stone-700 border-stone-200',
              };
              let details: Record<string, unknown> = {};
              try {
                details = JSON.parse(ev.details_json || '{}');
              } catch {
                details = {};
              }
              return (
                <div key={ev.id} className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.color}`}>
                      <ShieldAlert className="w-3 h-3" />
                      {badge.label}
                    </span>
                    <span className="text-[10px] text-stone-400">
                      {new Date(ev.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <pre className="text-[10px] font-mono text-stone-700 bg-white rounded-lg p-2 border border-stone-200 overflow-x-auto whitespace-pre-wrap break-words">
                    {JSON.stringify(details, null, 2)}
                  </pre>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
