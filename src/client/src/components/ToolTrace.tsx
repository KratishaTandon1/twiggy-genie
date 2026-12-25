import { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert, Wrench, CheckCircle2, Clock } from 'lucide-react';
import type { ToolTraceEntry } from '../types';

export function ToolTrace({ trace }: { trace: ToolTraceEntry[] }) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (!trace || trace.length === 0) return null;

  return (
    <div className="mb-2 space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {trace.map((entry) => {
          const isOpen = expanded === entry.id;
          const isBlocked = entry.is_error;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => setExpanded(isOpen ? null : entry.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono border transition ${
                isBlocked
                  ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                  : 'bg-stone-100 border-stone-200 text-stone-700 hover:bg-stone-200/70'
              }`}
            >
              {isBlocked ? (
                <ShieldAlert className="w-3 h-3 shrink-0" />
              ) : (
                <Wrench className="w-3 h-3 shrink-0 text-orange-600" />
              )}
              <span className="font-semibold">{entry.name}</span>
              <span className="text-[10px] opacity-70 flex items-center gap-0.5">
                <Clock className="w-2.5 h-2.5" />
                {entry.duration_ms}ms
              </span>
              {isOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </button>
          );
        })}
      </div>

      {expanded && (() => {
        const active = trace.find((t) => t.id === expanded);
        if (!active) return null;
        return (
          <div className="rounded-xl border border-stone-200 bg-stone-950 text-stone-100 p-3 text-[11px] font-mono overflow-x-auto space-y-2">
            <div className="flex items-center justify-between text-stone-400">
              <span className="flex items-center gap-1.5">
                {active.is_error ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                )}
                MCP Tool: <strong className="text-white">{active.name}</strong>
              </span>
              <span>{active.duration_ms} ms</span>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-stone-500 mb-0.5">Arguments</div>
              <pre className="text-amber-300 whitespace-pre-wrap break-words">
                {JSON.stringify(active.args, null, 2)}
              </pre>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-stone-500 mb-0.5">
                {active.is_error ? 'Guardrail / Error Response' : 'Result'}
              </div>
              <pre className="text-emerald-300 whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
                {JSON.stringify(active.result, null, 2).slice(0, 2200)}
              </pre>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
