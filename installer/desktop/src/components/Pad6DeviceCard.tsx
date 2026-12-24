import { BatteryCharging, Cpu, ShieldAlert, Usb } from "lucide-react";
import { DeviceSnapshot } from "../types";

interface Props {
  snapshot: DeviceSnapshot;
}

export function Pad6DeviceCard({ snapshot }: Props) {
  const isConnected =
    snapshot.mode === "adb" || snapshot.mode === "fastboot" || snapshot.mode === "installer";

  const slotAHighlight = snapshot.mode === "adb" || snapshot.fastbootSlot.toLowerCase() === "a";
  const slotBHighlight = snapshot.mode === "installer" || snapshot.fastbootSlot.toLowerCase() === "b";

  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#0D1424] to-[#0B111F] border border-slate-800/90 p-4 flex flex-col md:flex-row items-center gap-5 shadow-xl shadow-black/30">
      {/* Vector Xiaomi Pad 6 Illustration */}
      <div className="relative w-44 h-28 shrink-0 rounded-xl border-2 border-slate-700/80 bg-[#070B14] p-2 flex flex-col justify-between shadow-inner overflow-hidden">
        <div
          className={`absolute inset-0 opacity-20 transition-opacity duration-500 ${
            isConnected
              ? "bg-gradient-to-tr from-sky-500 via-indigo-500 to-emerald-400 opacity-25"
              : "bg-slate-800 opacity-10"
          }`}
        />
        <div className="relative flex items-center justify-between text-[9px] font-mono text-slate-400">
          <span className="flex items-center gap-1">
            <Cpu className="w-2.5 h-2.5 text-sky-400" />
            SM8250 · pipa
          </span>
          {snapshot.batteryPct !== null && (
            <span className="flex items-center gap-0.5 text-emerald-400 font-semibold">
              <BatteryCharging className="w-2.5 h-2.5" />
              {snapshot.batteryPct}%
            </span>
          )}
        </div>

        <div className="relative grid grid-cols-2 gap-1.5 my-auto">
          <div
            className={`rounded-md px-1.5 py-1.5 border text-center transition-all ${
              slotAHighlight
                ? "bg-indigo-500/20 border-indigo-400/60 text-indigo-200"
                : "bg-slate-900/70 border-slate-800 text-slate-500"
            }`}
          >
            <div className="text-[8px] font-bold uppercase tracking-wider">Slot A</div>
            <div className="text-[9px] font-semibold">Android</div>
          </div>
          <div
            className={`rounded-md px-1.5 py-1.5 border text-center transition-all ${
              slotBHighlight
                ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
                : "bg-slate-900/70 border-slate-800 text-slate-500"
            }`}
          >
            <div className="text-[8px] font-bold uppercase tracking-wider">Slot B</div>
            <div className="text-[9px] font-semibold">Fedora 45</div>
          </div>
        </div>

        <div className="relative flex items-center justify-between text-[8px] font-mono text-slate-500">
          <span>2880×1800 120Hz</span>
          <span className={isConnected ? "text-emerald-400" : "text-slate-500"}>
            {isConnected ? "USB LINK OK" : "DISCONNECTED"}
          </span>
        </div>
      </div>

      {/* Telemetry Readout */}
      <div className="flex-1 min-w-0 space-y-2 w-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              {snapshot.headline}
              {snapshot.mode === "wrong_device" && <ShieldAlert className="w-4 h-4 text-rose-400" />}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">{snapshot.detail}</p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
              isConnected
                ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                : snapshot.mode === "none"
                ? "bg-slate-800 border-slate-700 text-slate-400"
                : "bg-amber-500/15 border-amber-500/35 text-amber-300"
            }`}
          >
            <Usb className="w-3 h-3" />
            {isConnected ? "Verified pipa" : "Awaiting Device"}
          </span>
        </div>

        <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2 text-xs text-slate-300">
          {snapshot.hint}
        </div>
      </div>
    </div>
  );
}
