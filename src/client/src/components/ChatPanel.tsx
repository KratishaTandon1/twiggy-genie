import { useEffect, useRef, useState } from 'react';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  Trash2,
  Loader2,
  PackageCheck,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api';
import { useVoice } from '../hooks/useVoice';
import type { CartView, ChatMessage, OrderRecord, ToolTraceEntry, UserProfile } from '../types';
import { ToolTrace } from './ToolTrace';

interface ChatPanelProps {
  user: UserProfile;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onCartUpdate: (cart: CartView) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  geminiConfigured: boolean;
}

function getTimeOfDaySuggestions(): { label: string; emoji: string; prompts: string[] } {
  // IST hour (UTC+5:30)
  const now = new Date();
  const istHour = Math.floor(((now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440) / 60);

  if (istHour >= 5 && istHour < 11) {
    return {
      label: 'Morning breakfast picks',
      emoji: '☀️',
      prompts: [
        'Quick South Indian breakfast under ₹250 in 25 mins',
        'Something light and healthy for breakfast',
        'Masala dosa or idli near me',
        'Top rated breakfast spots right now',
      ],
    };
  }
  if (istHour >= 11 && istHour < 16) {
    return {
      label: 'Afternoon lunch picks',
      emoji: '🍛',
      prompts: [
        'Order something spicy under ₹300 in 30 mins',
        'Light lunch thali or biryani under ₹400',
        'Fastest delivery restaurants nearby',
        'Thoda spicy kuch lunch ke liye bhejo',
      ],
    };
  }
  if (istHour >= 16 && istHour < 19) {
    return {
      label: 'Evening chai & snack picks',
      emoji: '☕',
      prompts: [
        'Crispy street food snacks under ₹200',
        'Something sweet from Desserts under ₹180',
        'Quick evening snack in 25 mins',
        'Show me top rated chaat spots nearby',
      ],
    };
  }
  if (istHour >= 19 && istHour < 23) {
    return {
      label: 'Dinner picks for tonight',
      emoji: '🌙',
      prompts: [
        'Order something spicy under ₹300 in 30 mins',
        'Suggest a light healthy dinner',
        'Thoda spicy kuch order karo under 350',
        'Show me top rated restaurants nearby',
      ],
    };
  }
  return {
    label: 'Late-night craving picks',
    emoji: '🌌',
    prompts: [
      'Spicy late-night biryani under ₹350',
      'Quick comfort food under ₹250',
      'Sweet dessert under ₹180',
      'Open restaurants delivering fast right now',
    ],
  };
}

function renderSimpleMarkdown(text: string) {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((seg, j) => {
      if (seg.startsWith('**') && seg.endsWith('**')) {
        return <strong key={j} className="font-semibold text-stone-900">{seg.slice(2, -2)}</strong>;
      }
      if (seg.startsWith('`') && seg.endsWith('`')) {
        return (
          <code key={j} className="px-1 py-0.5 rounded bg-stone-200/80 text-stone-800 text-[12px] font-mono">
            {seg.slice(1, -1)}
          </code>
        );
      }
      return seg;
    });
    return (
      <p key={i} className={`${line.trim() === '' ? 'h-2' : 'leading-relaxed'} text-sm`}>
        {parts}
      </p>
    );
  });
}

export function ChatPanel({
  user,
  messages,
  setMessages,
  onCartUpdate,
  onOrderPlaced,
  geminiConfigured,
}: ChatPanelProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [interimText, setInterimText] = useState('');
  const [tod] = useState(() => getTimeOfDaySuggestions());
  const bottomRef = useRef<HTMLDivElement>(null);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;

    setInput('');
    setInterimText('');
    setSending(true);
    setActiveTool(null);

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };

    const assistantId = `a_${Date.now()}`;
    const placeholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tool_trace: [],
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, placeholder]);

    const collectedTrace: ToolTraceEntry[] = [];
    let fullText = '';

    await api.streamChat(text, {
      onToolStart: (ev) => {
        setActiveTool(ev.name);
      },
      onToolResult: (entry) => {
        collectedTrace.push(entry);
        setActiveTool(null);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, tool_trace: [...collectedTrace] } : m)),
        );
      },
      onTextDelta: (chunk) => {
        fullText += chunk;
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: fullText } : m)),
        );
      },
      onCartUpdate: (cart) => {
        onCartUpdate(cart);
      },
      onOrderPlaced: (order) => {
        onOrderPlaced(order);
      },
      onDone: (payload) => {
        const finalContent = payload.text || fullText;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: finalContent, tool_trace: payload.trace, metrics: payload.metrics }
              : m,
          ),
        );
        voice.speak(finalContent);
      },
      onError: (errMsg) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: `⚠️ ${errMsg}` }
              : m,
          ),
        );
      },
    });

    setActiveTool(null);
    setSending(false);
  };

  const voice = useVoice({
    onFinalTranscript: (transcript) => {
      setInterimText('');
      sendMessage(transcript);
    },
    onInterimTranscript: (interim) => {
      setInterimText(interim);
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, activeTool]);

  const handleClear = async () => {
    await api.clearChatHistory();
    setMessages([]);
  };

  return (
    <div className="flex flex-col h-full bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between bg-stone-50/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
              Genie Assistant
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                <ShieldCheck className="w-2.5 h-2.5" /> MCP Safe
              </span>
            </div>
            <div className="text-[11px] text-stone-500">
              {user.city} · <span className="capitalize font-medium">{user.diet}</span>
              {user.allergens.length > 0 && (
                <span className="text-red-600 font-medium"> · No {user.allergens.join(', ')}</span>
              )}
              {user.budget !== null && <span> · Budget ₹{user.budget}</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={voice.lang}
            onChange={(e) => voice.setLang(e.target.value as 'en-IN' | 'hi-IN')}
            title="Voice language (English / Hinglish)"
            className="text-[11px] font-medium border border-stone-200 bg-white rounded-lg px-2 py-1 text-stone-600"
          >
            <option value="en-IN">EN-IN</option>
            <option value="hi-IN">HI-IN</option>
          </select>
          {voice.ttsSupported && (
            <button
              type="button"
              onClick={() => voice.setSpeakEnabled((v) => !v)}
              title={voice.speakEnabled ? 'Mute voice replies' : 'Speak replies aloud'}
              className={`p-1.5 rounded-lg border text-xs transition ${
                voice.speakEnabled
                  ? 'bg-orange-50 border-orange-300 text-orange-700'
                  : 'bg-white border-stone-200 text-stone-500 hover:bg-stone-100'
              }`}
            >
              {voice.speakEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              title="Clear chat"
              className="p-1.5 rounded-lg border border-stone-200 bg-white text-stone-500 hover:text-red-600 hover:border-red-200 transition"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {!geminiConfigured && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <code>GEMINI_API_KEY</code> is not set on the server yet. Add it to <code>.env</code> to enable AI chat—Explore, Cart, Orders, and <code>/mcp</code> work right now!
          </span>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-6">
            <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mb-3">
              <Sparkles className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-stone-900">What are you craving today?</h2>
            <p className="text-xs text-stone-500 mt-1 mb-5">
              Type or tap the mic to order in English or Hinglish. Genie automatically protects your diet,
              blocks allergens, and always asks before placing an order.
            </p>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 px-2.5 py-1 rounded-full mb-3">
              <span>{tod.emoji}</span>
              <span>{tod.label}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
              {tod.prompts.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => sendMessage(s)}
                  className="text-left text-xs px-3 py-2.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-orange-50 hover:border-orange-200 text-stone-700 transition"
                >
                  “{s}”
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          if (msg.role === 'system_status') {
            return (
              <div key={msg.id} className="flex justify-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium shadow-sm">
                  <PackageCheck className="w-3.5 h-3.5" />
                  {msg.content}
                </div>
              </div>
            );
          }

          const isUser = msg.role === 'user';
          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] ${isUser ? 'items-end' : 'items-start'} flex flex-col`}>
                {!isUser && msg.tool_trace && msg.tool_trace.length > 0 && (
                  <ToolTrace trace={msg.tool_trace} />
                )}
                <div
                  className={`rounded-2xl px-4 py-2.5 shadow-sm ${
                    isUser
                      ? 'bg-orange-600 text-white rounded-br-sm'
                      : 'bg-stone-100 text-stone-800 rounded-bl-sm border border-stone-200/70'
                  }`}
                >
                  {isUser ? (
                    <p className="text-sm leading-relaxed">{msg.content}</p>
                  ) : msg.content ? (
                    <div className="space-y-0.5">{renderSimpleMarkdown(msg.content)}</div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-stone-500 py-0.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500" />
                      {activeTool ? `Calling MCP tool: ${activeTool}…` : 'Genie is thinking…'}
                    </div>
                  )}
                </div>
                {!isUser && msg.metrics && (
                  <div className="text-[10px] text-stone-400 mt-1 px-1">
                    {msg.metrics.tool_calls} tool call{msg.metrics.tool_calls === 1 ? '' : 's'} ·{' '}
                    {(msg.metrics.latency_ms / 1000).toFixed(1)}s · ${msg.metrics.estimated_cost_usd.toFixed(5)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Voice status / error */}
      {(voice.listening || voice.error || interimText) && (
        <div className="px-4 py-1.5 bg-orange-50 border-t border-orange-100 text-xs flex items-center justify-between">
          {voice.error ? (
            <span className="text-red-600">{voice.error}</span>
          ) : (
            <span className="text-orange-700 font-medium flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              {interimText || `Listening (${voice.lang === 'hi-IN' ? 'Hinglish/Hindi' : 'English'})… speak your order`}
            </span>
          )}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 border-t border-stone-200 bg-white flex items-center gap-2"
      >
        <div className="relative">
          {voice.listening && (
            <span className="absolute inset-0 rounded-xl bg-red-400 voice-pulse pointer-events-none" />
          )}
          <button
            type="button"
            onClick={() => (voice.listening ? voice.stopListening() : voice.startListening())}
            title={voice.listening ? 'Stop listening' : 'Speak your order (Voice ordering)'}
            className={`relative p-2.5 rounded-xl border transition ${
              voice.listening
                ? 'bg-red-600 border-red-600 text-white'
                : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-orange-50 hover:text-orange-600 hover:border-orange-200'
            }`}
          >
            {voice.listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        </div>

        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          placeholder="Ask Genie… e.g. 'make it two' or 'spicy veg under ₹300'"
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="p-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-40 text-white transition shadow-sm"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
}
