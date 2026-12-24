import { AlertTriangle, CheckCircle2, Lock } from "lucide-react";
import { useState } from "react";
import { ProbeInfo, RepartitionPlan } from "../types";

interface Props {
  probe: ProbeInfo | null;
  plan: RepartitionPlan | null;
  planError: string | null;
  fedoraGib: number;
  maxFedoraGib: number;
  includeEsp: boolean;
  skipRepart: boolean;
  busy: boolean;
  hasBackup: boolean;
  onChangeFedoraGib: (gib: number) => void;
  onToggleEsp: (val: boolean) => void;
  onToggleSkipRepart: (val: boolean) => void;
  onExecuteRepartition: (confirmToken: string) => void;
}

export function StepStorage({
  probe,
  plan,
  planError,
  fedoraGib,
  maxFedoraGib,
  includeEsp,
  skipRepart,
  busy,
  hasBackup,
  onChangeFedoraGib,
  onToggleEsp,
  onToggleSkipRepart,
  onExecuteRepartition,
}: Props) {
  const [confirmText, setConfirmText] = useState("");

  const previewTotal = 216.0;
  const espGib = includeEsp ? 0.125 : 0;
  const displayAndroid = skipRepart
    ? null
    : plan
    ? plan.androidGib
    : Math.max(24, previewTotal - fedoraGib - espGib);
  const displayFedora = skipRepart ? null : plan ? plan.fedoraGib : fedoraGib;
  const sumGib = (displayAndroid || 1) + espGib + (displayFedora || 0);
  const androidPct = displayAndroid ? (displayAndroid / sumGib) * 100 : 100;
  const espPct = !skipRepart && includeEsp ? Math.max(1.5, (espGib / sumGib) * 100) : 0;
  const fedoraPct = Math.max(0, 100 - androidPct - espPct);

  return (
    <div className="space-y-4">
      {probe?.hasLinux && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="text-xs text-emerald-100">
            <strong>Existing <code className="font-mono">linux</code> partition detected!</strong>{" "}
            Safe Update Mode is active — repartitioning is skipped and 100% of your Android data remains intact.
          </div>
        </div>
      )}

      <section className="rounded-2xl bg-[#0D1424]/90 border border-slate-800/90 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Partition Studio (Android vs Fedora)</h3>
            <p className="text-xs text-slate-400">
              Exact 4096-byte UFS LBA arithmetic · 1 MiB aligned · zero overlap with partition 33 (<code className="font-mono">rescue</code>).
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 bg-slate-900/90 border border-slate-700/80 px-3 py-1.5 rounded-xl cursor-pointer">
            <input
              type="checkbox"
              checked={skipRepart}
              onChange={(e) => onToggleSkipRepart(e.target.checked)}
              className="rounded border-slate-600 bg-slate-800 text-emerald-400 focus:ring-0"
            />
            Skip Repartitioning
          </label>
        </div>

        {/* 3 Live Metric Cards */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-[#070B14] border border-slate-800 p-3 border-t-2 border-t-indigo-500">
            <div className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
              Android (userdata)
            </div>
            <div className="text-lg font-bold font-mono text-slate-100 mt-0.5">
              {skipRepart
                ? "Untouched"
                : displayAndroid !== null
                ? `${plan ? "" : "~"}${displayAndroid.toFixed(1)} GiB`
                : "--"}
            </div>
          </div>
          <div className="rounded-xl bg-[#070B14] border border-slate-800 p-3 border-t-2 border-t-amber-400">
            <div className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
              EFI / U-Boot (esp)
            </div>
            <div className="text-lg font-bold font-mono text-slate-100 mt-0.5">
              {skipRepart ? "Untouched" : includeEsp ? "128 MiB" : "Disabled"}
            </div>
          </div>
          <div className="rounded-xl bg-[#070B14] border border-slate-800 p-3 border-t-2 border-t-sky-400">
            <div className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
              Fedora 45 (linux)
            </div>
            <div className="text-lg font-bold font-mono text-sky-300 mt-0.5">
              {skipRepart
                ? "Existing"
                : displayFedora !== null
                ? `${displayFedora.toFixed(1)} GiB`
                : "--"}
            </div>
          </div>
        </div>

        {/* Proportional Bar */}
        <div className="h-9 rounded-xl overflow-hidden flex border border-slate-700/80 bg-[#070B14] font-semibold text-xs">
          {skipRepart ? (
            <div className="w-full bg-emerald-500/20 text-emerald-200 flex items-center justify-center">
              Safe Mode — Existing Partitions Preserved
            </div>
          ) : (
            <>
              <div
                style={{ width: `${androidPct}%` }}
                className="bg-indigo-600/90 text-white flex items-center justify-center transition-all duration-150 truncate px-2"
              >
                Android · {displayAndroid?.toFixed(1)} GiB
              </div>
              {espPct > 0 && (
                <div
                  style={{ width: `${espPct}%` }}
                  title="128 MiB FAT32 ESP"
                  className="bg-amber-400 transition-all duration-150"
                />
              )}
              <div
                style={{ width: `${fedoraPct}%` }}
                className="bg-sky-400 text-slate-950 font-bold flex items-center justify-center transition-all duration-150 truncate px-2"
              >
                Fedora · {displayFedora?.toFixed(1)} GiB
              </div>
            </>
          )}
        </div>

        {/* Scrubber & Presets */}
        <div className="space-y-3">
          <div className="flex items-center gap-4">
            <span className="text-xs font-medium text-slate-300 shrink-0">Fedora Size:</span>
            <input
              type="range"
              min={24}
              max={Math.max(25, maxFedoraGib)}
              value={Math.min(fedoraGib, Math.max(25, maxFedoraGib))}
              disabled={skipRepart}
              onChange={(e) => onChangeFedoraGib(Number(e.target.value))}
              className="pipa-range flex-1 disabled:opacity-40"
            />
            <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-300 font-mono text-xs font-bold shrink-0">
              {fedoraGib} GiB
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[48, 64, 96, 128].map((sz) => (
                <button
                  key={sz}
                  disabled={skipRepart || sz > maxFedoraGib}
                  onClick={() => onChangeFedoraGib(sz)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono border transition-colors cursor-pointer disabled:opacity-40 ${
                    fedoraGib === sz && !skipRepart
                      ? "bg-sky-500/20 border-sky-400/60 text-sky-300 font-bold"
                      : "bg-slate-900 border-slate-700/80 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {sz} GiB
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeEsp}
                disabled={skipRepart}
                onChange={(e) => onToggleEsp(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-sky-400 focus:ring-0"
              />
              Include 128 MiB FAT32 ESP (U-Boot)
            </label>
          </div>
        </div>

        {/* LBA Details */}
        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3.5 py-2.5 text-[11px] font-mono text-slate-300 whitespace-pre-line">
          {skipRepart
            ? "Repartition skipped: Android userdata & current partition layout will not be modified."
            : planError
            ? `⚠ ${planError}`
            : plan
            ? [
                `userdata #${plan.userdataNum}: LBA ${plan.userdataStartLba}..${plan.userdataEndLba} (${plan.androidGib.toFixed(2)} GiB Android)`,
                plan.includeEsp
                  ? `esp      #${plan.espNum}: LBA ${plan.espStartLba}..${plan.espEndLba} (${plan.espMib} MiB FAT32)`
                  : null,
                `linux    #${plan.linuxNum}: LBA ${plan.linuxStartLba}..${plan.linuxEndLba} (${plan.fedoraGib.toFixed(2)} GiB Fedora)`,
              ]
                .filter(Boolean)
                .join("\n")
            : "Preview mode — probe tablet in Step 2 for exact hardware UFS LBA sectors."}
        </div>
      </section>

      {/* Protected Destructive Action Box */}
      {!skipRepart && (
        <section className="rounded-2xl bg-rose-950/25 border border-rose-500/40 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-200">
              <strong>First-time repartition wipes Android userdata once.</strong> Make sure you backed up personal files and completed the Step 2 PC backup first.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-slate-300 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-rose-400" />
              Type <code className="font-mono text-rose-300 font-bold">REPARTITION</code>:
            </span>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="REPARTITION"
              className="w-40 bg-[#070B14] border border-rose-500/40 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-rose-400"
            />
            <button
              disabled={busy || confirmText.trim() !== "REPARTITION" || !probe || !hasBackup}
              onClick={() => onExecuteRepartition(confirmText)}
              className="px-4 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer"
            >
              Execute Repartition
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
