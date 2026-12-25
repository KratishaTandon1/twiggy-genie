import { useEffect, useState } from 'react';
import { Users, Copy, Check, Plus, Trash2, ShoppingBag, ShieldCheck, ArrowLeft, UtensilsCrossed } from 'lucide-react';
import { api, getStoredToken } from '../api';
import type { CartView, DishDetail, RestaurantSummary } from '../types';

export function GroupOrderPage({
  groupId,
  onImported,
  onExit,
}: {
  groupId: string;
  onImported: (cart: CartView) => void;
  onExit: () => void;
}) {
  const [data, setData] = useState<{
    group: {
      id: string;
      title: string;
      host_name: string;
      restaurant_id: string;
      restaurant_name: string;
      status: string;
      safety_rules: { diet: string; allergens: string[] };
    };
    restaurant: RestaurantSummary;
    dishes: DishDetail[];
    items: {
      id: string;
      member_name: string;
      dish_id: string;
      dish_name: string;
      unit_price: number;
      quantity: number;
      line_total: number;
    }[];
    subtotal: number;
  } | null>(null);
  const [memberName, setMemberName] = useState(() => localStorage.getItem('twiggy_group_name') || '');
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.getGroupOrder(groupId));
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Group order not found' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [groupId]);

  const handleAdd = async (dish: DishDetail) => {
    if (!memberName.trim()) {
      setToast({ type: 'err', text: 'Enter your name first so the host knows whose dish this is.' });
      return;
    }
    localStorage.setItem('twiggy_group_name', memberName.trim());
    setToast(null);
    try {
      await api.addGroupItem(groupId, memberName.trim(), dish.id, 1);
      setToast({ type: 'ok', text: `Added ${dish.name} for ${memberName.trim()}!` });
      await load();
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Blocked by group safety rules' });
    }
  };

  const handleRemove = async (itemId: string) => {
    await api.removeGroupItem(groupId, itemId);
    await load();
  };

  const handleImport = async () => {
    setImporting(true);
    setToast(null);
    try {
      const res = await api.importGroupOrder(groupId);
      onImported(res.cart);
      onExit();
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Only the host can import this cart.' });
    } finally {
      setImporting(false);
    }
  };

  const copyLink = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/?group=${groupId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isSignedIn = Boolean(getStoredToken());

  return (
    <div className="min-h-screen bg-stone-50 p-4 md:p-6">
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Twiggy Genie
          </button>
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-stone-900">
            <UtensilsCrossed className="w-4 h-4 text-orange-600" />
            Twiggy <span className="text-orange-600">Group Order</span>
          </div>
        </div>

        {loading && !data ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center text-xs text-stone-500">
            Loading group order…
          </div>
        ) : !data ? (
          <div className="bg-white rounded-2xl border border-red-200 p-10 text-center text-sm text-red-700">
            {toast?.text || 'Group order not found.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 space-y-4">
              <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200 px-2.5 py-0.5 rounded-full mb-1.5">
                      <Users className="w-3 h-3" /> Shared Group Cart
                    </div>
                    <h1 className="text-xl font-bold text-stone-900">{data.group.title}</h1>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Hosted by <strong>{data.group.host_name}</strong> · Ordering from{' '}
                      <strong>{data.group.restaurant_name}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={copyLink}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Link Copied!' : 'Copy Share Link'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3 py-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    Host safety guardrails enforced automatically: <strong>{data.group.safety_rules.diet}</strong>
                    {data.group.safety_rules.allergens.length > 0
                      ? ` · No ${data.group.safety_rules.allergens.join(', ')}`
                      : ''}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <label className="text-xs font-medium text-stone-600 shrink-0">Your name:</label>
                  <input
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="e.g. Rohan"
                    className="flex-1 max-w-xs px-3 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                {toast && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs font-medium border ${
                      toast.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {toast.text}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-stone-200 shadow-sm divide-y divide-stone-100">
                {data.dishes.map((d) => (
                  <div key={d.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-stone-900">
                        {d.name}{' '}
                        {d.jain_friendly && (
                          <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded ml-1">
                            Jain
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-stone-500 mt-0.5">
                        ₹{d.price} · {d.veg_type}
                        {d.allergens.length > 0 ? ` · Contains: ${d.allergens.join(', ')}` : ''}
                      </div>
                      {!d.safe_for_user && d.blocked_reason && (
                        <div className="text-[11px] font-medium text-red-600 mt-0.5">{d.blocked_reason}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={data.group.status !== 'OPEN'}
                      onClick={() => handleAdd(d)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 border transition ${
                        !d.safe_for_user
                          ? 'border-stone-200 bg-stone-100 text-stone-500 hover:bg-red-50 hover:text-red-700'
                          : 'border-orange-600 bg-orange-600 hover:bg-orange-700 text-white'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4">
              <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4 space-y-3 sticky top-4">
                <div className="flex items-center gap-2 font-bold text-sm text-stone-900">
                  <ShoppingBag className="w-4 h-4 text-orange-600" />
                  Group Cart ({data.items.length})
                </div>

                {data.items.length === 0 ? (
                  <p className="text-xs text-stone-400 py-6 text-center">
                    No dishes added yet. Share the link above with friends!
                  </p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {data.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-stone-50 border border-stone-200/80 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-stone-900">{item.dish_name}</div>
                          <div className="text-[11px] text-orange-700 font-medium">
                            Added by {item.member_name} · ₹{item.line_total}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemove(item.id)}
                          className="text-stone-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-stone-200 flex justify-between text-sm font-bold">
                  <span>Subtotal</span>
                  <span>₹{data.subtotal}</span>
                </div>

                {isSignedIn && data.items.length > 0 && (
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleImport}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-50"
                  >
                    {importing ? 'Importing…' : 'Host: Import All into My Cart'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
