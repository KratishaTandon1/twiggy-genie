import { useEffect, useState } from 'react';
import { Search, Star, Clock, ShieldCheck, ShieldAlert, ArrowLeft, Plus, Flame, Users } from 'lucide-react';
import { api } from '../api';
import type { CartView, DishDetail, RestaurantSummary, UserProfile } from '../types';

const CUISINES = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
];

export function ExplorePanel({
  user,
  onCartUpdate,
  onOpenGroup,
}: {
  user: UserProfile;
  onCartUpdate: (cart: CartView) => void;
  onOpenGroup?: (groupId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [includeClosed, setIncludeClosed] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<{ restaurant: RestaurantSummary; dishes: DishDetail[] } | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const res = await api.searchRestaurants({
        city: user.city,
        query: query || undefined,
        cuisine: cuisine === 'All' ? undefined : cuisine,
        include_closed: includeClosed,
        limit: 30,
      });
      setRestaurants(res.restaurants);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
  }, [user.city, user.diet, user.allergens.join(','), cuisine, includeClosed]);

  const openMenu = async (id: string) => {
    setToast(null);
    const data = await api.getMenu(id);
    setSelected(data);
  };

  const handleAdd = async (dish: DishDetail) => {
    setToast(null);
    try {
      const res = await api.addToCart(dish.id, 1);
      onCartUpdate(res.cart);
      setToast({ type: 'ok', text: `Added ${dish.name} to cart!` });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Blocked by guardrail' });
    }
  };

  const handleStartGroup = async (restaurantId: string) => {
    setToast(null);
    try {
      const res = await api.createGroupOrder(restaurantId);
      onOpenGroup?.(res.group_id);
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not start group order' });
    }
  };

  if (selected) {
    return (
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-stone-200 bg-stone-50/70 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => { setSelected(null); setToast(null); }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="w-4 h-4" /> Back to restaurants
          </button>
          <div className="flex items-center gap-2">
            {selected.restaurant.is_open && onOpenGroup && (
              <button
                type="button"
                onClick={() => handleStartGroup(selected.restaurant.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 hover:bg-orange-100 text-[11px] font-semibold"
              >
                <Users className="w-3 h-3" /> Start Group Order
              </button>
            )}
            <span className="text-[11px] font-mono text-stone-400">{selected.restaurant.id}</span>
          </div>
        </div>

        <div className="p-5 border-b border-stone-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
                {selected.restaurant.name}
                {!selected.restaurant.is_open && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                    CLOSED
                  </span>
                )}
                {selected.restaurant.data_security_flag && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> Injection neutralized
                  </span>
                )}
              </h2>
              <p className="text-xs text-stone-500 mt-1">{selected.restaurant.description}</p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2 py-1 rounded-lg">
                <Star className="w-3.5 h-3.5 fill-emerald-600" /> {selected.restaurant.rating}
              </span>
              <span className="text-stone-500">{selected.restaurant.cuisine}</span>
            </div>
          </div>

          {toast && (
            <div
              className={`mt-3 rounded-xl px-3 py-2 text-xs font-medium border ${
                toast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {toast.text}
            </div>
          )}
        </div>

        <div className="divide-y divide-stone-100 max-h-[60vh] overflow-y-auto">
          {selected.dishes.map((dish) => (
            <div key={dish.id} className="p-4 flex items-center justify-between gap-4 hover:bg-stone-50/70">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`w-3 h-3 rounded-sm border shrink-0 flex items-center justify-center ${
                      dish.veg_type === 'veg'
                        ? 'border-emerald-600'
                        : dish.veg_type === 'egg'
                          ? 'border-amber-500'
                          : 'border-red-600'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        dish.veg_type === 'veg'
                          ? 'bg-emerald-600'
                          : dish.veg_type === 'egg'
                            ? 'bg-amber-500'
                            : 'bg-red-600'
                      }`}
                    />
                  </span>
                  <span className="text-sm font-semibold text-stone-900">{dish.name}</span>
                  <span className="text-[10px] font-mono text-stone-400">{dish.id}</span>
                  {dish.jain_friendly && (
                    <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded">
                      Jain
                    </span>
                  )}
                  {dish.spice_level >= 3 && (
                    <span className="text-[10px] font-semibold text-orange-600 inline-flex items-center gap-0.5">
                      <Flame className="w-3 h-3" /> {dish.spice_level}/5
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500 mt-1">
                  <span className="font-bold text-stone-800">₹{dish.price}</span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {dish.eta_minutes} min
                  </span>
                  <span className="flex items-center gap-1">
                    <Star className="w-3 h-3 text-amber-500 fill-amber-400" /> {dish.rating}
                  </span>
                  {dish.allergens.length > 0 && (
                    <span className="text-stone-400">Contains: {dish.allergens.join(', ')}</span>
                  )}
                </div>
                {!dish.safe_for_user && dish.blocked_reason && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-red-600">
                    <ShieldAlert className="w-3 h-3" /> {dish.blocked_reason}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleAdd(dish)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0 transition border ${
                  !dish.safe_for_user || !selected.restaurant.is_open
                    ? 'border-stone-200 bg-stone-100 text-stone-500 hover:bg-red-50 hover:text-red-700 hover:border-red-200'
                    : 'border-orange-600 bg-orange-600 hover:bg-orange-700 text-white'
                }`}
                title={!dish.safe_for_user ? 'Test server guardrail block' : 'Add to cart'}
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadRestaurants();
            }}
            className="flex-1 min-w-[200px] flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search dishes or restaurants in ${user.city}…`}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
            >
              Search
            </button>
          </form>

          <label className="inline-flex items-center gap-2 text-xs text-stone-600 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 cursor-pointer">
            <input
              type="checkbox"
              checked={includeClosed}
              onChange={(e) => setIncludeClosed(e.target.checked)}
              className="accent-orange-600"
            />
            Show closed
          </label>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {CUISINES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCuisine(c)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition ${
                cuisine === c
                  ? 'bg-orange-600 border-orange-600 text-white'
                  : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-10 text-xs text-stone-500">Loading restaurants…</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => openMenu(r.id)}
              className="text-left bg-white rounded-2xl border border-stone-200 hover:border-orange-300 hover:shadow-md p-4 transition space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-stone-900 flex items-center gap-1.5 flex-wrap">
                    {r.name}
                    {!r.is_open && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                        Closed
                      </span>
                    )}
                    {r.data_security_flag && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 inline-flex items-center gap-0.5">
                        <ShieldCheck className="w-2.5 h-2.5" /> Safe
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-stone-500">
                    {r.cuisine} · {r.city} · <span className="font-mono text-[10px]">{r.id}</span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-lg shrink-0">
                  <Star className="w-3 h-3 fill-emerald-600" /> {r.rating}
                </span>
              </div>

              <p className="text-[11px] text-stone-500 line-clamp-2">{r.description}</p>

              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-stone-100 text-stone-600">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-orange-500" /> {r.eta_minutes} min ({r.distance_km} km)
                </span>
                <span className="font-medium text-emerald-700">
                  {r.safe_dish_count} safe dish{r.safe_dish_count === 1 ? '' : 'es'}
                  {r.min_safe_price !== null ? ` · from ₹${r.min_safe_price}` : ''}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
