import { Check, HardDrive, RefreshCw, RotateCcw, ShieldCheck, Sparkles, Sun, UserCog, Zap } from "lucide-react";
import { DeviceSnapshot } from "../types";

export const STEPS = [
  { title: "Device & Release", sub: "USB link & Fedora archive", icon: Zap },
  { title: "Safety Backup", sub: "SHA-256 GPT, boot & dtbo", icon: ShieldCheck },
  { title: "Partition Studio", sub: "Android vs Fedora sizing", icon: HardDrive },
  { title: "Fedora Account", sub: "User, timezone & Wi-Fi", icon: UserCog },
  { title: "Flash & Boot", sub: "Provision & launch Slot B", icon: Sparkles },
];

interface Props {
  currentStep: number;
  stepDone: boolean[];
  snapshot: DeviceSnapshot;
  busy: boolean;
  onSelectStep: (idx: number) => void;
  onScan: () => void;
  onRestoreAndroid: () => void;
  onFixBrightness: () => void;
}

export function Sidebar({
  currentStep,
  stepDone,
  snapshot,
  busy,
  onSelectStep,
  onScan,
  onRestoreAndroid,
  onFixBrightness,
}: Props) {
  const isOnline = snapshot.mode === "adb" || snapshot.mode === "fastboot" || snapshot.mode === "installer";

  const statusDotColor =
    snapshot.mode === "adb"
      ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
      : snapshot.mode === "fastboot" || snapshot.mode === "installer"
      ? "bg-sky-400 shadow-[0_0_8px_#38bdf8]"
      : snapshot.mode === "wrong_device"
      ? "bg-rose-500 shadow-[0_0_8px_#f43f5e]"
      : snapshot.mode === "none"
      ? "bg-slate-600"
      : "bg-amber-400 shadow-[0_0_8px_#fbbf24]";

  const statusTextColor =
    snapshot.mode === "adb"
      ? "text-emerald-300"
      : snapshot.mode === "fastboot" || snapshot.mode === "installer"
      ? "text-sky-300"
      : snapshot.mode === "wrong_device"
      ? "text-rose-400"
      : snapshot.mode === "none"
      ? "text-slate-300"
      : "text-amber-300";

  return (
    <aside className="w-[268px] shrink-0 bg-[#080B12] border-r border-white/[0.06] flex flex-col justify-between p-4">
      {/* Connected Workflow Rail */}
      <div>
        <div className="px-2 pb-3 flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
            Deployment Pipeline
          </span>
          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
            {stepDone.filter(Boolean).length}/{STEPS.length}
          </span>
        </div>

        <div className="relative space-y-1">
          {/* Vertical connector guide behind step icons */}
          <div className="pointer-events-none absolute left-[26px] top-6 bottom-6 w-px bg-white/[0.07]" />

          {STEPS.map((st, idx) => {
            const active = idx === currentStep;
            const done = stepDone[idx];
            const Icon = st.icon;
            return (
              <button
                key={st.title}
                onClick={() => onSelectStep(idx)}
                className={`group w-full text-left rounded-xl px-2.5 py-2.5 flex items-center gap-3 transition-all cursor-pointer border relative ${
                  active
                    ? "bg-gradient-to-r from-sky-500/[0.13] to-indigo-500/[0.04] border-sky-400/30 text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
                    : "bg-transparent border-transparent hover:bg-white/[0.03] text-slate-400 hover:text-slate-200"
                }`}
              >
                <div
                  className={`relative z-10 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold border transition-all ${
                    done
                      ? "bg-[#0D2620] border-emerald-400/45 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.18)]"
                      : active
                      ? "bg-[#0E2238] border-sky-400/60 text-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.22)]"
                      : "bg-[#0E131E] border-white/[0.08] text-slate-500 group-hover:text-slate-300 group-hover:border-white/[0.14]"
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" strokeWidth={2.8} /> : <Icon className="w-3.5 h-3.5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-semibold truncate flex items-center justify-between ${
                      active ? "text-slate-50" : done ? "text-emerald-300" : "text-slate-300"
                    }`}
                  >
                    <span className="truncate">
                      {idx + 1}. {st.title}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">{st.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Hardware Telemetry & Recovery Card */}
      <div className="studio-card rounded-2xl p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-[0.12em] uppercase text-slate-400">
            Target Hardware
          </span>
          <span
            className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
              isOnline
                ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                : "bg-white/[0.03] border-white/[0.07] text-slate-400"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? "bg-emerald-400 animate-pulse" : "bg-slate-500"}`} />
            {isOnline ? "LINKED" : "AUTO"}
          </span>
        </div>

        <div className="flex items-start gap-2.5">
          <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${statusDotColor}`} />
          <div className="min-w-0">
            <div className={`text-xs font-semibold leading-snug break-words ${statusTextColor}`}>
              {snapshot.headline}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 leading-snug break-words">
              {snapshot.detail}
            </div>
          </div>
        </div>

        <div className="pt-1 space-y-1.5">
          <button
            onClick={onScan}
            disabled={busy}
            className="w-full py-1.5 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3 text-sky-400" />
            Scan USB Bus
          </button>

          {snapshot.mode === "adb" && (
            <button
              onClick={onFixBrightness}
              disabled={busy}
              className="w-full py-1.5 px-2.5 rounded-lg bg-sky-500/[0.09] hover:bg-sky-500/[0.16] border border-sky-400/25 text-xs font-medium text-sky-300 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
            >
              <Sun className="w-3 h-3" />
              Reset HyperOS Panel
            </button>
          )}

          <button
            onClick={onRestoreAndroid}
            disabled={busy}
            className="w-full py-1.5 px-2.5 rounded-lg bg-amber-500/[0.08] hover:bg-amber-500/[0.15] border border-amber-400/25 text-xs font-medium text-amber-300 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Boot Android (Slot A)
          </button>
        </div>
      </div>
    </aside>
  );
}
