export function BrandLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      className={className}
      fill="none"
      aria-label="Pipa Dual-Boot Studio Logo"
    >
      <defs>
        <linearGradient id="pipaSquircle" x1="48" y1="24" x2="464" y2="488" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#161E31" />
          <stop offset="50%" stopColor="#0C111D" />
          <stop offset="100%" stopColor="#07090F" />
        </linearGradient>
        <linearGradient id="pipaRim" x1="36" y1="36" x2="476" y2="476" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.52" />
          <stop offset="45%" stopColor="#6366F1" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#1E293B" stopOpacity="0.8" />
        </linearGradient>
        <linearGradient id="pipaChassis" x1="72" y1="114" x2="440" y2="398" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="42%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="pipaSlotA" x1="88" y1="136" x2="280" y2="376" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="55%" stopColor="#059669" />
          <stop offset="100%" stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id="pipaSlotB" x1="230" y1="136" x2="424" y2="376" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
        <clipPath id="pipaScreenClip">
          <rect x="90" y="138" width="332" height="236" rx="26" />
        </clipPath>
      </defs>

      <rect x="20" y="20" width="472" height="472" rx="112" fill="url(#pipaSquircle)" />
      <rect x="20" y="20" width="472" height="472" rx="112" stroke="url(#pipaRim)" strokeWidth="10" />

      <rect x="72" y="120" width="368" height="272" rx="38" fill="url(#pipaChassis)" />
      <rect x="80" y="128" width="352" height="256" rx="32" fill="#060912" />

      <g clipPath="url(#pipaScreenClip)">
        <rect x="90" y="138" width="332" height="236" fill="url(#pipaSlotB)" />
        <path d="M90 138 H292 C264 218, 248 294, 218 374 H90 Z" fill="url(#pipaSlotA)" />
        <path d="M292 136 C264 218, 248 294, 218 376" stroke="#F8FAFC" strokeWidth="12" strokeLinecap="round" />

        {/* Android Dome (Left) */}
        <g transform="translate(135, 221)" fill="#ECFDF5" fillOpacity="0.97">
          <line x1="18" y1="3" x2="10" y2="-12" stroke="#ECFDF5" strokeWidth="10" strokeLinecap="round" />
          <line x1="48" y1="3" x2="56" y2="-12" stroke="#ECFDF5" strokeWidth="10" strokeLinecap="round" />
          <path d="M6 34 C6 15, 20 3, 33 3 C46 3, 60 15, 60 34 Z" />
          <circle cx="23" cy="21" r="5" fill="#047857" />
          <circle cx="43" cy="21" r="5" fill="#047857" />
          <rect x="6" y="40" width="54" height="22" rx="7" fillOpacity="0.92" />
        </g>

        {/* Linux Tux Penguin (Right) */}
        <g transform="translate(294, 201)">
          <path
            d="M44 6 C30 6 22 16 22 30 C22 40 16 54 11 66 C8 74 14 82 22 82 L66 82 C74 82 80 74 77 66 C72 54 66 40 66 30 C66 16 58 6 44 6 Z"
            fill="#0F172A"
            stroke="#E0F2FE"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <ellipse cx="44" cy="59" rx="17" ry="19" fill="#F8FAFC" />
          <circle cx="37" cy="24" r="5.5" fill="#F8FAFC" />
          <circle cx="51" cy="24" r="5.5" fill="#F8FAFC" />
          <circle cx="38" cy="24" r="2.6" fill="#0F172A" />
          <circle cx="50" cy="24" r="2.6" fill="#0F172A" />
          <path d="M35 32 Q44 43 53 32 Q44 28 35 32 Z" fill="#FBBF24" />
          <ellipse cx="30" cy="84" rx="11" ry="6" fill="#FBBF24" />
          <ellipse cx="58" cy="84" rx="11" ry="6" fill="#FBBF24" />
        </g>
      </g>
      <circle cx="256" cy="133" r="4.5" fill="#475569" />
    </svg>
  );
}
