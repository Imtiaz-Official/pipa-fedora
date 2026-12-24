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
      <section className="bg-[#13161C] border border-[#222630] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#1F232C]">
          <div>
            <h3 className="text-sm font-semibold text-[#F3F4F6]">First-Boot Account &amp; Network</h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Written to <code className="font-mono text-[#E5E7EB]">/etc/pipa-firstboot.env</code>, applied once on boot (account, hostname, timezone, auto-login, Wi-Fi, <code className="font-mono text-[#E5E7EB]">resize2fs</code>), then removed.
            </p>
          </div>
          <span className="text-xs font-mono text-[#6B7280] shrink-0">
            {config.username || "user"}@{config.hostname || "pipa-fedora"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label htmlFor="pipa-username" className="block text-xs font-medium text-[#9CA3AF]">
              Linux Username
            </label>
            <input
              id="pipa-username"
              type="text"
              value={config.username}
              onChange={(e) => set("username", e.target.value)}
              className="w-full rounded-lg bg-[#0D0F13] border border-[#222630] px-3 py-2 text-xs font-mono text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#2F81F7] transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pipa-hostname" className="block text-xs font-medium text-[#9CA3AF]">
              Hostname
            </label>
            <input
              id="pipa-hostname"
              type="text"
              value={config.hostname}
              onChange={(e) => set("hostname", e.target.value)}
              className="w-full rounded-lg bg-[#0D0F13] border border-[#222630] px-3 py-2 text-xs font-mono text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#2F81F7] transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pipa-user-pass" className="block text-xs font-medium text-[#9CA3AF]">
              User Password
            </label>
            <div className="relative">
              <input
                id="pipa-user-pass"
                type={showUserPass ? "text" : "password"}
                value={config.password}
                onChange={(e) => set("password", e.target.value)}
                className="w-full rounded-lg bg-[#0D0F13] border border-[#222630] pl-3 pr-9 py-2 text-xs font-mono text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#2F81F7] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowUserPass((v) => !v)}
                title={showUserPass ? "Hide user password" : "Show user password"}
                aria-label="Toggle user password visibility"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#6B7280] hover:text-[#F3F4F6] hover:bg-[#191D26] transition-colors cursor-pointer"
              >
                {showUserPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pipa-root-pass" className="block text-xs font-medium text-[#9CA3AF]">
              Root Password
            </label>
            <div className="relative">
              <input
                id="pipa-root-pass"
                type={showRootPass ? "text" : "password"}
                value={config.rootPassword}
                onChange={(e) => set("rootPassword", e.target.value)}
                className="w-full rounded-lg bg-[#0D0F13] border border-[#222630] pl-3 pr-9 py-2 text-xs font-mono text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#2F81F7] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowRootPass((v) => !v)}
                title={showRootPass ? "Hide root password" : "Show root password"}
                aria-label="Toggle root password visibility"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#6B7280] hover:text-[#F3F4F6] hover:bg-[#191D26] transition-colors cursor-pointer"
              >
                {showRootPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#9CA3AF] inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#6B7280]" />
                Timezone
              </span>
              {detectedTimezone && detectedTimezone !== "UTC" && (
                <span className="text-[11px] text-emerald-400">PC detected</span>
              )}
            </div>
            <StudioSelect
              value={config.timezone}
              onChange={(tz) => set("timezone", tz)}
              options={tzOptions.map((tz) => ({
                value: tz,
                label: tz,
                badge: tz === detectedTimezone && tz !== "UTC" ? "Auto" : undefined,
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

        <div className="pt-4 border-t border-[#1F232C] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label htmlFor="pipa-wifi-ssid" className="flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF]">
              <Wifi className="w-3.5 h-3.5 text-[#6B7280]" />
              Wi-Fi SSID (optional)
            </label>
            <input
              id="pipa-wifi-ssid"
              type="text"
              value={config.wifiSsid}
              placeholder="Leave blank to set up in GNOME"
              onChange={(e) => set("wifiSsid", e.target.value)}
              className="w-full rounded-lg bg-[#0D0F13] border border-[#222630] px-3 py-2 text-xs font-mono text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#2F81F7] transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pipa-wifi-pass" className="block text-xs font-medium text-[#9CA3AF]">
              Wi-Fi Password
            </label>
            <div className="relative">
              <input
                id="pipa-wifi-pass"
                type={showWifiPass ? "text" : "password"}
                value={config.wifiPass}
                onChange={(e) => set("wifiPass", e.target.value)}
                className="w-full rounded-lg bg-[#0D0F13] border border-[#222630] pl-3 pr-9 py-2 text-xs font-mono text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#2F81F7] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowWifiPass((v) => !v)}
                title={showWifiPass ? "Hide Wi-Fi password" : "Show Wi-Fi password"}
                aria-label="Toggle Wi-Fi password visibility"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#6B7280] hover:text-[#F3F4F6] hover:bg-[#191D26] transition-colors cursor-pointer"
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
