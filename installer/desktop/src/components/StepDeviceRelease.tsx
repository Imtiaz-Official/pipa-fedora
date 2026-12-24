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
          ? `${snapshot.adbSerial} — Allow USB Debugging on tablet`
          : "Not connected in Android",
    },
    {
      label: "Fastboot Bootloader",
      ok: Boolean(snapshot.fastbootSerial),
      warn: Boolean(snapshot.driverWarning),
      badge: snapshot.fastbootSerial ? "READY" : snapshot.driverWarning ? "NO DRIVER" : "OFFLINE",
      value: snapshot.fastbootSerial
        ? `${snapshot.fastbootSerial} · Slot ${(snapshot.fastbootSlot || "?").toUpperCase()}`
        : snapshot.driverWarning || "Hold Vol Down + Power to enter Fastboot",
    },
    {
      label: "Installer USB Serial",
      ok: Boolean(snapshot.serialPort),
      warn: false,
      badge: snapshot.serialPort ? "ACTIVE" : "STANDBY",
      value: snapshot.serialPort
        ? `${snapshot.serialPort} (USB Gadget VID_0525)`
        : "Boots in RAM automatically during Probe & Provision",
    },
    {
      label: "Platform Tools (ADB/FB)",
      ok: toolsOk,
      warn: !toolsOk,
      badge: toolsOk ? "INSTALLED" : "NEEDED",
      value: toolsOk ? snapshot.fastbootPath || "Detected" : "Click Install Tools to auto-fetch Google zip",
    },
  ];

  const assetItems = [
    {
      name: "Fedora 45 GNOME",
      desc: "Boot & ext4 rootfs image (.zip / .tar.zst)",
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
      desc: "RAM-only kernel & USB agent (pipa-installer-boot.img)",
      ready: Boolean(assets.installerBootImg),
      optional: false,
      fileText: assets.installerBootImg
        ? `${assets.installerBootImg.name} (${formatBytes(assets.installerBootImg.sizeBytes)})`
        : "Included in PipaDualBoot-Installer.zip or Auto-Download",
    },
    {
      name: "DualBoot Android APK",
      desc: "Optional 1-tap slot switcher app (PipaDualBootSwitcher.apk)",
      ready: Boolean(assets.dualbootApk),
      optional: true,
      fileText: assets.dualbootApk
        ? `${assets.dualbootApk.name} (${formatBytes(assets.dualbootApk.sizeBytes)})`
        : "Optional helper app for Android",
    },
  ];

  return (
    <div className="space-y-4">
      <Pad6DeviceCard snapshot={snapshot} />

      {/* USB & Tools Matrix */}
      <section className="rounded-2xl bg-[#0D1424]/90 border border-slate-800/90 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">USB Interfaces & Platform Tools</h3>
            <p className="text-xs text-slate-400">
              Hardware-verified detection (strictly ignores Bluetooth COM ports).
            </p>
          </div>
          <button
            onClick={onInstallTools}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Wrench className="w-3.5 h-3.5 text-sky-400" />
            {toolsOk ? "Re-check Tools" : "Install Tools"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {diagRows.map((d) => (
            <div
              key={d.label}
              className="rounded-xl bg-[#080D18] border border-slate-800/80 px-3 py-2.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {d.label}
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                    d.ok
                      ? "bg-emerald-500/15 text-emerald-300"
                      : d.warn
                      ? "bg-amber-500/15 text-amber-300"
                      : "bg-slate-800 text-slate-400"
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
      <section className="rounded-2xl bg-[#0D1424]/90 border border-slate-800/90 p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Fedora 45 GNOME Release Assets</h3>
            <p className="text-xs text-slate-400">
              Use an already-downloaded archive on this PC, or auto-download the latest build.
            </p>
          </div>
          <button
            onClick={onAutoScan}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
            Auto-Scan PC
          </button>
        </div>

        {/* Segmented Control */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#070B14] border border-slate-800">
          <button
            onClick={() => onSetReleaseMode("local")}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              releaseMode === "local"
                ? "bg-sky-500/15 text-sky-300 border border-sky-500/40 shadow-sm"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Already Downloaded (Local Zip / Folder)
          </button>
          <button
            onClick={() => onSetReleaseMode("github")}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              releaseMode === "github"
                ? "bg-sky-500/15 text-sky-300 border border-sky-500/40 shadow-sm"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            Auto-Download Latest Release
          </button>
        </div>

        {releaseMode === "local" ? (
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              readOnly
              value={assets.selectedPath || ""}
              placeholder="Choose downloaded pipa-fedora-45-gnome-*.zip or folder..."
              className="flex-1 min-w-0 bg-[#070B14] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-500/60"
            />
            <button
              onClick={onBrowseZip}
              disabled={busy}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <FileArchive className="w-3.5 h-3.5 text-sky-400" />
              Browse Zip
            </button>
            <button
              onClick={onBrowseFolder}
              disabled={busy}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
              Browse Folder
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#070B14] border border-slate-800 px-3.5 py-2.5">
            <div className="text-xs text-slate-300">
              Repository: <span className="font-mono text-sky-300">Imtiaz-Official/pipa-fedora-builder-45</span>
            </div>
            <button
              onClick={onDownloadRelease}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Latest Release
            </button>
          </div>
        )}

        {/* Asset Readiness Matrix */}
        <div className="rounded-xl bg-[#070B14] border border-slate-800/90 divide-y divide-slate-800/70">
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
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 ${
                  it.ready
                    ? "bg-emerald-500/15 text-emerald-300"
                    : it.optional
                    ? "bg-slate-800 text-slate-400"
                    : "bg-amber-500/15 text-amber-300"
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
