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

  const levelMeta = (lvl: string) => {
    switch (lvl.toUpperCase()) {
      case "OK":
        return { label: "OK", color: "text-[#34D399]" };
      case "WARN":
        return { label: "WARN", color: "text-[#FBBF24]" };
      case "ERR":
        return { label: "ERR", color: "text-[#F87171]" };
      default:
        return { label: "INFO", color: "text-[#6B7280]" };
    }
  };

  return (
    <div className="shrink-0 bg-[#090B0E]">
      <div
        className={`h-8 px-5 flex items-center justify-between bg-[#0E1014] border-t border-[#1F232C] ${
          visible ? "border-b border-[#1F232C]" : ""
        }`}
      >
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center gap-2 text-[11px] font-medium text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors cursor-pointer"
        >
          {visible ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#6B7280]" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-[#6B7280]" />
          )}
          <Terminal className="w-3.5 h-3.5 text-[#6B7280]" />
          <span className="text-[#D1D5DB]">Telemetry Log</span>
          <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">
            {logs.length}
          </span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onClear}
            className="px-2 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#1A1E26] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="px-2 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#1A1E26] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            Copy
          </button>
        </div>
      </div>

      {visible && (
        <div className="bg-[#090B0E] h-28 overflow-y-auto px-5 py-2 font-mono text-[11px] leading-5 select-text">
          {logs.length === 0 ? (
            <div className="text-[#525866]">Awaiting USB events &amp; hardware telemetry...</div>
          ) : (
            logs.map((l, i) => {
              const lvl = levelMeta(l.level);
              return (
                <div key={i} className="flex items-baseline gap-3">
                  <span className="text-[#525866] tabular-nums shrink-0">{l.timestamp}</span>
                  <span className={`w-10 shrink-0 font-semibold tracking-wide ${lvl.color}`}>
                    {lvl.label}
                  </span>
                  <span className="text-[#D1D5DB] break-words min-w-0">{l.message}</span>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>
      )}
    </div>
  );
}
