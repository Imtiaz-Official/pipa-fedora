import { ChevronDown, ChevronUp, Copy, Trash2 } from "lucide-react";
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

  const levelColor = (lvl: string) => {
    switch (lvl.toUpperCase()) {
      case "OK":
        return "text-emerald-400";
      case "WARN":
        return "text-amber-400";
      case "ERR":
        return "text-rose-400";
      default:
        return "text-slate-300";
    }
  };

  return (
    <div className="shrink-0 border-t border-slate-800/90 bg-[#05080F]">
      <div className="h-8 px-4 flex items-center justify-between bg-[#080C15] border-b border-slate-800/70">
        <button
          onClick={onToggle}
          className="flex items-center gap-2 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          {visible ? <ChevronDown className="w-3.5 h-3.5 text-sky-400" /> : <ChevronUp className="w-3.5 h-3.5 text-slate-400" />}
          Live Telemetry Console
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
            {logs.length}
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onClear}
            className="px-2 py-0.5 rounded bg-slate-800/70 hover:bg-slate-700 text-[10px] text-slate-300 inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-2.5 h-2.5" />
            Clear
          </button>
          <button
            onClick={onCopy}
            className="px-2 py-0.5 rounded bg-slate-800/70 hover:bg-slate-700 text-[10px] text-slate-300 inline-flex items-center gap-1 cursor-pointer"
          >
            <Copy className="w-2.5 h-2.5" />
            Copy
          </button>
        </div>
      </div>

      {visible && (
        <div className="h-28 overflow-y-auto px-4 py-2 font-mono text-[11px] leading-relaxed space-y-0.5">
          {logs.length === 0 ? (
            <div className="text-slate-600">Console ready. Waiting for device telemetry...</div>
          ) : (
            logs.map((l, i) => (
              <div key={i} className={levelColor(l.level)}>
                <span className="text-slate-500">[{l.timestamp}]</span>{" "}
                <span className="font-bold">[{l.level.padEnd(4)}]</span> {l.message}
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
      )}
    </div>
  );
}
