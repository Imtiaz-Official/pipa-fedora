import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import { DeviceSnapshot } from "../types";
import { BrandLogo } from "./BrandLogo";

interface Props {
  snapshot: DeviceSnapshot;
}

export function TitleBar({ snapshot }: Props) {
  const win = getCurrentWindow();

  const transports = [
    {
      label: "ADB",
      active: snapshot.adbState === "device",
      warn: snapshot.adbState === "unauthorized" || snapshot.adbState === "offline",
      value:
        snapshot.adbState === "device"
          ? snapshot.adbSerial
          : snapshot.adbState === "unauthorized"
          ? "Unauth"
          : snapshot.adbState === "offline"
          ? "Offline"
          : "Idle",
      dotCls:
        snapshot.adbState === "device"
          ? "bg-[#2EA043]"
          : snapshot.adbState === "unauthorized" || snapshot.adbState === "offline"
          ? "bg-amber-400"
          : "bg-[#4B5563]",
    },
    {
      label: "Fastboot",
      active: Boolean(snapshot.fastbootSerial),
      warn: Boolean(snapshot.driverWarning),
      value: snapshot.fastbootSerial
        ? `Slot ${(snapshot.fastbootSlot || "?").toUpperCase()}`
        : snapshot.driverWarning
        ? "No driver"
        : "Idle",
      dotCls: snapshot.fastbootSerial
        ? "bg-[#2F81F7]"
        : snapshot.driverWarning
        ? "bg-amber-400"
        : "bg-[#4B5563]",
    },
    {
      label: "Serial",
      active: Boolean(snapshot.serialPort),
      warn: false,
      value: snapshot.serialPort || "Idle",
      dotCls: snapshot.serialPort ? "bg-[#2F81F7]" : "bg-[#4B5563]",
    },
  ];

  return (
    <header
      data-tauri-drag-region
      className="h-11 shrink-0 bg-[#0E1014] border-b border-[#1F232C] flex items-center justify-between px-3.5 select-none"
    >
      {/* Brand Lockup */}
      <div data-tauri-drag-region className="flex items-center gap-2.5">
        <BrandLogo className="w-5 h-5 shrink-0" />
        <div data-tauri-drag-region className="flex items-baseline gap-2">
          <span data-tauri-drag-region className="text-[13px] font-semibold tracking-tight text-[#F3F4F6]">
            Pipa Dual-Boot Studio
          </span>
          <span data-tauri-drag-region className="text-[11px] font-mono text-[#6B7280]">
            2.0
          </span>
        </div>
      </div>

      {/* Inline USB Transport Status */}
      <div data-tauri-drag-region className="hidden sm:flex items-center gap-4">
        {transports.map((t, idx) => (
          <div key={t.label} className="flex items-center">
            {idx > 0 && <span className="w-px h-3 bg-[#1F232C] mr-4" />}
            <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${t.dotCls}`} />
              <span className="text-[#6B7280] font-medium">{t.label}</span>
              <span
                className={
                  t.active
                    ? "text-[#F3F4F6] font-mono"
                    : t.warn
                    ? "text-amber-400 font-mono"
                    : "text-[#6B7280] font-mono"
                }
              >
                {t.value}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Native Window Controls */}
      <div className="flex items-center -mr-1">
        <button
          onClick={() => win.minimize()}
          title="Minimize"
          className="w-9 h-7 rounded flex items-center justify-center text-[#9CA3AF] hover:bg-[#1A1E26] hover:text-[#F3F4F6] transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => win.toggleMaximize()}
          title="Maximize"
          className="w-9 h-7 rounded flex items-center justify-center text-[#9CA3AF] hover:bg-[#1A1E26] hover:text-[#F3F4F6] transition-colors cursor-pointer"
        >
          <Square className="w-3 h-3" />
        </button>
        <button
          onClick={() => win.close()}
          title="Close"
          className="w-9 h-7 rounded flex items-center justify-center text-[#9CA3AF] hover:bg-[#E5484D] hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
