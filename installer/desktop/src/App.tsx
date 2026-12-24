import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, confirm, message } from "@tauri-apps/plugin-dialog";
import { ArrowLeft, ArrowRight, Gauge } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConsoleDrawer } from "./components/ConsoleDrawer";
import { Sidebar, STEPS } from "./components/Sidebar";
import { StepAccount } from "./components/StepAccount";
import { StepBackup } from "./components/StepBackup";
import { StepDeviceRelease } from "./components/StepDeviceRelease";
import { StepFlash } from "./components/StepFlash";
import { StepStorage } from "./components/StepStorage";
import { TitleBar } from "./components/TitleBar";
import {
  BackupSummary,
  DeviceSnapshot,
  FirstBootConfig,
  LocalReleaseAssets,
  LogEvent,
  ProbeInfo,
  ProgressEvent,
  RepartitionPlan,
} from "./types";

const INITIAL_SNAPSHOT: DeviceSnapshot = {
  mode: "none",
  adbSerial: "",
  adbState: "none",
  adbProduct: "",
  adbModel: "",
  batteryPct: null,
  fastbootSerial: "",
  fastbootProduct: "",
  fastbootSlot: "",
  serialPort: "",
  driverWarning: "",
  adbPath: null,
  fastbootPath: null,
  headline: "Scanning USB...",
  detail: "Checking ADB, Fastboot & USB Serial",
  hint: "Connect your Xiaomi Pad 6 via USB data cable.",
};

export function App() {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<DeviceSnapshot>(INITIAL_SNAPSHOT);
  const [releaseMode, setReleaseMode] = useState<"local" | "github">("local");
  const [assets, setAssets] = useState<LocalReleaseAssets>({
    selectedPath: null,
    fedoraArchive: null,
    bootImg: null,
    rootImg: null,
    installerBootImg: null,
    dualbootApk: null,
  });
  const [probe, setProbe] = useState<ProbeInfo | null>(null);
  const [probePort, setProbePort] = useState<string | null>(null);
  const [backup, setBackup] = useState<BackupSummary | null>(null);
  const [skipBackup, setSkipBackup] = useState(false);
  const [skipRepart, setSkipRepart] = useState(false);
  const [includeEsp, setIncludeEsp] = useState(true);
  const [fedoraGib, setFedoraGib] = useState(64);
  const [plan, setPlan] = useState<RepartitionPlan | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [detectedTz, setDetectedTz] = useState("UTC");
  const [accountReviewed, setAccountReviewed] = useState(false);
  const [config, setConfig] = useState<FirstBootConfig>({
    username: "user",
    password: "147147",
    rootPassword: "fedora",
    hostname: "pipa-fedora",
    timezone: "UTC",
    autologin: false,
    wifiSsid: "",
    wifiPass: "",
  });

  const [logs, setLogs] = useState<LogEvent[]>([]);
  const [consoleVisible, setConsoleVisible] = useState(true);
  const [progress, setProgress] = useState<ProgressEvent>({
    percent: 0,
    message: "Ready.",
    speedMbps: null,
    etaSecs: null,
  });

  const lastModeRef = useRef<string | null>(null);
  const noneStreakRef = useRef(0);
  const pollBusyRef = useRef(false);

  const pushLog = useCallback((level: string, msg: string) => {
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    setLogs((prev) => [...prev.slice(-299), { level, message: msg, timestamp: ts }]);
  }, []);

  // Listen to Rust live events + initialize timezone & local files
  useEffect(() => {
    const unlistenLog = listen<LogEvent>("pipa://log", (ev) => {
      setLogs((prev) => [...prev.slice(-299), ev.payload]);
    });
    const unlistenProg = listen<ProgressEvent>("pipa://progress", (ev) => {
      setProgress(ev.payload);
    });

    invoke<string>("get_pc_timezone").then((tz) => {
      setDetectedTz(tz);
      setConfig((c) => ({ ...c, timezone: tz }));
    });
    invoke<LocalReleaseAssets>("scan_local_assets", { selectedPath: null }).then(setAssets);

    return () => {
      unlistenLog.then((f) => f());
      unlistenProg.then((f) => f());
    };
  }, []);

  // Live USB device polling every 2.2s with debounce against transient reconnect glitches
  const pollDevice = useCallback(
    async (manual = false) => {
      if (pollBusyRef.current || busy) return;
      pollBusyRef.current = true;
      try {
        const snap = await invoke<DeviceSnapshot>("get_device_snapshot");
        if (snap.mode === "none" && !manual && lastModeRef.current && lastModeRef.current !== "none") {
          noneStreakRef.current += 1;
          if (noneStreakRef.current < 2) return;
        } else {
          noneStreakRef.current = 0;
        }
        if (manual || (lastModeRef.current !== null && lastModeRef.current !== snap.mode)) {
          const lvl =
            snap.mode === "adb" || snap.mode === "fastboot" || snap.mode === "installer"
              ? "OK"
              : snap.mode === "wrong_device"
              ? "ERR"
              : "INFO";
          pushLog(lvl, `USB Detection: ${snap.headline} (${snap.detail})`);
        }
        lastModeRef.current = snap.mode;
        setSnapshot(snap);
      } finally {
        pollBusyRef.current = false;
      }
    },
    [busy, pushLog]
  );

  useEffect(() => {
    pollDevice(false);
    const id = setInterval(() => pollDevice(false), 2200);
    return () => clearInterval(id);
  }, [pollDevice]);

  // Recompute LBA plan whenever probe/size/esp changes
  useEffect(() => {
    if (!probe || probe.hasLinux || skipRepart) {
      setPlan(null);
      setPlanError(null);
      return;
    }
    invoke<RepartitionPlan>("preview_repartition_plan", { fedoraGib, includeEsp })
      .then((p) => {
        setPlan(p);
        setPlanError(null);
      })
      .catch((err) => {
        setPlan(null);
        setPlanError(String(err));
      });
  }, [probe, fedoraGib, includeEsp, skipRepart]);

  const runAction = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      const msg = String(e);
      pushLog("ERR", msg);
      setProgress({ percent: 0, message: `Error: ${msg}`, speedMbps: null, etaSecs: null });
      await message(msg, { title: "Pipa Dual-Boot Studio", kind: "error" });
    } finally {
      setBusy(false);
      pollDevice(false);
    }
  };

  // --- Handlers ---
  const handleBrowseZip = async () => {
    const sel = await open({
      title: "Select Fedora 45 GNOME Release Archive",
      filters: [{ name: "Fedora Release Archive", extensions: ["zip", "zst"] }],
    });
    if (typeof sel === "string") {
      const found = await invoke<LocalReleaseAssets>("scan_local_assets", { selectedPath: sel });
      setAssets(found);
      setReleaseMode("local");
      pushLog("OK", `Selected local release file: ${sel}`);
    }
  };

  const handleBrowseFolder = async () => {
    const sel = await open({ title: "Select Folder Containing Release Files", directory: true });
    if (typeof sel === "string") {
      const found = await invoke<LocalReleaseAssets>("scan_local_assets", { selectedPath: sel });
      setAssets(found);
      setReleaseMode("local");
      pushLog("OK", `Selected release folder: ${sel}`);
    }
  };

  const handleAutoScan = async () => {
    const found = await invoke<LocalReleaseAssets>("scan_local_assets", { selectedPath: null });
    setAssets(found);
    pushLog("INFO", "Scanned Downloads, Compressed, Desktop & workspace for release files.");
  };

  const handleDownloadRelease = () =>
    runAction(async () => {
      const res = await invoke<LocalReleaseAssets>("download_latest_release");
      setAssets(res);
      setReleaseMode("local");
    });

  const handleInstallTools = () =>
    runAction(async () => {
      await invoke("install_platform_tools");
      await pollDevice(true);
    });

  const handleProbe = () =>
    runAction(async () => {
      const [port, info] = await invoke<[string, ProbeInfo]>("probe_tablet", {
        installerBootPath: assets.installerBootImg?.path ?? null,
      });
      setProbePort(port);
      setProbe(info);
      if (info.hasLinux) setSkipRepart(true);
    });

  const handleBackup = () =>
    runAction(async () => {
      const summary = await invoke<BackupSummary>("run_backup", {
        installerBootPath: assets.installerBootImg?.path ?? null,
      });
      setBackup(summary);
    });

  const handleExecuteRepartition = (confirmToken: string) =>
    runAction(async () => {
      const newProbe = await invoke<ProbeInfo>("execute_repartition", {
        fedoraGib,
        includeEsp,
        confirmToken,
      });
      setProbe(newProbe);
      setSkipRepart(true);
      await message(
        "Repartition complete! Next, click 'Restore Android (Slot A)' once so Android formats the smaller userdata cleanly, then continue to Step 4 & 5.",
        { title: "Repartition Complete", kind: "info" }
      );
    });

  const handleFlash = async (dryRun: boolean) => {
    if (!dryRun) {
      const ok = await confirm(
        "Flash Fedora 45 GNOME to Slot B (boot_b + linux + erase dtbo_b) and reboot into Fedora?\n\nYour Android Slot A (boot_a + dtbo_a) will NOT be modified.",
        { title: "Confirm Slot B Flash", kind: "warning" }
      );
      if (!ok) return;
    }
    await runAction(async () => {
      await invoke("flash_and_provision", { assets, cfg: config, dryRun });
    });
  };

  const handleInstallApk = async () => {
    let apkPath = assets.dualbootApk?.path;
    if (!apkPath) {
      const sel = await open({
        title: "Select PipaDualBootSwitcher.apk",
        filters: [{ name: "Android APK", extensions: ["apk"] }],
      });
      if (typeof sel !== "string") return;
      apkPath = sel;
    }
    await runAction(async () => {
      await invoke("install_dualboot_apk", { apkPath });
    });
  };

  const handleRestoreAndroid = async () => {
    const ok = await confirm("Switch active slot back to Slot A (Android / HyperOS) and reboot?", {
      title: "Restore Android (Slot A)",
      kind: "info",
    });
    if (!ok) return;
    await runAction(async () => {
      const msgText = await invoke<string>("restore_android_slot_a");
      pushLog("OK", msgText);
    });
  };

  const handleFixBrightness = () =>
    runAction(async () => {
      await invoke("fix_brightness_adb");
    });

  const navigateStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, nextIdx));
    if (step === 3 && clamped !== 3 && config.username && config.password && config.hostname) {
      setAccountReviewed(true);
    }
    setStep(clamped);
  };

  const stepDone = [
    Boolean(assets.fedoraArchive || (assets.bootImg && assets.rootImg)),
    Boolean(backup || skipBackup),
    Boolean(skipRepart || probe?.hasLinux),
    Boolean(accountReviewed && config.username && config.password && config.hostname),
    false,
  ];

  const maxFedora = plan?.maxFedoraGib ?? 180;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#060911] text-slate-100 overflow-hidden">
      <TitleBar snapshot={snapshot} />

      <div className="flex-1 min-h-0 flex">
        <Sidebar
          currentStep={step}
          stepDone={stepDone}
          snapshot={snapshot}
          busy={busy}
          onSelectStep={navigateStep}
          onScan={() => pollDevice(true)}
          onRestoreAndroid={handleRestoreAndroid}
          onFixBrightness={handleFixBrightness}
        />

        <main className="flex-1 min-w-0 flex flex-col studio-grid-bg bg-radial-[at_85%_0%] from-sky-950/25 via-[#070910] to-[#06080E]">
          {/* Step Header */}
          <div className="px-6 py-4 border-b border-white/[0.06] bg-[#080B12]/90 backdrop-blur-sm flex items-center justify-between shrink-0">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/25 text-sky-300">
                  Step {step + 1} of {STEPS.length}
                </span>
                <h1 className="text-base font-bold tracking-tight text-slate-50">
                  {STEPS[step].title}
                </h1>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">{STEPS[step].sub}</p>
            </div>
            <div className="hidden sm:flex items-center gap-1.5">
              {STEPS.map((st, idx) => (
                <button
                  key={st.title}
                  onClick={() => navigateStep(idx)}
                  title={st.title}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === step
                      ? "w-7 bg-sky-400"
                      : stepDone[idx]
                      ? "w-3 bg-emerald-400/70"
                      : "w-3 bg-white/[0.12] hover:bg-white/[0.25]"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Scrollable Step Body */}
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
            {step === 0 && (
              <StepDeviceRelease
                snapshot={snapshot}
                assets={assets}
                releaseMode={releaseMode}
                busy={busy}
                onSetReleaseMode={setReleaseMode}
                onBrowseZip={handleBrowseZip}
                onBrowseFolder={handleBrowseFolder}
                onAutoScan={handleAutoScan}
                onDownloadRelease={handleDownloadRelease}
                onInstallTools={handleInstallTools}
              />
            )}
            {step === 1 && (
              <StepBackup
                probe={probe}
                probePort={probePort}
                backup={backup}
                skipBackup={skipBackup}
                busy={busy}
                hasInstallerBoot={Boolean(assets.installerBootImg)}
                onToggleSkipBackup={setSkipBackup}
                onProbe={handleProbe}
                onRunBackup={handleBackup}
              />
            )}
            {step === 2 && (
              <StepStorage
                probe={probe}
                plan={plan}
                planError={planError}
                fedoraGib={fedoraGib}
                maxFedoraGib={maxFedora}
                includeEsp={includeEsp}
                skipRepart={skipRepart}
                busy={busy}
                hasBackup={Boolean(backup || skipBackup)}
                onChangeFedoraGib={setFedoraGib}
                onToggleEsp={setIncludeEsp}
                onToggleSkipRepart={setSkipRepart}
                onExecuteRepartition={handleExecuteRepartition}
              />
            )}
            {step === 3 && (
              <StepAccount
                config={config}
                detectedTimezone={detectedTz}
                onChange={(c) => {
                  setConfig(c);
                  setAccountReviewed(true);
                }}
              />
            )}
            {step === 4 && (
              <StepFlash
                snapshot={snapshot}
                assets={assets}
                probe={probe}
                backup={backup}
                skipBackup={skipBackup}
                config={config}
                busy={busy}
                onFlash={handleFlash}
                onInstallApk={handleInstallApk}
              />
            )}
          </div>

          {/* Console Drawer + Pinned Footer */}
          <ConsoleDrawer
            logs={logs}
            visible={consoleVisible}
            onToggle={() => setConsoleVisible(!consoleVisible)}
            onClear={() => setLogs([])}
            onCopy={() => {
              navigator.clipboard.writeText(
                logs.map((l) => `[${l.timestamp}] [${l.level}] ${l.message}`).join("\n")
              );
              pushLog("INFO", "Copied log output to clipboard.");
            }}
          />

          <footer className="shrink-0 bg-[#080B12] border-t border-white/[0.06] px-6 py-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-slate-300 truncate pr-4">{progress.message}</span>
              <div className="flex items-center gap-3 font-mono shrink-0">
                {progress.speedMbps !== null && progress.speedMbps > 0 && (
                  <span className="text-[11px] text-emerald-400 inline-flex items-center gap-1">
                    <Gauge className="w-3 h-3" />
                    {progress.speedMbps.toFixed(1)} MB/s
                  </span>
                )}
                {progress.etaSecs !== null && progress.etaSecs > 0 && (
                  <span className="text-[11px] text-slate-400">ETA {progress.etaSecs}s</span>
                )}
                {progress.percent > 0 && (
                  <span className="text-sky-400 font-bold">{Math.round(progress.percent)}%</span>
                )}
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
              <div
                style={{ width: `${progress.percent}%` }}
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-blue-500 transition-all duration-150"
              />
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[11px] text-slate-500">
                Xiaomi Pad 6 (<code className="font-mono text-slate-400">pipa</code>) · Zero-TWRP Automation
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => navigateStep(step - 1)}
                  disabled={step === 0}
                  className="px-3.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-35 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <button
                  onClick={() => navigateStep(step + 1)}
                  disabled={step === STEPS.length - 1}
                  className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-blue-500 hover:brightness-110 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-all disabled:opacity-35 cursor-pointer shadow-md shadow-sky-500/20"
                >
                  Next
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}

export default App;
