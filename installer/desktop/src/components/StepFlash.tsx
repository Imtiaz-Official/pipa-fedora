import { CheckCircle2, Eye, EyeOff, Play, ShieldAlert, Smartphone, Terminal } from "lucide-react";
import { useState } from "react";
import { BackupSummary, DeviceSnapshot, FirstBootConfig, LocalReleaseAssets, ProbeInfo } from "../types";

interface Props {
  snapshot: DeviceSnapshot;
  assets: LocalReleaseAssets;
  probe: ProbeInfo | null;
  backup: BackupSummary | null;
  skipBackup: boolean;
  config: FirstBootConfig;
  busy: boolean;
  onFlash: (dryRun: boolean) => void;
  onInstallApk: () => void;
}

export function StepFlash({
  snapshot,
  assets,
  probe,
  backup,
  skipBackup,
  config,
  busy,
  onFlash,
  onInstallApk,
}: Props) {
  const [showPass, setShowPass] = useState(false);
  const hasFedora = Boolean(assets.fedoraArchive || (assets.bootImg && assets.rootImg));
  const hasBackup = Boolean(backup || skipBackup);

  const checks = [
    {
      label: "Fedora 45 Release Image",
      ok: hasFedora,
      detail: assets.fedoraArchive?.name || (assets.rootImg ? "boot.img + root.img" : "Not selected in Step 1"),
      hasEye: false,
    },
    {
      label: "Zero-TWRP Provisioning Boot",
      ok: Boolean(assets.installerBootImg),
      detail: assets.installerBootImg?.name || "Optional (falls back to user/147147)",
      hasEye: false,
    },
    {
      label: "Safety PC Backup",
      ok: hasBackup,
      detail: backup ? `Verified in ${backup.dir}` : skipBackup ? "Skipped by user" : "Recommended in Step 2",
      hasEye: false,
    },
    {
      label: "Target Partition (linux)",
      ok: Boolean(probe?.hasLinux || !probe),
      detail: probe?.hasLinux ? `Ready (${probe.linuxDev})` : "Ensure linux exists (Step 3) before real flash",
      hasEye: false,
    },
    {
      label: "First-Boot Identity",
      ok: Boolean(config.username && config.password && config.hostname),
      detail: `${config.username}@${config.hostname} · pass: ${
        showPass ? config.password || "—" : "•".repeat(Math.max(4, config.password.length))
      } · ${config.timezone}`,
      hasEye: true,
    },
  ];

  return (
    <div className="space-y-4">
      <section className="studio-card rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Pre-Flight Gate & Slot B Deployment</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Flashes <code className="font-mono text-slate-300">boot_b</code> + <code className="font-mono text-slate-300">linux</code>, clears <code className="font-mono text-slate-300">dtbo_b</code>, writes <code className="font-mono text-slate-300">/etc/pipa-firstboot.env</code>, activates Slot B, and boots Fedora Linux. Android Slot A stays untouched.
          </p>
        </div>

        <div className="studio-well rounded-xl divide-y divide-white/[0.05]">
          {checks.map((c) => (
            <div key={c.label} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {c.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-200">{c.label}</div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">{c.detail}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {c.hasEye && (
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    title={showPass ? "Hide password" : "Show password"}
                    className="p-1 rounded-md text-slate-400 hover:text-sky-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                )}
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                    c.ok
                      ? "bg-emerald-500/12 border-emerald-400/25 text-emerald-300"
                      : "bg-amber-500/12 border-amber-400/25 text-amber-300"
                  }`}
                >
                  {c.ok ? "PASS" : "CHECK"}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            onClick={() => onFlash(true)}
            disabled={busy}
            className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-slate-200 inline-flex items-center gap-2 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <Terminal className="w-3.5 h-3.5 text-sky-400" />
            Dry-Run Preview (Zero Writes)
          </button>

          <button
            onClick={() => onFlash(false)}
            disabled={busy || !hasFedora}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-400 to-blue-500 hover:brightness-110 text-slate-950 text-xs font-bold inline-flex items-center gap-2 shadow-lg shadow-sky-500/25 transition-all disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Flash & Boot Fedora Linux
          </button>
        </div>
      </section>

      <section className="studio-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-emerald-400" />
            Install DualBoot Switcher APK on Android
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            {snapshot.mode === "adb"
              ? "Android ADB linked — click Install APK for 1-tap switching from HyperOS."
              : "Boot Android with USB Debugging enabled to push PipaDualBootSwitcher.apk."}
          </p>
        </div>
        <button
          onClick={onInstallApk}
          disabled={busy || snapshot.mode !== "adb"}
          className="px-4 py-2 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer shrink-0"
        >
          Install APK via ADB
        </button>
      </section>
    </div>
  );
}
