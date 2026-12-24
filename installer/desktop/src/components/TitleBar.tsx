import { DeviceSnapshot } from "../types";
import { BrandLogo } from "./BrandLogo";

interface Props {
  snapshot: DeviceSnapshot;
}

export function TitleBar({ snapshot }: Props) {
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
    <header className="h-9 shrink-0 bg-[#0E1014] border-b border-[#1F232C] flex items-center justify-between px-4 select-none">
      {/* Compact Brand & Product Identity */}
      <div className="flex items-center gap-2">
        <BrandLogo className="w-4 h-4 shrink-0" />
        <span className="text-[12px] font-semibold tracking-tight text-[#E5E7EB]">
          Xiaomi Pad 6
        </span>
        <span className="text-[11px] font-mono text-[#6B7280]">
          pipa · v2.0
        </span>
      </div>

      {/* Inline USB Transport Status */}
      <div className="flex items-center gap-4">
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
    </header>
  );
}
