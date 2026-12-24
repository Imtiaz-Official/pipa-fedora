import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import { DeviceSnapshot } from "../types";
import { BrandLogo } from "./BrandLogo";

interface Props {
  snapshot: DeviceSnapshot;
}

export function TitleBar({ snapshot }: Props) {
  const win = getCurrentWindow();

  const pills = [
    {
      label: "ADB",
      active: snapshot.adbState === "device",
      warn: snapshot.adbState === "unauthorized" || snapshot.adbState === "offline",
      value:
        snapshot.adbState === "device"
          ? snapshot.adbSerial
          : snapshot.adbState === "unauthorized"
          ? "UNAUTH"
          : snapshot.adbState === "offline"
          ? "OFFLINE"
          : "OFF",
      dotCls:
        snapshot.adbState === "device"
          ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
          : snapshot.adbState === "unauthorized" || snapshot.adbState === "offline"
          ? "bg-amber-400"
          : "bg-slate-600",
    },
    {
      label: "FASTBOOT",
      active: Boolean(snapshot.fastbootSerial),
      warn: Boolean(snapshot.driverWarning),
      value: snapshot.fastbootSerial
        ? `SLOT ${(snapshot.fastbootSlot || "?").toUpperCase()}`
        : snapshot.driverWarning
        ? "NO DRV"
        : "OFF",
      dotCls: snapshot.fastbootSerial
        ? "bg-sky-400 shadow-[0_0_8px_#38bdf8]"
        : snapshot.driverWarning
        ? "bg-amber-400"
        : "bg-slate-600",
    },
    {
      label: "SERIAL",
      active: Boolean(snapshot.serialPort),
      warn: false,
      value: snapshot.serialPort || "STANDBY",
      dotCls: snapshot.serialPort ? "bg-indigo-400 shadow-[0_0_8px_#818cf8]" : "bg-slate-600",
    },
  ];

  return (
    <header
      data-tauri-drag-region
      className="h-12 shrink-0 bg-[#070910]/95 backdrop-blur-md border-b border-white/[0.06] flex items-center justify-between px-4 select-none"
    >
      {/* Brand Lockup */}
      <div data-tauri-drag-region className="flex items-center gap-3">
        <BrandLogo className="w-7 h-7 shrink-0 drop-shadow-[0_2px_8px_rgba(56,189,248,0.28)]" />
        <div data-tauri-drag-region className="flex items-center gap-2">
          <span data-tauri-drag-region className="text-[13px] font-semibold tracking-tight text-slate-100">
            Pipa Dual-Boot <span className="text-sky-400 font-bold">Studio</span>
          </span>
          <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded-md bg-white/[0.04] text-slate-400 border border-white/[0.07]">
            v2.0
          </span>
        </div>
      </div>

      {/* Live Transport Telemetry Pills */}
      <div
        data-tauri-drag-region
        className="hidden sm:flex items-center gap-1 rounded-full bg-white/[0.025] border border-white/[0.06] px-2 py-1"
      >
        {pills.map((p, idx) => (
          <div key={p.label} className="flex items-center">
            {idx > 0 && <span className="w-px h-3 bg-white/[0.08] mx-1.5" />}
            <div className="flex items-center gap-1.5 px-1.5 text-[10px] font-mono tabular-nums">
              <span className={`w-1.5 h-1.5 rounded-full ${p.dotCls}`} />
              <span className="text-slate-500 font-semibold">{p.label}</span>
              <span
                className={
                  p.active
                    ? "text-slate-100 font-semibold"
                    : p.warn
                    ? "text-amber-300 font-semibold"
                    : "text-slate-500"
                }
              >
                {p.value}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Window Controls */}
      <div className="flex items-center gap-0.5">
        <button
          onClick={() => win.minimize()}
          title="Minimize"
          className="w-9 h-7 rounded-md flex items-center justify-center text-slate-400 hover:bg-white/[0.07] hover:text-slate-100 transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => win.toggleMaximize()}
          title="Maximize"
          className="w-9 h-7 rounded-md flex items-center justify-center text-slate-400 hover:bg-white/[0.07] hover:text-slate-100 transition-colors cursor-pointer"
        >
          <Square className="w-3 h-3" />
        </button>
        <button
          onClick={() => win.close()}
          title="Close"
          className="w-9 h-7 rounded-md flex items-center justify-center text-slate-400 hover:bg-rose-500 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
