import { Check, HardDrive, RefreshCw, RotateCcw, ShieldCheck, Sparkles, Sun, UserCog, Zap } from "lucide-react";
import { DeviceSnapshot } from "../types";

export const STEPS = [
  { title: "Device & Release", sub: "USB diagnostics & files", icon: Zap },
  { title: "Safety Backup", sub: "SHA-256 GPT, boot & dtbo", icon: ShieldCheck },
  { title: "Partition Studio", sub: "Android vs Fedora split", icon: HardDrive },
  { title: "Fedora Account", sub: "User, timezone & Wi-Fi", icon: UserCog },
  { title: "Flash & Boot", sub: "Provision & boot Slot B", icon: Sparkles },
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
  const statusDotColor =
    snapshot.mode === "adb"
      ? "bg-emerald-400 shadow-emerald-400/60"
      : snapshot.mode === "fastboot" || snapshot.mode === "installer"
      ? "bg-sky-400 shadow-sky-400/60"
      : snapshot.mode === "wrong_device"
      ? "bg-rose-500 shadow-rose-500/60"
      : snapshot.mode === "none"
      ? "bg-slate-500"
      : "bg-amber-400 shadow-amber-400/60";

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
    <aside className="w-64 shrink-0 bg-[#0A0F1A] border-r border-slate-800/80 flex flex-col justify-between p-3.5">
      <div className="space-y-1.5">
        <div className="px-2 pb-2">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
            Installation Workflow
          </p>
        </div>

        {STEPS.map((st, idx) => {
          const active = idx === currentStep;
          const done = stepDone[idx];
          const Icon = st.icon;
          return (
            <button
              key={st.title}
              onClick={() => onSelectStep(idx)}
              className={`w-full text-left rounded-xl px-3 py-2.5 flex items-center gap-3 transition-all cursor-pointer border relative overflow-hidden ${
                active
                  ? "bg-sky-500/10 border-sky-500/35 text-white shadow-sm shadow-sky-950/40"
                  : "bg-transparent border-transparent hover:bg-slate-800/40 text-slate-400 hover:text-slate-200"
              }`}
            >
              {active && (
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-sky-400" />
              )}
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold border ${
                  done
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    : active
                    ? "bg-sky-500/20 border-sky-400/50 text-sky-300"
                    : "bg-slate-800/80 border-slate-700/70 text-slate-400"
                }`}
              >
                {done ? <Check className="w-3.5 h-3.5" strokeWidth={2.8} /> : <Icon className="w-3.5 h-3.5" />}
              </div>
              <div className="min-w-0">
                <div className={`text-xs font-semibold truncate ${active ? "text-slate-50" : done ? "text-emerald-300" : "text-slate-300"}`}>
                  {idx + 1}. {st.title}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{st.sub}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Live USB Monitor & Quick Actions */}
      <div className="rounded-xl bg-[#0F1626] border border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
            Live USB Monitor
          </span>
          <span className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            AUTO
          </span>
        </div>

        <div className="flex items-start gap-2">
          <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 shadow-sm ${statusDotColor}`} />
          <div className="min-w-0">
            <div className={`text-xs font-semibold leading-tight break-words ${statusTextColor}`}>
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
            className="w-full py-1.5 px-2.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/70 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Scan Tablet
          </button>

          {snapshot.mode === "adb" && (
            <button
              onClick={onFixBrightness}
              disabled={busy}
              className="w-full py-1.5 px-2.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-xs font-medium text-sky-300 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Sun className="w-3 h-3" />
              Reset HyperOS Panel
            </button>
          )}

          <button
            onClick={onRestoreAndroid}
            disabled={busy}
            className="w-full py-1.5 px-2.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-xs font-medium text-amber-300 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Restore Android (Slot A)
          </button>
        </div>
      </div>
    </aside>
  );
}
