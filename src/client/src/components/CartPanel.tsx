import { useState } from 'react';
import {
  ShoppingBag,
  Minus,
  Plus,
  Trash2,
  MapPin,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { api } from '../api';
import type { CartView, OrderPreview, OrderRecord } from '../types';

interface CartPanelProps {
  cart: CartView | null;
  onCartUpdate: (cart: CartView) => void;
  onOrderPlaced: (order: OrderRecord) => void;
}

export function CartPanel({ cart, onCartUpdate, onOrderPlaced }: CartPanelProps) {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQty = async (dishId: string, nextQty: number) => {
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      const updated = await api.updateCartQty(dishId, nextQty);
      onCartUpdate(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update quantity');
    }
  };

  const handleClear = async () => {
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      onCartUpdate(await api.clearCart());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear cart');
    }
  };

  const handlePreview = async () => {
    setError(null);
    setLoading(true);
    try {
      const p = await api.previewOrder();
      setPreview(p);
      setHighValueAck(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not preview order');
    } finally {
      setLoading(false);
    }
  };

  const handlePlace = async () => {
    if (!preview) return;
    setError(null);
    setLoading(true);
    try {
      const order = await api.placeOrder(preview.confirmation_id, highValueAck);
      setPreview(null);
      setHighValueAck(false);
      onOrderPlaced(order);
      onCartUpdate(await api.getCart());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place order');
    } finally {
      setLoading(false);
    }
  };

  const empty = !cart || cart.items.length === 0;

  return (
    <div className="flex flex-col h-full bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between bg-stone-50/80">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-orange-600" />
          <h2 className="text-sm font-bold text-stone-900">Live Cart</h2>
          {!empty && (
            <span className="text-[11px] font-semibold bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full">
              {cart.item_count}
            </span>
          )}
        </div>
        {!empty && (
          <button
            type="button"
            onClick={handleClear}
            className="text-[11px] text-stone-500 hover:text-red-600 flex items-center gap-1 font-medium"
          >
            <Trash2 className="w-3 h-3" /> Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {empty ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-stone-400 py-10">
            <ShoppingBag className="w-10 h-10 mb-2 opacity-40" />
            <p className="text-sm font-medium text-stone-600">Your cart is empty</p>
            <p className="text-xs mt-1 max-w-[200px]">
              Ask Genie to find dishes or add items from the Explore tab.
            </p>
          </div>
        ) : (
          <>
            <div className="rounded-xl bg-stone-50 border border-stone-200/80 p-3">
              <div className="text-xs font-bold text-stone-900">{cart.restaurant_name}</div>
              <div className="flex items-center gap-3 text-[11px] text-stone-500 mt-1">
                {cart.eta_minutes !== null && (
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-orange-500" /> {cart.eta_minutes} mins
                  </span>
                )}
                {cart.distance_km !== null && <span>{cart.distance_km} km</span>}
              </div>
              <div className="flex items-start gap-1 text-[11px] text-stone-500 mt-1.5">
                <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-stone-400" />
                <span className="line-clamp-2">{cart.delivery_address}</span>
              </div>
            </div>

            <div className="space-y-2">
              {cart.items.map((item) => (
                <div
                  key={item.dish_id}
                  className="flex items-start justify-between gap-2 p-2.5 rounded-xl border border-stone-200/70 bg-white"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-sm border shrink-0 flex items-center justify-center ${
                          item.veg_type === 'veg'
                            ? 'border-emerald-600'
                            : item.veg_type === 'egg'
                              ? 'border-amber-500'
                              : 'border-red-600'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.veg_type === 'veg'
                              ? 'bg-emerald-600'
                              : item.veg_type === 'egg'
                                ? 'bg-amber-500'
                                : 'bg-red-600'
                          }`}
                        />
                      </span>
                      <span className="text-xs font-semibold text-stone-900 truncate">{item.name}</span>
                    </div>
                    <div className="text-[11px] text-stone-500 mt-0.5">
                      ₹{item.unit_price} each{item.jain_friendly ? ' · Jain' : ''}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <div className="flex items-center border border-stone-200 rounded-lg bg-stone-50">
                      <button
                        type="button"
                        onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                        className="p-1 text-stone-600 hover:text-orange-600"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2 text-xs font-bold text-stone-900">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                        className="p-1 text-stone-600 hover:text-orange-600"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-xs font-bold text-stone-900">₹{item.line_total}</span>
                  </div>
                </div>
              ))}
            </div>

            {cart.requires_high_value_confirm && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 text-[11px] text-amber-900 flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  High-value order above <strong>₹2,000</strong>. Extra confirmation is enforced in code before ordering.
                </span>
              </div>
            )}

            {cart.exceeds_user_budget && cart.user_budget !== null && (
              <div className="rounded-xl bg-orange-50 border border-orange-200 p-2.5 text-[11px] text-orange-800 flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-orange-500 mt-0.5" />
                <span>Total exceeds your saved budget of ₹{cart.user_budget}.</span>
              </div>
            )}

            {/* Preview Confirmation Box */}
            {preview && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-2 text-xs">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Order Preview Verified
                </div>
                <div className="font-mono text-[10px] text-emerald-800 bg-white/80 rounded px-2 py-1 border border-emerald-200 break-all">
                  confirmation_id: {preview.confirmation_id}
                </div>
                {preview.requires_high_value_confirm && (
                  <label className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highValueAck}
                      onChange={(e) => setHighValueAck(e.target.checked)}
                      className="mt-0.5 accent-orange-600"
                    />
                    <span>
                      Yes, I explicitly confirm placing this high-value order of{' '}
                      <strong>₹{preview.summary.total_amount}</strong> (above ₹{preview.high_value_threshold}).
                    </span>
                  </label>
                )}
              </div>
            )}
          </>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      {/* Footer Totals */}
      {!empty && (
        <div className="p-4 border-t border-stone-200 bg-stone-50/70 space-y-3">
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-stone-600">
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>Delivery fee</span>
              <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-stone-900 pt-1.5 border-t border-stone-200">
              <span>Total</span>
              <span>₹{cart.total_amount}</span>
            </div>
          </div>

          {!preview ? (
            <button
              type="button"
              disabled={loading}
              onClick={handlePreview}
              className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              Preview Order (Get Confirmation ID)
            </button>
          ) : (
            <button
              type="button"
              disabled={loading || (preview.requires_high_value_confirm && !highValueAck)}
              onClick={handlePlace}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition shadow-sm"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Confirm & Place Order · ₹{cart.total_amount}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
