import { useState } from 'react';
import { ShieldCheck, Sparkles, UtensilsCrossed, Mic, Terminal } from 'lucide-react';
import { api, setStoredToken } from '../api';
import { ALLERGENS, CITIES, DIETS, type Diet, type UserProfile } from '../types';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile, token: string) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState<string>('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState<string>('500');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup({
              email,
              password,
              name: name || 'Foodie',
              city,
              diet,
              allergens,
              budget: budget ? Number(budget) : null,
            });
      setStoredToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.createDemoProfile({
        diet,
        allergens,
        city,
        budget: budget ? Number(budget) : 500,
        name: `Guest (${city})`,
      });
      setStoredToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start demo session');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-stone-50 to-amber-50 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid md:grid-cols-2 gap-8 items-center">
        {/* Left Hero */}
        <div className="space-y-6 px-2">
          <div className="inline-flex items-center gap-2 bg-white border border-orange-200 text-orange-700 px-3 py-1 rounded-full text-xs font-semibold shadow-sm">
            <Sparkles className="w-3.5 h-3.5" />
            Twiggy × Model Context Protocol
          </div>
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-stone-900 leading-tight">
            Order food with <span className="text-orange-600">Twiggy Genie</span>
          </h1>
          <p className="text-stone-600 text-base leading-relaxed">
            Chat or speak naturally to discover 3,000 dishes across 120 restaurants in 6 Indian cities—with
            hard-coded diet, allergen, budget, and confirmation guardrails running over a real MCP server.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {[
              { icon: ShieldCheck, title: 'Code-level guardrails', desc: 'Allergens, diet, closed kitchens & ₹2,000 gates' },
              { icon: Terminal, title: 'Real MCP server', desc: 'Works in Claude Desktop, Cursor & MCP Inspector' },
              { icon: Mic, title: 'Voice ordering', desc: 'English & Hinglish speech-in and speech-out' },
              { icon: UtensilsCrossed, title: 'Live order tracking', desc: 'Real-time SSE updates from kitchen to door' },
            ].map((item) => (
              <div key={item.title} className="bg-white/80 backdrop-blur border border-stone-200/80 rounded-xl p-3.5">
                <item.icon className="w-4 h-4 text-orange-600 mb-1.5" />
                <div className="text-sm font-semibold text-stone-900">{item.title}</div>
                <div className="text-xs text-stone-500 mt-0.5">{item.desc}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Form Card */}
        <div className="bg-white rounded-2xl shadow-xl border border-stone-200/80 p-6 md:p-7">
          <div className="flex bg-stone-100 rounded-xl p-1 mb-5">
            <button
              type="button"
              onClick={() => { setMode('signup'); setError(null); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === 'signup' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Sign In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Full name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Password</label>
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">Default budget (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      placeholder="500"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1.5">Diet preference</label>
                  <div className="grid grid-cols-2 gap-2">
                    {DIETS.map((d) => (
                      <button
                        key={d.value}
                        type="button"
                        onClick={() => setDiet(d.value)}
                        className={`text-left px-3 py-2 rounded-lg border text-xs transition ${
                          diet === d.value
                            ? 'border-orange-500 bg-orange-50 text-orange-800 font-semibold'
                            : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                        }`}
                      >
                        <div>{d.label}</div>
                        <div className="text-[10px] opacity-75 font-normal">{d.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1.5">Allergens to block</label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium border transition capitalize ${
                            active
                              ? 'bg-red-50 border-red-300 text-red-700'
                              : 'bg-white border-stone-200 text-stone-500 hover:border-stone-300'
                          }`}
                        >
                          {active ? `✕ ${a.replace('_', ' ')}` : a.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <button
              disabled={loading}
              type="submit"
              className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-semibold text-sm transition shadow-sm"
            >
              {loading ? 'Please wait…' : mode === 'signup' ? 'Create Account & Start Ordering' : 'Sign In'}
            </button>
          </form>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-stone-200" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
              <span className="bg-white px-2 text-stone-400">or try instantly</span>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleQuickDemo}
            className="w-full py-2.5 rounded-xl border border-orange-200 bg-orange-50/70 hover:bg-orange-100 text-orange-800 font-semibold text-xs transition"
          >
            Launch instant demo session ({city} · {diet}{allergens.length ? ` · no ${allergens.join(', ')}` : ''})
          </button>
        </div>
      </div>
    </div>
  );
}
