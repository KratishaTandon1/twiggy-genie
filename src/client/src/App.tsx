import { useEffect, useState } from 'react';
import { Sparkles, Compass, Package, User, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { api, getStoredToken, setStoredToken } from './api';
import type { CartView, ChatMessage, OrderRecord, UserProfile } from './types';
import { AuthScreen } from './components/AuthScreen';
import { ChatPanel } from './components/ChatPanel';
import { CartPanel } from './components/CartPanel';
import { ExplorePanel } from './components/ExplorePanel';
import { OrdersPanel } from './components/OrdersPanel';
import { ProfileModal } from './components/ProfileModal';
import { SecurityModal } from './components/SecurityModal';
import { GroupOrderPage } from './components/GroupOrderPage';

type Tab = 'chat' | 'explore' | 'orders';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<Tab>('chat');
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('group');
  });

  const loadWorkspace = async () => {
    const [cartRes, ordersRes, histRes, healthRes] = await Promise.all([
      api.getCart(),
      api.listOrders(),
      api.getChatHistory(),
      api.health(),
    ]);
    setCart(cartRes);
    setOrders(ordersRes.orders);
    setMessages(histRes.messages);
    setGeminiConfigured(healthRes.gemini_configured);
  };

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setBooting(false);
      return;
    }
    api
      .getProfile()
      .then(async (res) => {
        setUser(res.user);
        await loadWorkspace();
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setBooting(false));
  }, []);

  // G3: Live order status updates pushed via SSE into Orders panel & Genie chat
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;
    const es = new EventSource(`/api/orders/stream/live?token=${encodeURIComponent(token)}`);
    es.addEventListener('order_update', (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as {
          order_id: string;
          status: OrderRecord['status'];
          message: string;
          timestamp: string;
        };
        setOrders((prev) =>
          prev.map((o) =>
            o.order_id === data.order_id
              ? {
                  ...o,
                  status: data.status,
                  can_cancel: data.status === 'PLACED' || data.status === 'ACCEPTED',
                  updated_at: data.timestamp,
                }
              : o,
          ),
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `sys_${Date.now()}_${Math.random()}`,
            role: 'system_status',
            content: `Order ${data.order_id.slice(0, 10)}: ${data.status.replace(/_/g, ' ')} — ${data.message}`,
            created_at: data.timestamp,
          },
        ]);
      } catch {
        // Ignore malformed SSE event
      }
    });
    return () => es.close();
  }, [user?.id]);

  const handleAuthenticated = async (u: UserProfile) => {
    setUser(u);
    await loadWorkspace();
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setMessages([]);
    setProfileOpen(false);
  };

  const handleOrderPlaced = async (order: OrderRecord) => {
    const [ordersRes, cartRes] = await Promise.all([api.listOrders(), api.getCart()]);
    setOrders(ordersRes.orders);
    setCart(cartRes);
    setMessages((prev) => [
      ...prev,
      {
        id: `sys_placed_${order.order_id}`,
        role: 'system_status',
        content: `Order ${order.order_id} placed at ${order.restaurant_name} (₹${order.total_amount}) · Live updates enabled`,
        created_at: new Date().toISOString(),
      },
    ]);
  };

  if (activeGroupId) {
    return (
      <GroupOrderPage
        groupId={activeGroupId}
        onImported={(importedCart) => {
          setCart(importedCart);
          setTab('chat');
        }}
        onExit={() => {
          setActiveGroupId(null);
          const url = new URL(window.location.href);
          url.searchParams.delete('group');
          window.history.replaceState({}, '', url.toString());
        }}
      />
    );
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-stone-500">
          <UtensilsCrossed className="w-5 h-5 text-orange-500 animate-pulse" />
          Loading Twiggy Genie…
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const activeOrderCount = orders.filter((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED').length;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-stone-100/80">
      {/* Top Bar */}
      <header className="bg-white border-b border-stone-200 px-4 py-2.5 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-sm">
            <UtensilsCrossed className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-extrabold tracking-tight text-stone-900">
              Twiggy <span className="text-orange-600">Genie</span>
            </div>
            <div className="text-[10px] text-stone-400 font-medium hidden sm:block">
              AI Food Ordering over MCP
            </div>
          </div>
        </div>

        <nav className="flex items-center bg-stone-100 rounded-xl p-1 gap-0.5">
          {[
            { id: 'chat' as Tab, label: 'Genie Chat', icon: Sparkles },
            { id: 'explore' as Tab, label: 'Explore', icon: Compass },
            {
              id: 'orders' as Tab,
              label: activeOrderCount > 0 ? `Orders (${activeOrderCount})` : 'Orders',
              icon: Package,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === item.id ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSecurityOpen(true)}
            title="Live Guardrails & Security Audit Log"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden md:inline">Security Log</span>
          </button>

          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-stone-200 hover:border-orange-300 bg-white text-xs transition"
          >
            <span className="font-semibold text-stone-800 hidden md:inline">{user.name}</span>
            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-orange-50 text-orange-700">
              {user.diet}
            </span>
            <User className="w-3.5 h-3.5 text-stone-400" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 min-h-0 max-w-7xl w-full mx-auto p-3 md:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 min-h-[70vh] lg:min-h-0 flex flex-col overflow-hidden">
          {tab === 'chat' && (
            <ChatPanel
              user={user}
              messages={messages}
              setMessages={setMessages}
              onCartUpdate={setCart}
              onOrderPlaced={handleOrderPlaced}
              geminiConfigured={geminiConfigured}
            />
          )}
          {tab === 'explore' && (
            <div className="overflow-y-auto h-full pr-1">
              <ExplorePanel
                user={user}
                onCartUpdate={setCart}
                onOpenGroup={(gid) => {
                  setActiveGroupId(gid);
                  const url = new URL(window.location.href);
                  url.searchParams.set('group', gid);
                  window.history.replaceState({}, '', url.toString());
                }}
              />
            </div>
          )}
          {tab === 'orders' && (
            <div className="overflow-y-auto h-full pr-1">
              <OrdersPanel
                orders={orders}
                onRefresh={async () => setOrders((await api.listOrders()).orders)}
              />
            </div>
          )}
        </div>

        <aside className="lg:col-span-4 min-h-[340px] lg:min-h-0 flex flex-col overflow-hidden">
          <CartPanel
            cart={cart}
            onCartUpdate={setCart}
            onOrderPlaced={handleOrderPlaced}
          />
        </aside>
      </main>

      {profileOpen && (
        <ProfileModal
          user={user}
          onClose={() => setProfileOpen(false)}
          onUpdated={(updated) => setUser(updated)}
          onLogout={handleLogout}
        />
      )}

      {securityOpen && <SecurityModal onClose={() => setSecurityOpen(false)} />}
    </div>
  );
}
