import { AlertTriangle, CheckCircle2, Lock, TableProperties } from "lucide-react";
import { useState } from "react";
import { ProbeInfo, RepartitionPlan } from "../types";
import { StudioCheckbox } from "./StudioControls";

interface Props {
  probe: ProbeInfo | null;
  plan: RepartitionPlan | null;
  planError: string | null;
  fedoraGib: number;
  maxFedoraGib: number;
  includeEsp: boolean;
  skipRepart: boolean;
  busy: boolean;
  hasBackup: boolean;
  onChangeFedoraGib: (gib: number) => void;
  onToggleEsp: (val: boolean) => void;
  onToggleSkipRepart: (val: boolean) => void;
  onExecuteRepartition: (confirmToken: string) => void;
  onInspectGpt: () => void;
}

export function StepStorage({
  probe,
  plan,
  planError,
  fedoraGib,
  maxFedoraGib,
  includeEsp,
  skipRepart,
  busy,
  hasBackup,
  onChangeFedoraGib,
  onToggleEsp,
  onToggleSkipRepart,
  onExecuteRepartition,
  onInspectGpt,
}: Props) {
  const [confirmText, setConfirmText] = useState("");

  const previewTotal = 216.0;
  const espGib = includeEsp ? 0.125 : 0;
  const displayAndroid = skipRepart
    ? null
    : plan
    ? plan.androidGib
    : Math.max(24, previewTotal - fedoraGib - espGib);
  const displayFedora = skipRepart ? null : plan ? plan.fedoraGib : fedoraGib;
  const sumGib = (displayAndroid || 1) + espGib + (displayFedora || 0);
  const androidPct = displayAndroid ? (displayAndroid / sumGib) * 100 : 100;
  const espPct = !skipRepart && includeEsp ? Math.max(1.5, (espGib / sumGib) * 100) : 0;
  const fedoraPct = Math.max(0, 100 - androidPct - espPct);

  return (
    <div className="space-y-4">
      {probe?.hasLinux && (
        <div className="bg-[#13161C] border border-[#1E6F4E] rounded-xl px-4 py-3 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-[#1E6F4E] shrink-0" />
          <div className="text-xs text-[#F3F4F6]">
            <span className="font-semibold">Existing linux partition detected.</span>{" "}
            <span className="text-[#9CA3AF]">
              Safe Update Mode is enabled — repartitioning is skipped so Android data remains intact.
            </span>
          </div>
        </div>
      )}

      <section className="bg-[#13161C] border border-[#222630] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#F3F4F6]">UFS Partition Split</h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              4096-byte UFS LBA arithmetic · 1 MiB aligned · preserves rescue partition 33.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {probe && (
              <button
                type="button"
                onClick={onInspectGpt}
                className="px-2.5 py-1.5 rounded-lg bg-[#191D26] hover:bg-[#212632] border border-[#282E3B] text-xs font-medium text-[#E5E7EB] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <TableProperties className="w-3.5 h-3.5 text-[#9CA3AF]" />
                Inspect GPT ({probe.partitions.length})
              </button>
            )}
            <div className="bg-[#0D0F13] border border-[#1C2029] px-3 py-1.5 rounded-lg">
              <StudioCheckbox
                checked={skipRepart}
                onChange={onToggleSkipRepart}
                accent="emerald"
                label="Skip Repartitioning"
              />
            </div>
          </div>
        </div>

        {/* Unified Partition Allocation Header */}
        <div className="bg-[#0D0F13] border border-[#1C2029] rounded-lg grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#1F232C] tabular-nums">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs text-[#9CA3AF]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1E6F4E] shrink-0" />
              Android userdata
            </span>
            <span className="font-mono text-xs font-medium text-[#F3F4F6]">
              {skipRepart
                ? "Untouched"
                : displayAndroid !== null
                ? `${plan ? "" : "~"}${displayAndroid.toFixed(1)} GiB`
                : "--"}
            </span>
          </div>
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs text-[#9CA3AF]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#C27803] shrink-0" />
              EFI esp
            </span>
            <span className="font-mono text-xs font-medium text-[#F3F4F6]">
              {skipRepart ? "Untouched" : includeEsp ? "128 MiB" : "Disabled"}
            </span>
          </div>
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs text-[#9CA3AF]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB] shrink-0" />
              Fedora Linux
            </span>
            <span className="font-mono text-xs font-medium text-[#F3F4F6]">
              {skipRepart
                ? "Existing"
                : displayFedora !== null
                ? `${displayFedora.toFixed(1)} GiB`
                : "--"}
            </span>
          </div>
        </div>

        {/* Disk Utility-style Allocation Bar */}
        <div className="h-8 rounded-lg bg-[#0D0F13] border border-[#262B36] overflow-hidden flex text-xs font-medium tabular-nums">
          {skipRepart ? (
            <div className="w-full bg-[#13221C] text-[#D1FAE5] flex items-center justify-center px-3 truncate">
              Safe Mode — Existing Partitions Preserved
            </div>
          ) : (
            <>
              <div
                style={{ width: `${androidPct}%` }}
                title={`Android userdata · ${displayAndroid?.toFixed(1)} GiB`}
                className="bg-[#1E6F4E] text-white flex items-center justify-center transition-all duration-150 truncate px-2"
              >
                {androidPct > 14 ? `Android · ${displayAndroid?.toFixed(1)} GiB` : ""}
              </div>
              {espPct > 0 && (
                <div
                  style={{ width: `${espPct}%` }}
                  title="128 MiB FAT32 ESP"
                  className="bg-[#C27803] transition-all duration-150"
                />
              )}
              <div
                style={{ width: `${fedoraPct}%` }}
                title={`Fedora Linux · ${displayFedora?.toFixed(1)} GiB`}
                className="bg-[#2563EB] text-white flex items-center justify-center transition-all duration-150 truncate px-2"
              >
                {fedoraPct > 14 ? `Linux · ${displayFedora?.toFixed(1)} GiB` : ""}
              </div>
            </>
          )}
        </div>

        {/* Scrubber & Presets */}
        <div className="space-y-3">
          <div className="flex items-center gap-4">
            <span className="text-xs font-medium text-[#9CA3AF] shrink-0">Linux Partition Size:</span>
            <input
              type="range"
              min={24}
              max={Math.max(25, maxFedoraGib)}
              value={Math.min(fedoraGib, Math.max(25, maxFedoraGib))}
              disabled={skipRepart}
              onChange={(e) => onChangeFedoraGib(Number(e.target.value))}
              className="pipa-range flex-1 disabled:opacity-40"
            />
            <span className="px-2.5 py-1 rounded-lg bg-[#0D0F13] border border-[#262B36] text-[#F3F4F6] font-mono text-xs font-medium shrink-0 tabular-nums">
              {Math.min(fedoraGib, Math.max(25, maxFedoraGib))} GiB
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[48, 64, 96, 128].map((sz) => (
                <button
                  key={sz}
                  disabled={skipRepart || sz > maxFedoraGib}
                  onClick={() => onChangeFedoraGib(sz)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition-colors cursor-pointer disabled:opacity-40 ${
                    fedoraGib === sz && !skipRepart
                      ? "bg-[#2F81F7]/15 border-[#2F81F7]/60 text-[#F3F4F6] font-medium"
                      : "bg-[#191D26] hover:bg-[#212632] border-[#282E3B] text-[#E5E7EB]"
                  }`}
                >
                  {sz}G
                </button>
              ))}
            </div>
            <StudioCheckbox
              checked={includeEsp}
              disabled={skipRepart}
              onChange={onToggleEsp}
              label="Include 128 MiB FAT32 ESP (U-Boot)"
            />
          </div>
        </div>

        {/* 4-Column GPT Sector Map Table */}
        <div className="bg-[#0D0F13] border border-[#1C2029] rounded-lg overflow-hidden">
          {skipRepart ? (
            <div className="px-3.5 py-2.5 text-xs text-[#9CA3AF]">
              Repartition skipped: Android userdata and current partition layout will not be modified.
            </div>
          ) : planError ? (
            <div className="px-3.5 py-2.5 text-xs text-[#FCA5A5]">
              {planError}
            </div>
          ) : plan ? (
            <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[#1F232C] text-[#6B7280] font-sans font-medium">
                  <th className="py-2 px-3.5">Partition</th>
                  <th className="py-2 px-3.5">GPT #</th>
                  <th className="py-2 px-3.5">LBA Range</th>
                  <th className="py-2 px-3.5 text-right">Allocation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F232C]">
                <tr>
                  <td className="py-2 px-3.5 text-[#F3F4F6] font-medium">userdata</td>
                  <td className="py-2 px-3.5 text-[#9CA3AF]">#{plan.userdataNum}</td>
                  <td className="py-2 px-3.5 text-[#9CA3AF]">
                    {plan.userdataStartLba}..{plan.userdataEndLba}
                  </td>
                  <td className="py-2 px-3.5 text-right text-[#F3F4F6]">
                    {plan.androidGib.toFixed(2)} GiB
                  </td>
                </tr>
                {plan.includeEsp && (
                  <tr>
                    <td className="py-2 px-3.5 text-[#F3F4F6] font-medium">esp</td>
                    <td className="py-2 px-3.5 text-[#9CA3AF]">#{plan.espNum}</td>
                    <td className="py-2 px-3.5 text-[#9CA3AF]">
                      {plan.espStartLba}..{plan.espEndLba}
                    </td>
                    <td className="py-2 px-3.5 text-right text-[#F3F4F6]">
                      {plan.espMib} MiB
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="py-2 px-3.5 text-[#F3F4F6] font-medium">linux</td>
                  <td className="py-2 px-3.5 text-[#9CA3AF]">#{plan.linuxNum}</td>
                  <td className="py-2 px-3.5 text-[#9CA3AF]">
                    {plan.linuxStartLba}..{plan.linuxEndLba}
                  </td>
                  <td className="py-2 px-3.5 text-right text-[#F3F4F6]">
                    {plan.fedoraGib.toFixed(2)} GiB
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <div className="px-3.5 py-2.5 text-xs text-[#6B7280]">
              Preview mode — probe tablet in Step 2 for exact hardware UFS LBA sectors.
            </div>
          )}
        </div>
      </section>

      {/* Destructive Confirmation Strip */}
      {!skipRepart && (
        <section className="rounded-xl bg-[#1A1114] border border-[#4A1D24] p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
            <div className="text-xs text-[#FCA5A5] leading-relaxed">
              <span className="font-semibold text-[#FEE2E2]">
                First-time repartition wipes Android userdata once.
              </span>{" "}
              Back up personal data and complete the Step 2 PC backup before executing.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-[#9CA3AF] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#F87171]" />
              Type <span className="font-mono text-[#FCA5A5] font-semibold">REPARTITION</span>:
            </span>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="REPARTITION"
              className="w-40 rounded-lg px-3 py-1.5 text-xs font-mono bg-[#0D0F13] border border-[#4A1D24] text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#EF4444]"
            />
            <button
              disabled={busy || confirmText.trim() !== "REPARTITION" || !probe || !hasBackup}
              onClick={() => onExecuteRepartition(confirmText)}
              className="px-4 py-1.5 rounded-lg bg-[#B91C1C] hover:bg-[#DC2626] text-white text-xs font-medium transition-colors disabled:opacity-40 cursor-pointer"
            >
              Execute Repartition
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
