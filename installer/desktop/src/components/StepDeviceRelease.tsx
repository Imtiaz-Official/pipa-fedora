import { CheckCircle2, Download, FolderOpen, FileArchive, HardDriveDownload, RefreshCw, Wrench } from "lucide-react";
import { DeviceSnapshot, LocalReleaseAssets, formatBytes } from "../types";
import { Pad6DeviceCard } from "./Pad6DeviceCard";

interface Props {
  snapshot: DeviceSnapshot;
  assets: LocalReleaseAssets;
  releaseMode: "local" | "github";
  busy: boolean;
  onSetReleaseMode: (mode: "local" | "github") => void;
  onBrowseZip: () => void;
  onBrowseFolder: () => void;
  onAutoScan: () => void;
  onDownloadRelease: () => void;
  onInstallTools: () => void;
}

export function StepDeviceRelease({
  snapshot,
  assets,
  releaseMode,
  busy,
  onSetReleaseMode,
  onBrowseZip,
  onBrowseFolder,
  onAutoScan,
  onDownloadRelease,
  onInstallTools,
}: Props) {
  const hasFedora = Boolean(assets.fedoraArchive || (assets.bootImg && assets.rootImg));
  const toolsOk = Boolean(snapshot.adbPath && snapshot.fastbootPath);

  const diagRows = [
    {
      label: "Android (ADB)",
      ok: snapshot.adbState === "device",
      warn: snapshot.adbState === "unauthorized" || snapshot.adbState === "offline",
      badge:
        snapshot.adbState === "device"
          ? "READY"
          : snapshot.adbState === "none"
          ? "OFFLINE"
          : snapshot.adbState.toUpperCase(),
      value:
        snapshot.adbState === "device"
          ? `${snapshot.adbSerial} · ${snapshot.adbModel || snapshot.adbProduct || "pipa"}`
          : snapshot.adbState === "unauthorized"
          ? `${snapshot.adbSerial} — Allow USB Debugging prompt`
          : "Not connected in Android",
    },
    {
      label: "Fastboot Bootloader",
      ok: Boolean(snapshot.fastbootSerial),
      warn: Boolean(snapshot.driverWarning),
      badge: snapshot.fastbootSerial ? "READY" : snapshot.driverWarning ? "NO DRIVER" : "OFFLINE",
      value: snapshot.fastbootSerial
        ? `${snapshot.fastbootSerial} · Slot ${(snapshot.fastbootSlot || "?").toUpperCase()}`
        : snapshot.driverWarning || "Hold Vol Down + Power for Fastboot",
    },
    {
      label: "Installer USB Serial",
      ok: Boolean(snapshot.serialPort),
      warn: false,
      badge: snapshot.serialPort ? "ACTIVE" : "STANDBY",
      value: snapshot.serialPort
        ? `${snapshot.serialPort} (USB Gadget VID_0525)`
        : "Auto-boots RAM kernel during Probe & Flash",
    },
    {
      label: "Platform Tools (ADB/FB)",
      ok: toolsOk,
      warn: !toolsOk,
      badge: toolsOk ? "INSTALLED" : "NEEDED",
      value: toolsOk ? snapshot.fastbootPath || "Detected" : "Click Install Tools to fetch Google zip",
    },
  ];

  const assetItems = [
    {
      name: "Fedora 45 GNOME",
      ready: hasFedora,
      optional: false,
      fileText: assets.fedoraArchive
        ? `${assets.fedoraArchive.name} (${formatBytes(assets.fedoraArchive.sizeBytes)})`
        : assets.bootImg && assets.rootImg
        ? `boot.img + root.img (${formatBytes(assets.rootImg.sizeBytes)})`
        : "Select local .zip/.folder or Download from GitHub",
    },
    {
      name: "Zero-TWRP Installer Boot",
      ready: Boolean(assets.installerBootImg),
      optional: false,
      fileText: assets.installerBootImg
        ? `${assets.installerBootImg.name} (${formatBytes(assets.installerBootImg.sizeBytes)})`
        : "Included in PipaDualBoot-Installer.zip or Auto-Download",
    },
    {
      name: "DualBoot Android APK",
      ready: Boolean(assets.dualbootApk),
      optional: true,
      fileText: assets.dualbootApk
        ? `${assets.dualbootApk.name} (${formatBytes(assets.dualbootApk.sizeBytes)})`
        : "Optional 1-tap switcher app for HyperOS",
    },
  ];

  return (
    <div className="space-y-4">
      <Pad6DeviceCard snapshot={snapshot} />

      {/* USB & Tools Matrix */}
      <section className="studio-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">USB Interfaces & Platform Tools</h3>
            <p className="text-xs text-slate-400">
              Hardware-verified transport detection (strictly excludes Bluetooth COM ports).
            </p>
          </div>
          <button
            onClick={onInstallTools}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer shrink-0"
          >
            <Wrench className="w-3.5 h-3.5 text-sky-400" />
            {toolsOk ? "Verify Tools" : "Install Tools"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {diagRows.map((d) => (
            <div key={d.label} className="studio-well rounded-xl px-3.5 py-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">
                  {d.label}
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                    d.ok
                      ? "bg-emerald-500/12 border-emerald-400/25 text-emerald-300"
                      : d.warn
                      ? "bg-amber-500/12 border-amber-400/25 text-amber-300"
                      : "bg-white/[0.04] border-white/[0.07] text-slate-400"
                  }`}
                >
                  {d.badge}
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate font-mono" title={d.value}>
                {d.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Release Source Card */}
      <section className="studio-card rounded-2xl p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Release Artifacts</h3>
            <p className="text-xs text-slate-400">
              Load an already-downloaded release archive or fetch the latest GitHub build.
            </p>
          </div>
          <button
            onClick={onAutoScan}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
            Auto-Scan PC
          </button>
        </div>

        {/* Segmented Mode Selector */}
        <div className="studio-well grid grid-cols-2 gap-1 p-1 rounded-xl">
          <button
            onClick={() => onSetReleaseMode("local")}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              releaseMode === "local"
                ? "bg-sky-500/15 text-sky-300 border border-sky-400/35 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Local Release (.zip / Folder)
          </button>
          <button
            onClick={() => onSetReleaseMode("github")}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              releaseMode === "github"
                ? "bg-sky-500/15 text-sky-300 border border-sky-400/35 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            Auto-Download from GitHub
          </button>
        </div>

        {releaseMode === "local" ? (
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              readOnly
              value={assets.selectedPath || ""}
              placeholder="Choose downloaded pipa-fedora-45-gnome-*.zip or extracted folder..."
              className="studio-well flex-1 min-w-0 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
            />
            <button
              onClick={onBrowseZip}
              disabled={busy}
              className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <FileArchive className="w-3.5 h-3.5 text-sky-400" />
              Browse Zip
            </button>
            <button
              onClick={onBrowseFolder}
              disabled={busy}
              className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
              Browse Folder
            </button>
          </div>
        ) : (
          <div className="studio-well flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5">
            <div className="text-xs text-slate-300">
              Source: <span className="font-mono text-sky-300">Imtiaz-Official/pipa-fedora-builder-45</span>
            </div>
            <button
              onClick={onDownloadRelease}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-sky-400 to-blue-500 hover:brightness-110 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-all disabled:opacity-45 cursor-pointer shrink-0 shadow-md shadow-sky-500/20"
            >
              <Download className="w-3.5 h-3.5" />
              Download Latest Release
            </button>
          </div>
        )}

        {/* Asset Readiness Matrix */}
        <div className="studio-well rounded-xl divide-y divide-white/[0.05]">
          {assetItems.map((it) => (
            <div key={it.name} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${
                    it.ready ? "text-emerald-400" : it.optional ? "text-slate-600" : "text-amber-400"
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-200">{it.name}</div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">{it.fileText}</div>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                  it.ready
                    ? "bg-emerald-500/12 border-emerald-400/25 text-emerald-300"
                    : it.optional
                    ? "bg-white/[0.04] border-white/[0.07] text-slate-400"
                    : "bg-amber-500/12 border-amber-400/25 text-amber-300"
                }`}
              >
                {it.ready ? "READY" : it.optional ? "OPTIONAL" : "NEEDED"}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
