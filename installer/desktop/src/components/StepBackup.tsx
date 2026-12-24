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
      <section className="rounded-2xl bg-[#0D1424]/90 border border-slate-800/90 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-400" />
              1. Boot RAM-Only Installer & Inspect UFS Storage (Read-Only)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Safely verifies <span className="font-mono text-slate-300">product=pipa</span>, switches temporarily to Slot B for mainline boot (Android Slot A untouched), and probes <span className="font-mono text-slate-300">/dev/sda</span>.
            </p>
          </div>
          <button
            onClick={onProbe}
            disabled={busy || (!hasInstallerBoot && !probePort)}
            className="px-4 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <HardDrive className="w-3.5 h-3.5" />
            Connect & Probe Tablet
          </button>
        </div>

        {probe ? (
          <div className="rounded-xl bg-[#070B14] border border-emerald-500/30 p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-lg bg-slate-900/80 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-500 uppercase font-bold">USB Link</div>
                <div className="font-mono text-emerald-300 font-semibold mt-0.5">{probePort || "COM"}</div>
              </div>
              <div className="rounded-lg bg-slate-900/80 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-500 uppercase font-bold">UFS Capacity</div>
                <div className="font-mono text-slate-100 font-semibold mt-0.5">{probe.diskGib.toFixed(2)} GiB</div>
              </div>
              <div className="rounded-lg bg-slate-900/80 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-500 uppercase font-bold">Logical Sectors</div>
                <div className="font-mono text-slate-100 font-semibold mt-0.5">{probe.sectorBytes} B</div>
              </div>
              <div className="rounded-lg bg-slate-900/80 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-500 uppercase font-bold">GPT Integrity</div>
                <div className="font-mono text-emerald-300 font-semibold mt-0.5">
                  {probe.sgdiskVerify} ({probe.partitions.length} parts)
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
          <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3.5 py-3 text-xs text-slate-400 font-mono">
            Waiting for probe — plug in your Pad 6 via USB and click Connect & Probe Tablet.
          </div>
        )}
      </section>

      {/* Step 2.2: SHA-256 Verified PC Backup */}
      <section className="rounded-2xl bg-[#0D1424]/90 border border-slate-800/90 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              2. Mandatory SHA-256 Verified PC Backup
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Streams <span className="font-mono text-slate-300">gpt_sda.bin</span>, <span className="font-mono text-slate-300">dtbo_a.img</span>, and <span className="font-mono text-slate-300">boot_a.img</span> over flow-controlled 4 KB CRC32 chunks (~20s total).
            </p>
          </div>
          <button
            onClick={onRunBackup}
            disabled={busy || (!hasInstallerBoot && !probePort)}
            className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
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
            className="rounded border-slate-700 bg-slate-900 text-sky-400 focus:ring-0"
          />
          I already saved a verified PC backup from a previous session
        </label>

        {backup ? (
          <div className="rounded-xl bg-[#070B14] border border-emerald-500/30 p-3 space-y-2">
            <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Verified backup saved to <span className="font-mono text-slate-200">{backup.dir}</span>
            </div>
            <div className="divide-y divide-slate-800/80">
              {backup.files.map((bf) => (
                <div key={bf.fileName} className="py-1.5 flex items-center justify-between text-[11px] font-mono">
                  <span className="text-slate-200 font-semibold">{bf.fileName}</span>
                  <span className="text-slate-400">{formatBytes(bf.bytes)}</span>
                  <span className="text-emerald-400">sha256: {bf.sha256.slice(0, 16)}…</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3.5 py-2.5 text-xs text-amber-300/90">
            {skipBackup
              ? "Backup skipped by user confirmation."
              : "Recommended before any repartition or dual-boot modification."}
          </div>
        )}
      </section>
    </div>
  );
}
