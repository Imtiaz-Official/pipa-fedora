import { ChevronDown, ChevronUp, Copy, Terminal, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { LogEvent } from "../types";

interface Props {
  logs: LogEvent[];
  visible: boolean;
  onToggle: () => void;
  onClear: () => void;
  onCopy: () => void;
}

export function ConsoleDrawer({ logs, visible, onToggle, onClear, onCopy }: Props) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (visible) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs.length, visible]);

  const badgeStyle = (lvl: string) => {
    switch (lvl.toUpperCase()) {
      case "OK":
        return "bg-emerald-500/15 text-emerald-300 border-emerald-500/25";
      case "WARN":
        return "bg-amber-500/15 text-amber-300 border-amber-500/25";
      case "ERR":
        return "bg-rose-500/15 text-rose-300 border-rose-500/25";
      default:
        return "bg-sky-500/10 text-sky-300 border-sky-500/20";
    }
  };

  const textStyle = (lvl: string) => {
    switch (lvl.toUpperCase()) {
      case "OK":
        return "text-emerald-200/90";
      case "WARN":
        return "text-amber-200/90";
      case "ERR":
        return "text-rose-300";
      default:
        return "text-slate-300";
    }
  };

  return (
    <div className="shrink-0 border-t border-white/[0.06] bg-[#05070D]">
      <div className="h-8 px-5 flex items-center justify-between bg-[#080B12] border-b border-white/[0.05]">
        <button
          onClick={onToggle}
          className="flex items-center gap-2 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
        >
          {visible ? (
            <ChevronDown className="w-3.5 h-3.5 text-sky-400" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          )}
          <Terminal className="w-3 h-3 text-slate-500" />
          <span>Telemetry Output</span>
          <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded bg-white/[0.05] text-slate-400 border border-white/[0.06]">
            {logs.length}
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onClear}
            className="px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-[10px] text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Trash2 className="w-2.5 h-2.5" />
            Clear
          </button>
          <button
            onClick={onCopy}
            className="px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-[10px] text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Copy className="w-2.5 h-2.5" />
            Copy Log
          </button>
        </div>
      </div>

      {visible && (
        <div className="h-28 overflow-y-auto px-5 py-2 font-mono text-[11px] leading-relaxed space-y-1">
          {logs.length === 0 ? (
            <div className="text-slate-600 text-[11px]">Awaiting USB events & hardware telemetry...</div>
          ) : (
            logs.map((l, i) => (
              <div key={i} className="flex items-baseline gap-2">
                <span className="text-[10px] text-slate-600 tabular-nums shrink-0">{l.timestamp}</span>
                <span
                  className={`text-[9px] font-bold px-1.5 rounded border shrink-0 uppercase ${badgeStyle(l.level)}`}
                >
                  {l.level}
                </span>
                <span className={`break-words ${textStyle(l.level)}`}>{l.message}</span>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
      )}
    </div>
  );
}
