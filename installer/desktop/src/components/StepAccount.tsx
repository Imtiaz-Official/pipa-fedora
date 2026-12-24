import { Eye, EyeOff, Globe, Wifi } from "lucide-react";
import { useState } from "react";
import { FirstBootConfig } from "../types";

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
  const [showPass, setShowPass] = useState(false);

  const tzOptions = Array.from(new Set([detectedTimezone, ...COMMON_TIMEZONES].filter(Boolean)));
  const set = <K extends keyof FirstBootConfig>(k: K, v: FirstBootConfig[K]) =>
    onChange({ ...config, [k]: v });

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-[#0D1424]/90 border border-slate-800/90 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Fedora 45 First-Boot Provisioning (<code className="font-mono text-sky-300">/etc/pipa-firstboot.env</code>)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Applied once during Fedora's first boot (account, hostname, timezone, GNOME auto-login, Wi-Fi, <code className="font-mono">resize2fs</code>), then securely deleted.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPass(!showPass)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showPass ? "Hide" : "Show"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Linux Username</span>
            <input
              type="text"
              value={config.username}
              onChange={(e) => set("username", e.target.value)}
              className="w-full bg-[#070B14] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Hostname</span>
            <input
              type="text"
              value={config.hostname}
              onChange={(e) => set("hostname", e.target.value)}
              className="w-full bg-[#070B14] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">User Password</span>
            <input
              type={showPass ? "text" : "password"}
              value={config.password}
              onChange={(e) => set("password", e.target.value)}
              className="w-full bg-[#070B14] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Root Password</span>
            <input
              type={showPass ? "text" : "password"}
              value={config.rootPassword}
              onChange={(e) => set("rootPassword", e.target.value)}
              className="w-full bg-[#070B14] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300 flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-sky-400" />
              Timezone
              {detectedTimezone && detectedTimezone !== "UTC" && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                  AUTO FROM PC
                </span>
              )}
            </span>
            <select
              value={config.timezone}
              onChange={(e) => set("timezone", e.target.value)}
              className="w-full bg-[#070B14] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500/70"
            >
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autologin}
                onChange={(e) => set("autologin", e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-sky-400 focus:ring-0"
              />
              Enable GNOME Automatic Login on Boot
            </label>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
              className="w-full bg-[#070B14] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Wi-Fi Password</span>
            <input
              type={showPass ? "text" : "password"}
              value={config.wifiPass}
              onChange={(e) => set("wifiPass", e.target.value)}
              className="w-full bg-[#070B14] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500/70"
            />
          </label>
        </div>
      </section>
    </div>
  );
}
