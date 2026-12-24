import { Check, HardDrive, RefreshCw, RotateCcw, ShieldCheck, SlidersHorizontal, Sparkles, Sun, UserCog, Zap } from "lucide-react";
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
  onOpenRecovery: () => void;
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
  onOpenRecovery,
}: Props) {
  const statusDotColor =
    snapshot.mode === "adb"
      ? "bg-[#2EA043]"
      : snapshot.mode === "fastboot" || snapshot.mode === "installer"
      ? "bg-[#2F81F7]"
      : snapshot.mode === "wrong_device"
      ? "bg-[#E5484D]"
      : snapshot.mode === "none"
      ? "bg-[#4B5563]"
      : "bg-amber-400";

  const statusTextColor =
    snapshot.mode === "adb"
      ? "text-emerald-400"
      : snapshot.mode === "fastboot" || snapshot.mode === "installer"
      ? "text-[#F3F4F6]"
      : snapshot.mode === "wrong_device"
      ? "text-[#E5484D]"
      : snapshot.mode === "none"
      ? "text-[#9CA3AF]"
      : "text-amber-400";

  return (
    <aside className="w-60 shrink-0 bg-[#0E1014] border-r border-[#1F232C] flex flex-col justify-between p-3">
      {/* Workflow Steps */}
      <div>
        <div className="px-2 pb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
            Workflow
          </span>
          <span className="text-[11px] font-mono text-[#6B7280] tabular-nums">
            {stepDone.filter(Boolean).length}/{STEPS.length}
          </span>
        </div>

        <nav className="space-y-0.5">
          {STEPS.map((st, idx) => {
            const active = idx === currentStep;
            const done = stepDone[idx];
            return (
              <button
                key={st.title}
                onClick={() => onSelectStep(idx)}
                className={`group w-full text-left rounded-lg px-2.5 py-2 flex items-center gap-2.5 transition-colors cursor-pointer relative ${
                  active
                    ? "bg-[#1A1E26] text-[#F3F4F6]"
                    : "bg-transparent hover:bg-[#151820] text-[#9CA3AF] hover:text-[#F3F4F6]"
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-[#2F81F7]" />
                )}

                <span
                  className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 text-[11px] font-mono font-semibold tabular-nums transition-colors ${
                    done
                      ? "bg-[#2EA043]/15 text-emerald-400"
                      : active
                      ? "bg-[#2F81F7]/20 text-[#2F81F7]"
                      : "bg-[#161922] text-[#6B7280] group-hover:text-[#9CA3AF]"
                  }`}
                >
                  {done ? <Check className="w-3 h-3" strokeWidth={2.5} /> : idx + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[12.5px] font-medium truncate ${
                      active ? "text-[#F3F4F6]" : done ? "text-[#D1D5DB]" : "text-[#9CA3AF] group-hover:text-[#F3F4F6]"
                    }`}
                  >
                    {st.title}
                  </div>
                  <div className="text-[11px] text-[#6B7280] truncate">{st.sub}</div>
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Device Connection Summary */}
      <div className="panel-inset rounded-lg p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#6B7280]">
            Device Connection
          </span>
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotColor}`} />
        </div>

        <div className="min-w-0">
          <div className={`text-xs font-medium leading-snug break-words ${statusTextColor}`}>
            {snapshot.headline}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5 leading-snug break-words">
            {snapshot.detail}
          </div>
        </div>

        <div className="pt-1 border-t border-[#1C2029] space-y-1">
          <button
            onClick={onScan}
            disabled={busy}
            className="w-full py-1.5 px-2.5 rounded-md bg-[#161922] hover:bg-[#1D212D] border border-[#222630] text-[11.5px] font-medium text-[#F3F4F6] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3 text-[#9CA3AF]" />
            Scan USB
          </button>

          {snapshot.mode === "adb" && (
            <button
              onClick={onFixBrightness}
              disabled={busy}
              className="w-full py-1.5 px-2.5 rounded-md bg-[#161922] hover:bg-[#1D212D] border border-[#222630] text-[11.5px] font-medium text-[#9CA3AF] hover:text-[#F3F4F6] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
            >
              <Sun className="w-3 h-3" />
              Reset Panel
            </button>
          )}

          <button
            onClick={onRestoreAndroid}
            disabled={busy || snapshot.mode === "adb"}
            title={
              snapshot.mode === "adb"
                ? "Tablet is already booted in Android (ADB active)"
                : "Switch active boot slot back to Slot A (Android)"
            }
            className="w-full py-1.5 px-2.5 rounded-md bg-transparent hover:bg-[#161922] border border-[#1F232C] text-[11.5px] font-medium text-[#9CA3AF] hover:text-[#F3F4F6] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            {snapshot.mode === "adb" ? "Already in Android" : "Switch to Android"}
          </button>

          <button
            onClick={onOpenRecovery}
            disabled={busy}
            className="w-full py-1.5 px-2.5 rounded-md bg-[#161922] hover:bg-[#1D212D] border border-[#222630] text-[11.5px] font-medium text-[#9CA3AF] hover:text-[#F3F4F6] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3" />
            Recovery & Utilities...
          </button>
        </div>
      </div>
    </aside>
  );
}
