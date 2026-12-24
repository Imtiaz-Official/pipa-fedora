import { CheckCircle2, Play, ShieldAlert, Smartphone, Terminal } from "lucide-react";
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
  const hasFedora = Boolean(assets.fedoraArchive || (assets.bootImg && assets.rootImg));
  const hasBackup = Boolean(backup || skipBackup);

  const checks = [
    {
      label: "Fedora 45 Release Image",
      ok: hasFedora,
      detail: assets.fedoraArchive?.name || (assets.rootImg ? "boot.img + root.img" : "Not selected in Step 1"),
    },
    {
      label: "Zero-TWRP Provisioning Boot",
      ok: Boolean(assets.installerBootImg),
      detail: assets.installerBootImg?.name || "Optional (falls back to user/147147)",
    },
    {
      label: "Safety PC Backup",
      ok: hasBackup,
      detail: backup ? `Verified in ${backup.dir}` : skipBackup ? "Skipped by user" : "Recommended in Step 2",
    },
    {
      label: "Target Partition (linux)",
      ok: Boolean(probe?.hasLinux || !probe),
      detail: probe?.hasLinux ? `Ready (${probe.linuxDev})` : "Ensure linux exists (Step 3) before real flash",
    },
    {
      label: "First-Boot Identity",
      ok: Boolean(config.username && config.password && config.hostname),
      detail: `${config.username}@${config.hostname} · ${config.timezone}`,
    },
  ];

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-[#0D1424]/90 border border-slate-800/90 p-4 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Pre-Flight Safety Gate & Slot B Deployment</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Flashes <code className="font-mono text-slate-300">boot_b</code> + <code className="font-mono text-slate-300">linux</code>, clears <code className="font-mono text-slate-300">dtbo_b</code>, injects <code className="font-mono text-slate-300">/etc/pipa-firstboot.env</code>, activates Slot B, and boots Fedora 45 GNOME. Android Slot A is never touched.
          </p>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800/90 divide-y divide-slate-800/70">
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
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 ${
                  c.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"
                }`}
              >
                {c.ok ? "PASS" : "CHECK"}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            onClick={() => onFlash(true)}
            disabled={busy}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Terminal className="w-3.5 h-3.5 text-sky-400" />
            Dry-Run Preview (Zero Writes)
          </button>

          <button
            onClick={() => onFlash(false)}
            disabled={busy || !hasFedora}
            className="px-5 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold inline-flex items-center gap-2 shadow-lg shadow-sky-500/20 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Flash & Boot Fedora 45 GNOME
          </button>
        </div>
      </section>

      <section className="rounded-2xl bg-[#0D1424]/90 border border-slate-800/90 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-emerald-400" />
            Install Pipa DualBoot Switcher APK on Android
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            {snapshot.mode === "adb"
              ? "Android ADB connected — click Install APK for 1-tap switching from HyperOS."
              : "Boot into Android with USB Debugging enabled to install PipaDualBootSwitcher.apk."}
          </p>
        </div>
        <button
          onClick={onInstallApk}
          disabled={busy || snapshot.mode !== "adb"}
          className="px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer shrink-0"
        >
          Install APK via ADB
        </button>
      </section>
    </div>
  );
}
