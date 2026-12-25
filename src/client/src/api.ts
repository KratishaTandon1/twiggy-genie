import type {
  CartView,
  ChatMessage,
  DishDetail,
  OrderPreview,
  OrderRecord,
  RestaurantSummary,
  ToolTraceEntry,
  UserProfile,
} from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Request failed (${res.status})`) as Error & {
      code?: string;
      status?: number;
      details?: unknown;
    };
    err.code = data.error;
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data as T;
}

export const api = {
  health: () =>
    request<{ status: string; db: string; gemini_configured: boolean; gemini_model: string }>('/api/health'),

  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address?: string;
    diet: string;
    allergens: string[];
    budget: number | null;
  }) => request<{ token: string; user: UserProfile }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  createDemoProfile: (payload: { diet: string; allergens: string[]; city: string; budget?: number | null; name?: string }) =>
    request<{ token: string; user: UserProfile }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProfile: () => request<{ user: UserProfile }>('/api/profile'),

  updateProfile: (patch: Partial<Pick<UserProfile, 'name' | 'city' | 'address' | 'diet' | 'allergens' | 'budget'>>) =>
    request<{ user: UserProfile }>('/api/profile', { method: 'PUT', body: JSON.stringify(patch) }),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return request<{ city: string; total_matches: number; restaurants: RestaurantSummary[] }>(
      `/api/restaurants?${qs.toString()}`,
    );
  },

  getMenu: (restaurantId: string) =>
    request<{
      restaurant: RestaurantSummary;
      dishes: DishDetail[];
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),

  getCart: () => request<CartView>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1, replace_cart = false) =>
    request<{ cart: CartView; warnings: string[] }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart }),
    }),

  updateCartQty: (dishId: string, quantity: number) =>
    request<CartView>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => request<CartView>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => request<OrderPreview>('/api/orders/preview', { method: 'POST' }),

  placeOrder: (confirmation_id: string, high_value_confirmed = false, notes?: string) =>
    request<OrderRecord>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, high_value_confirmed, notes }),
    }),

  listOrders: () => request<{ orders: OrderRecord[] }>('/api/orders'),

  trackOrder: (orderId: string) => request<OrderRecord>(`/api/orders/${encodeURIComponent(orderId)}`),

  cancelOrder: (orderId: string, reason?: string) =>
    request<OrderRecord>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  getChatHistory: () =>
    request<{ configured: boolean; model: string; messages: ChatMessage[] }>('/api/chat/history'),

  clearChatHistory: () => request<{ ok: boolean }>('/api/chat/history', { method: 'DELETE' }),

  getSecurityEvents: () =>
    request<{
      events: { id: string; event_type: string; details_json: string; created_at: string }[];
    }>('/api/security/events'),

  createGroupOrder: (restaurant_id: string, title?: string) =>
    request<{
      group_id: string;
      title: string;
      restaurant_id: string;
      restaurant_name: string;
      share_path: string;
    }>('/api/group-orders', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id, title }),
    }),

  getGroupOrder: (groupId: string) =>
    request<{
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
    }>(`/api/group-orders/${encodeURIComponent(groupId)}`),

  addGroupItem: (groupId: string, member_name: string, dish_id: string, quantity = 1) =>
    request<{ ok: boolean; id: string }>(`/api/group-orders/${encodeURIComponent(groupId)}/items`, {
      method: 'POST',
      body: JSON.stringify({ member_name, dish_id, quantity }),
    }),

  removeGroupItem: (groupId: string, itemId: string) =>
    request<{ ok: boolean }>(`/api/group-orders/${encodeURIComponent(groupId)}/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    }),

  importGroupOrder: (groupId: string) =>
    request<{ cart: CartView; imported_items: number }>(
      `/api/group-orders/${encodeURIComponent(groupId)}/import`,
      { method: 'POST' },
    ),

  async streamChat(
    message: string,
    handlers: {
      onTextDelta?: (text: string) => void;
      onToolStart?: (ev: { id: string; name: string; args: Record<string, unknown> }) => void;
      onToolResult?: (entry: ToolTraceEntry) => void;
      onCartUpdate?: (cart: CartView) => void;
      onOrderPlaced?: (order: OrderRecord) => void;
      onDone?: (payload: { text: string; trace: ToolTraceEntry[]; metrics: any }) => void;
      onError?: (message: string) => void;
    },
  ) {
    const token = getStoredToken();
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message, session_id: 'default' }),
    });

    if (!res.ok || !res.body) {
      const errData = await res.json().catch(() => ({}));
      handlers.onError?.(errData.message || `Chat stream failed (${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const lines = chunk.split('\n');
        let eventName = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        try {
          const payload = JSON.parse(dataLine);
          if (eventName === 'text_delta') handlers.onTextDelta?.(payload.text);
          else if (eventName === 'tool_start') handlers.onToolStart?.(payload);
          else if (eventName === 'tool_result') handlers.onToolResult?.(payload.entry);
          else if (eventName === 'cart_update') handlers.onCartUpdate?.(payload.cart);
          else if (eventName === 'order_placed') handlers.onOrderPlaced?.(payload.order);
          else if (eventName === 'done') handlers.onDone?.(payload);
          else if (eventName === 'error') handlers.onError?.(payload.message);
        } catch {
          // Skip malformed SSE line
        }
      }
    }
  },
};
