import { useState } from 'react';
import { Clock, MapPin, Package, XCircle, CheckCircle2, ChefHat, Bike, ClipboardList } from 'lucide-react';
import { api } from '../api';
import type { OrderRecord } from '../types';

const STEPS = [
  { key: 'PLACED', label: 'Placed', icon: ClipboardList },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Bike },
  { key: 'DELIVERED', label: 'Delivered', icon: Package },
] as const;

export function OrdersPanel({
  orders,
  onRefresh,
}: {
  orders: OrderRecord[];
  onRefresh: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCancel = async (orderId: string) => {
    setError(null);
    setBusyId(orderId);
    try {
      await api.cancelOrder(orderId, 'Cancelled by user');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot cancel order');
    } finally {
      setBusyId(null);
    }
  };

  if (orders.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center text-stone-500">
        <Package className="w-10 h-10 mx-auto mb-2 opacity-40" />
        <p className="text-sm font-semibold text-stone-700">No orders yet</p>
        <p className="text-xs mt-1">Place an order via Genie or the Cart panel to watch live status updates.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {orders.map((order) => {
        const isCancelled = order.status === 'CANCELLED';
        const stepIdx = STEPS.findIndex((s) => s.key === order.status);

        return (
          <div key={order.order_id} className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-stone-900">{order.restaurant_name}</h3>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                      isCancelled
                        ? 'bg-red-100 text-red-700'
                        : order.status === 'DELIVERED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-orange-100 text-orange-700'
                    }`}
                  >
                    {order.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-stone-400 mt-0.5">{order.order_id}</div>
              </div>

              <div className="text-right">
                <div className="text-sm font-bold text-stone-900">₹{order.total_amount}</div>
                <div className="text-[11px] text-stone-500 flex items-center justify-end gap-1">
                  <Clock className="w-3 h-3" /> ETA {order.eta_minutes} min
                </div>
              </div>
            </div>

            {!isCancelled ? (
              <div className="grid grid-cols-5 gap-1.5 pt-1">
                {STEPS.map((st, idx) => {
                  const done = idx <= stepIdx;
                  const active = idx === stepIdx && order.status !== 'DELIVERED';
                  const Icon = st.icon;
                  return (
                    <div key={st.key} className="flex flex-col items-center gap-1 text-center">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                          done
                            ? active
                              ? 'bg-orange-600 text-white ring-4 ring-orange-100'
                              : 'bg-emerald-600 text-white'
                            : 'bg-stone-100 text-stone-400'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className={`text-[10px] font-medium ${done ? 'text-stone-900' : 'text-stone-400'}`}>
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <XCircle className="w-4 h-4" /> This order was cancelled and refund initiated.
              </div>
            )}

            <div className="bg-stone-50 rounded-xl p-3 text-xs space-y-1 border border-stone-200/70">
              {order.items.map((item) => (
                <div key={item.dish_id} className="flex justify-between text-stone-700">
                  <span>
                    {item.quantity} × {item.name}
                  </span>
                  <span className="font-medium">₹{item.line_total}</span>
                </div>
              ))}
              <div className="pt-1.5 mt-1.5 border-t border-stone-200 flex items-center gap-1.5 text-[11px] text-stone-500">
                <MapPin className="w-3 h-3 shrink-0" />
                {order.delivery_address}
              </div>
            </div>

            {order.can_cancel && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busyId === order.order_id}
                  onClick={() => handleCancel(order.order_id)}
                  className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold transition disabled:opacity-50"
                >
                  {busyId === order.order_id ? 'Cancelling…' : 'Cancel Order'}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
