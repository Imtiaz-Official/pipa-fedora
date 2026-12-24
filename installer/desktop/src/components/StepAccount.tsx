import { Eye, EyeOff, Globe, Wifi } from "lucide-react";
import { useState } from "react";
import { FirstBootConfig } from "../types";
import { StudioCheckbox, StudioSelect } from "./StudioControls";

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Dhaka",
  "Asia/Kolkata",
  "Asia/Karachi",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Singapore",
  "Asia/Bangkok",
  "Asia/Dubai",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Australia/Sydney",
];

interface Props {
  config: FirstBootConfig;
  detectedTimezone: string;
  onChange: (cfg: FirstBootConfig) => void;
}

export function StepAccount({ config, detectedTimezone, onChange }: Props) {
  const [showUserPass, setShowUserPass] = useState(true);
  const [showRootPass, setShowRootPass] = useState(false);
  const [showWifiPass, setShowWifiPass] = useState(false);

  const tzOptions = Array.from(new Set([detectedTimezone, ...COMMON_TIMEZONES].filter(Boolean)));
  const set = <K extends keyof FirstBootConfig>(k: K, v: FirstBootConfig[K]) =>
    onChange({ ...config, [k]: v });

  return (
    <div className="space-y-4">
      <section className="studio-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              First-Boot Provisioning (<code className="font-mono text-sky-300">/etc/pipa-firstboot.env</code>)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Applied automatically on Fedora&apos;s first boot (account, hostname, timezone, auto-login, Wi-Fi, <code className="font-mono">resize2fs</code>), then deleted.
            </p>
          </div>
          <div className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-400/25 text-sky-300 shrink-0">
            {config.username || "user"}@{config.hostname || "pipa-fedora"}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Linux Username</span>
            <input
              type="text"
              value={config.username}
              onChange={(e) => set("username", e.target.value)}
              className="studio-well w-full rounded-xl px-3.5 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400/60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Hostname</span>
            <input
              type="text"
              value={config.hostname}
              onChange={(e) => set("hostname", e.target.value)}
              className="studio-well w-full rounded-xl px-3.5 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400/60"
            />
          </label>

          <div className="space-y-1.5">
            <label htmlFor="pipa-user-pass" className="block text-xs font-medium text-slate-300">User Password</label>
            <div className="relative">
              <input
                id="pipa-user-pass"
                type={showUserPass ? "text" : "password"}
                value={config.password}
                onChange={(e) => set("password", e.target.value)}
                className="studio-well w-full rounded-xl pl-3.5 pr-9 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400/60"
              />
              <button
                type="button"
                onClick={() => setShowUserPass((v) => !v)}
                title={showUserPass ? "Hide user password" : "Show user password"}
                aria-label="Toggle user password visibility"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-sky-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                {showUserPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pipa-root-pass" className="block text-xs font-medium text-slate-300">Root Password</label>
            <div className="relative">
              <input
                id="pipa-root-pass"
                type={showRootPass ? "text" : "password"}
                value={config.rootPassword}
                onChange={(e) => set("rootPassword", e.target.value)}
                className="studio-well w-full rounded-xl pl-3.5 pr-9 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400/60"
              />
              <button
                type="button"
                onClick={() => setShowRootPass((v) => !v)}
                title={showRootPass ? "Hide root password" : "Show root password"}
                aria-label="Toggle root password visibility"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-sky-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                {showRootPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300 flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-sky-400" />
              Timezone
              {detectedTimezone && detectedTimezone !== "UTC" && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                  AUTO FROM PC
                </span>
              )}
            </span>
            <StudioSelect
              value={config.timezone}
              onChange={(tz) => set("timezone", tz)}
              options={tzOptions.map((tz) => ({
                value: tz,
                label: tz,
                badge: tz === detectedTimezone && tz !== "UTC" ? "PC" : undefined,
              }))}
            />
          </div>

          <div className="flex items-end pb-2">
            <StudioCheckbox
              checked={config.autologin}
              onChange={(v) => set("autologin", v)}
              label="Enable GNOME Automatic Login on Boot"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-sky-400" />
              Wi-Fi SSID (optional)
            </span>
            <input
              type="text"
              value={config.wifiSsid}
              placeholder="Leave blank to set up in GNOME"
              onChange={(e) => set("wifiSsid", e.target.value)}
              className="studio-well w-full rounded-xl px-3.5 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60"
            />
          </label>

          <div className="space-y-1.5">
            <label htmlFor="pipa-wifi-pass" className="block text-xs font-medium text-slate-300">Wi-Fi Password</label>
            <div className="relative">
              <input
                id="pipa-wifi-pass"
                type={showWifiPass ? "text" : "password"}
                value={config.wifiPass}
                onChange={(e) => set("wifiPass", e.target.value)}
                className="studio-well w-full rounded-xl pl-3.5 pr-9 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400/60"
              />
              <button
                type="button"
                onClick={() => setShowWifiPass((v) => !v)}
                title={showWifiPass ? "Hide Wi-Fi password" : "Show Wi-Fi password"}
                aria-label="Toggle Wi-Fi password visibility"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-sky-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                {showWifiPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
