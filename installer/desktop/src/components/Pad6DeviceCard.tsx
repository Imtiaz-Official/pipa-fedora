import { BatteryCharging, Cpu, MonitorSmartphone, ShieldAlert, Usb } from "lucide-react";
import { DeviceSnapshot } from "../types";

interface Props {
  snapshot: DeviceSnapshot;
}

export function Pad6DeviceCard({ snapshot }: Props) {
  const isConnected =
    snapshot.mode === "adb" || snapshot.mode === "fastboot" || snapshot.mode === "installer";

  const slotAHighlight = snapshot.mode === "adb" || snapshot.fastbootSlot.toLowerCase() === "a";
  const slotBHighlight = snapshot.mode === "installer" || snapshot.fastbootSlot.toLowerCase() === "b";

  const activeSerial = snapshot.adbSerial || snapshot.fastbootSerial || snapshot.serialPort || "—";

  return (
    <div className="studio-card relative rounded-2xl p-5 overflow-hidden">
      {/* Subtle top-right ambient aurora highlight */}
      <div
        className={`pointer-events-none absolute -top-24 -right-20 w-72 h-72 rounded-full blur-3xl transition-opacity duration-700 ${
          isConnected ? "bg-sky-500/15 opacity-100" : "bg-indigo-500/10 opacity-40"
        }`}
      />

      <div className="relative flex flex-col md:flex-row items-center gap-6">
        {/* Realistic Precision Xiaomi Pad 6 Render */}
        <div className="shrink-0 flex flex-col items-center">
          <div className="relative w-56 h-36 rounded-[18px] p-[3px] bg-gradient-to-br from-slate-300/60 via-slate-600/40 to-slate-800/80 shadow-[0_14px_30px_-8px_rgba(0,0,0,0.85)]">
            {/* Inner Black Glass Bezel */}
            <div className="relative w-full h-full rounded-[15px] bg-[#05070C] p-1.5 flex flex-col justify-between overflow-hidden">
              {/* Landscape front camera dot */}
              <span className="absolute top-[3px] left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-slate-600 z-20" />

              {/* Dual-Boot Display */}
              <div className="relative w-full h-full rounded-[11px] overflow-hidden border border-white/[0.08] flex">
                {/* Slot A Android side */}
                <div
                  className={`flex-1 p-2.5 flex flex-col justify-between transition-all duration-500 ${
                    slotAHighlight
                      ? "bg-gradient-to-br from-emerald-500/35 via-emerald-700/20 to-[#061318]"
                      : "bg-gradient-to-br from-emerald-950/40 to-[#070B12] opacity-75"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[8px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-400/15 text-emerald-300 border border-emerald-400/25">
                      Slot A
                    </span>
                    {slotAHighlight && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />}
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-100 leading-tight">HyperOS</div>
                    <div className="text-[9px] text-emerald-200/70">Android Stock</div>
                  </div>
                </div>

                {/* Crisp Vertical Divider */}
                <div className="w-px bg-gradient-to-b from-white/10 via-white/40 to-white/10 z-10" />

                {/* Slot B Fedora side */}
                <div
                  className={`flex-1 p-2.5 flex flex-col justify-between transition-all duration-500 ${
                    slotBHighlight
                      ? "bg-gradient-to-bl from-sky-400/35 via-blue-600/25 to-[#060E1F]"
                      : "bg-gradient-to-bl from-sky-950/40 to-[#070B12] opacity-75"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    {slotBHighlight ? (
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
                    ) : (
                      <span />
                    )}
                    <span className="text-[8px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-sky-400/15 text-sky-300 border border-sky-400/25">
                      Slot B
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] font-bold text-slate-100 leading-tight">Fedora 45</div>
                    <div className="text-[9px] text-sky-200/70">GNOME 7.1.7</div>
                  </div>
                </div>

                {/* Top Glass Reflection */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.11] via-transparent to-transparent" />
              </div>
            </div>
          </div>

          {/* USB-C Link Connector Indicator */}
          <div className="flex flex-col items-center -mt-px">
            <div className={`w-7 h-1.5 rounded-b-md border-x border-b ${isConnected ? "bg-sky-400/80 border-sky-300 shadow-[0_2px_10px_rgba(56,189,248,0.6)]" : "bg-slate-700 border-slate-600"}`} />
            <div className={`w-px h-2.5 ${isConnected ? "bg-gradient-to-b from-sky-400 to-transparent" : "bg-slate-700"}`} />
          </div>
        </div>

        {/* Right Hardware Telemetry Deck */}
        <div className="flex-1 min-w-0 w-full space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-slate-50">
                  {snapshot.headline}
                </h2>
                {snapshot.mode === "wrong_device" && <ShieldAlert className="w-4 h-4 text-rose-400" />}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">{snapshot.detail}</p>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                isConnected
                  ? "bg-emerald-500/12 border-emerald-400/30 text-emerald-300"
                  : snapshot.mode === "none"
                  ? "bg-white/[0.04] border-white/[0.08] text-slate-400"
                  : "bg-amber-500/12 border-amber-400/30 text-amber-300"
              }`}
            >
              <Usb className="w-3 h-3" />
              {isConnected ? "Verified pipa" : "Awaiting USB"}
            </span>
          </div>

          {/* 3-Column Spec Micro-Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div className="studio-well rounded-xl px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Cpu className="w-3 h-3 text-sky-400" />
                SoC / Codename
              </div>
              <div className="text-xs font-mono font-semibold text-slate-200 mt-0.5 truncate">
                SM8250 · pipa
              </div>
            </div>

            <div className="studio-well rounded-xl px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <MonitorSmartphone className="w-3 h-3 text-indigo-400" />
                USB Endpoint
              </div>
              <div className="text-xs font-mono font-semibold text-slate-200 mt-0.5 truncate tabular-nums">
                {activeSerial}
              </div>
            </div>

            <div className="studio-well rounded-xl px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <BatteryCharging className="w-3 h-3 text-emerald-400" />
                Battery
              </div>
              <div className="text-xs font-mono font-semibold text-slate-200 mt-0.5 tabular-nums">
                {snapshot.batteryPct !== null ? `${snapshot.batteryPct}%` : isConnected ? "OK" : "—"}
              </div>
            </div>
          </div>

          <div className="studio-well rounded-xl px-3.5 py-2 text-xs text-slate-300 flex items-center gap-2">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isConnected ? "bg-sky-400" : "bg-slate-500"}`} />
            <span>{snapshot.hint}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
