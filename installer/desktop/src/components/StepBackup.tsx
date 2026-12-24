import { CheckCircle2, Cpu, HardDrive, ShieldCheck } from "lucide-react";
import { BackupSummary, ProbeInfo, formatBytes } from "../types";

interface Props {
  probe: ProbeInfo | null;
  probePort: string | null;
  backup: BackupSummary | null;
  skipBackup: boolean;
  busy: boolean;
  hasInstallerBoot: boolean;
  onToggleSkipBackup: (val: boolean) => void;
  onProbe: () => void;
  onRunBackup: () => void;
}

export function StepBackup({
  probe,
  probePort,
  backup,
  skipBackup,
  busy,
  hasInstallerBoot,
  onToggleSkipBackup,
  onProbe,
  onRunBackup,
}: Props) {
  return (
    <div className="space-y-4">
      {/* Step 2.1: Read-Only UFS Probe */}
      <section className="studio-card rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-400" />
              1. Boot RAM-Only Installer & Probe UFS Storage
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Verifies <code className="font-mono text-slate-300">product=pipa</code>, boots RAM kernel cleanly over Slot B (Android Slot A untouched), and reads <code className="font-mono text-slate-300">/dev/sda</code> GPT layout.
            </p>
          </div>
          <button
            onClick={onProbe}
            disabled={busy || (!hasInstallerBoot && !probePort)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-sky-400 to-blue-500 hover:brightness-110 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-all disabled:opacity-45 cursor-pointer shrink-0 shadow-md shadow-sky-500/20"
          >
            <HardDrive className="w-3.5 h-3.5" />
            Connect & Probe Tablet
          </button>
        </div>

        {probe ? (
          <div className="studio-well rounded-xl border-emerald-500/30 p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
              <div className="rounded-lg bg-white/[0.03] p-2.5 border border-white/[0.06]">
                <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">USB Link</div>
                <div className="font-mono text-emerald-300 font-semibold mt-0.5">{probePort || "COM"}</div>
              </div>
              <div className="rounded-lg bg-white/[0.03] p-2.5 border border-white/[0.06]">
                <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">UFS Capacity</div>
                <div className="font-mono text-slate-100 font-semibold mt-0.5">{probe.diskGib.toFixed(2)} GiB</div>
              </div>
              <div className="rounded-lg bg-white/[0.03] p-2.5 border border-white/[0.06]">
                <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Sector Size</div>
                <div className="font-mono text-slate-100 font-semibold mt-0.5">{probe.sectorBytes} B</div>
              </div>
              <div className="rounded-lg bg-white/[0.03] p-2.5 border border-white/[0.06]">
                <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">GPT Check</div>
                <div className="font-mono text-emerald-300 font-semibold mt-0.5">
                  {probe.sgdiskVerify} ({probe.partitions.length})
                </div>
              </div>
            </div>

            <div className="text-[11px] font-mono text-slate-400 flex flex-wrap gap-x-5 gap-y-1">
              <span>boot_a: <strong className="text-slate-200">{probe.bootADev}</strong></span>
              <span>dtbo_a: <strong className="text-slate-200">{probe.dtboADev}</strong></span>
              <span>userdata: <strong className="text-slate-200">{probe.userdataDev}</strong></span>
              <span>
                linux:{" "}
                <strong className={probe.hasLinux ? "text-emerald-300" : "text-amber-300"}>
                  {probe.hasLinux ? probe.linuxDev : "Not created yet"}
                </strong>
              </span>
            </div>
          </div>
        ) : (
          <div className="studio-well rounded-xl px-3.5 py-3 text-xs text-slate-400 font-mono">
            Awaiting hardware probe — plug in Xiaomi Pad 6 and click Connect & Probe Tablet.
          </div>
        )}
      </section>

      {/* Step 2.2: SHA-256 Verified PC Backup */}
      <section className="studio-card rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              2. SHA-256 Verified PC Backup
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Streams <code className="font-mono text-slate-300">gpt_sda.bin</code>, <code className="font-mono text-slate-300">dtbo_a.img</code>, and <code className="font-mono text-slate-300">boot_a.img</code> over flow-controlled 4 KB CRC32 chunks (~20s).
            </p>
          </div>
          <button
            onClick={onRunBackup}
            disabled={busy || (!hasInstallerBoot && !probePort)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 hover:brightness-110 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-all disabled:opacity-45 cursor-pointer shrink-0 shadow-md shadow-emerald-500/20"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Run Verified Backup
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={skipBackup}
            onChange={(e) => onToggleSkipBackup(e.target.checked)}
            className="studio-check"
          />
          I already have a verified backup saved from an earlier run
        </label>

        {backup ? (
          <div className="studio-well rounded-xl border-emerald-500/30 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Verified backup saved in <span className="font-mono text-slate-200">{backup.dir}</span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {backup.files.map((bf) => (
                <div key={bf.fileName} className="py-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-slate-200 font-semibold">{bf.fileName}</span>
                  <span className="text-slate-400">{formatBytes(bf.bytes)}</span>
                  <span className="text-emerald-400">sha256: {bf.sha256.slice(0, 16)}…</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="studio-well rounded-xl px-3.5 py-2.5 text-xs text-amber-300/90">
            {skipBackup
              ? "Backup skipped by user confirmation."
              : "Recommended before any repartition or Slot B modification."}
          </div>
        )}
      </section>
    </div>
  );
}
