import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface CheckboxProps {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  accent?: "sky" | "emerald";
}

export function StudioCheckbox({
  checked,
  disabled = false,
  onChange,
  label,
  accent = "sky",
}: CheckboxProps) {
  const checkedCls =
    accent === "emerald"
      ? "bg-gradient-to-br from-emerald-400 to-teal-500 border-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.35)] text-slate-950"
      : "bg-gradient-to-br from-sky-400 to-blue-500 border-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.35)] text-slate-950";

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`group inline-flex items-center gap-2.5 text-left text-xs transition-colors ${
        disabled ? "opacity-45 cursor-not-allowed text-slate-500" : "cursor-pointer text-slate-200 hover:text-white"
      }`}
    >
      <span
        className={`w-[17px] h-[17px] rounded-[5px] border flex items-center justify-center shrink-0 transition-all duration-150 ${
          checked
            ? checkedCls
            : "bg-[#070A12] border-white/[0.16] group-hover:border-sky-400/50 shadow-inner"
        }`}
      >
        <Check
          className={`w-3 h-3 transition-transform duration-150 ${checked ? "scale-100" : "scale-0"}`}
          strokeWidth={3.2}
        />
      </span>
      <span className="leading-snug">{label}</span>
    </button>
  );
}

interface SelectOption {
  value: string;
  label: string;
  badge?: string;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (val: string) => void;
  placeholder?: string;
}

export function StudioSelect({ value, options, onChange, placeholder = "Select..." }: SelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; openUp: boolean }>({
    top: 0,
    left: 0,
    width: 240,
    openUp: false,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updateCoords = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 245 && rect.top > spaceBelow;
    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: rect.left,
      width: rect.width,
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updateCoords();
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onRelayout = () => updateCoords();
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onRelayout);
    window.addEventListener("scroll", onRelayout, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onRelayout);
      window.removeEventListener("scroll", onRelayout, true);
    };
  }, [open]);

  const selected = options.find((o) => o.value === value);
  const filtered = options.filter((o) =>
    `${o.label} ${o.value}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setQuery("");
          setOpen((v) => !v);
        }}
        className={`studio-well w-full rounded-xl px-3.5 py-2 text-xs font-mono flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          open ? "border-sky-400/60 text-white" : "text-slate-100 hover:border-white/[0.14]"
        }`}
      >
        <span className="truncate flex items-center gap-2">
          <span>{selected?.label || placeholder}</span>
          {selected?.badge && (
            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
              {selected.badge}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-sky-400" : ""
          }`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              left: coords.left,
              width: coords.width,
              ...(coords.openUp
                ? { bottom: window.innerHeight - coords.top }
                : { top: coords.top }),
            }}
            className="z-[9999] rounded-xl bg-[#0B101D]/98 backdrop-blur-xl border border-white/[0.12] shadow-[0_20px_48px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            <div className="p-2 border-b border-white/[0.06] flex items-center gap-2 bg-white/[0.02]">
              <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search timezone..."
                className="w-full bg-transparent text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
            </div>

            <div className="max-h-52 overflow-y-auto p-1 space-y-0.5">
              {filtered.length === 0 ? (
                <div className="px-3 py-2 text-xs text-slate-500 font-mono">No matches</div>
              ) : (
                filtered.map((opt) => {
                  const active = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full px-2.5 py-2 rounded-lg text-left text-xs font-mono flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? "bg-sky-500/15 text-sky-200 border border-sky-400/25"
                          : "text-slate-300 hover:bg-white/[0.05] hover:text-white border border-transparent"
                      }`}
                    >
                      <span className="truncate flex items-center gap-2">
                        <span>{opt.label}</span>
                        {opt.badge && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                            {opt.badge}
                          </span>
                        )}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" strokeWidth={2.5} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
