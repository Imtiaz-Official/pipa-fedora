import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, Tablet, X } from "lucide-react";
import { DeviceSnapshot } from "../types";

interface Props {
  snapshot: DeviceSnapshot;
}

export function TitleBar({ snapshot }: Props) {
  const win = getCurrentWindow();

  const adbBadge =
    snapshot.adbState === "device"
      ? { text: `ADB: ${snapshot.adbSerial}`, cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" }
      : snapshot.adbState === "unauthorized"
      ? { text: "ADB: UNAUTH", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" }
      : { text: "ADB: OFF", cls: "bg-slate-800/70 text-slate-400 border-slate-700/60" };

  const fbBadge = snapshot.fastbootSerial
    ? {
        text: `FASTBOOT: ${snapshot.fastbootSlot ? `SLOT ${snapshot.fastbootSlot.toUpperCase()}` : "READY"}`,
        cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
      }
    : { text: "FASTBOOT: OFF", cls: "bg-slate-800/70 text-slate-400 border-slate-700/60" };

  const serBadge = snapshot.serialPort
    ? { text: `SERIAL: ${snapshot.serialPort}`, cls: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" }
    : { text: "SERIAL: OFF", cls: "bg-slate-800/70 text-slate-400 border-slate-700/60" };

  return (
    <header
      data-tauri-drag-region
      className="h-11 shrink-0 bg-[#090D16] border-b border-slate-800/80 flex items-center justify-between px-3.5"
    >
      <div data-tauri-drag-region className="flex items-center gap-2.5">
        <div className="w-6 h-6 rounded-md bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center shadow-sm shadow-sky-500/30">
          <Tablet className="w-3.5 h-3.5 text-slate-950" strokeWidth={2.5} />
        </div>
        <span data-tauri-drag-region className="text-xs font-semibold tracking-wide text-slate-100">
          PIPA <span className="text-sky-400">DUALBOOT STUDIO</span>
        </span>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-400 border border-slate-700/60">
          v2.0
        </span>
      </div>

      <div data-tauri-drag-region className="flex items-center gap-1.5">
        <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${adbBadge.cls}`}>
          {adbBadge.text}
        </span>
        <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${fbBadge.cls}`}>
          {fbBadge.text}
        </span>
        <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${serBadge.cls}`}>
          {serBadge.text}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          onClick={() => win.minimize()}
          title="Minimize"
          className="w-8 h-7 rounded flex items-center justify-center text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => win.toggleMaximize()}
          title="Maximize"
          className="w-8 h-7 rounded flex items-center justify-center text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
        >
          <Square className="w-3 h-3" />
        </button>
        <button
          onClick={() => win.close()}
          title="Close"
          className="w-8 h-7 rounded flex items-center justify-center text-slate-400 hover:bg-rose-500/90 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
