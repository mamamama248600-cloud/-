export function TitleLogo({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="flex items-center gap-2.5 select-none">
        <svg viewBox="0 0 36 28" className="w-7 h-5.5 shrink-0" aria-hidden="true">
          <path d="M2 24 L11 4 H18 L9 24 Z" fill="#f59e0b" />
          <path d="M14 24 L23 4 H30 L21 24 Z" fill="#f8fafc" />
          <path d="M26 24 L31 12 H35 L30 24 Z" fill="#ef4444" />
        </svg>
        <span className="font-display font-bold tracking-[0.14em] text-base text-slate-50 uppercase whitespace-nowrap">
          Project Velocity
        </span>
      </div>
    );
  }

  return (
    <div className="select-none">
      <svg
        viewBox="0 0 540 124"
        className="w-[clamp(260px,42vw,500px)] h-auto drop-shadow-[0_6px_24px_rgba(0,0,0,0.65)]"
        role="img"
        aria-label="PROJECT VELOCITY"
      >
        <defs>
          <linearGradient id="pv-accent" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#ef4444" />
          </linearGradient>
        </defs>
        {/* Speed chevron emblem */}
        <path d="M2 16 L18 16 L10 38 L2 38 Z" fill="#f59e0b" />
        <path d="M22 16 L34 16 L26 38 L14 38 Z" fill="#f8fafc" opacity="0.92" />
        <text
          x="44"
          y="34"
          fill="#e2e8f0"
          fontFamily="Chakra Petch, sans-serif"
          fontSize="19"
          fontWeight="600"
          letterSpacing="8"
        >
          PROJECT
        </text>
        <text
          x="0"
          y="102"
          fill="#f8fafc"
          fontFamily="Chakra Petch, sans-serif"
          fontSize="78"
          fontWeight="700"
          fontStyle="italic"
          letterSpacing="3"
        >
          VELOCITY
        </text>
        <path d="M4 114 L388 114 L382 120 L4 120 Z" fill="url(#pv-accent)" />
        <path d="M398 114 L430 114 L424 120 L392 120 Z" fill="#f8fafc" opacity="0.7" />
      </svg>
    </div>
  );
}
