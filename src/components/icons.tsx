const base = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const GlobeIcon = () => (
  <svg {...base} aria-hidden>
    <circle cx="8" cy="8" r="6.2" />
    <path d="M1.8 8h12.4M8 1.8c1.8 1.9 2.6 4 2.6 6.2S9.8 12.3 8 14.2C6.2 12.3 5.4 10.2 5.4 8S6.2 3.7 8 1.8Z" />
  </svg>
);

export const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg {...base} aria-hidden style={{ transform: open ? "rotate(90deg)" : undefined, transition: "transform 120ms" }}>
    <path d="m6 3.5 4.5 4.5L6 12.5" />
  </svg>
);

export const CloseIcon = () => (
  <svg {...base} aria-hidden>
    <path d="m3.5 3.5 9 9m0-9-9 9" />
  </svg>
);

export const SearchIcon = () => (
  <svg {...base} aria-hidden>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3.5 3.5" />
  </svg>
);

export const MenuIcon = () => (
  <svg {...base} aria-hidden>
    <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
  </svg>
);

export const GroupsIcon = () => (
  <svg width={14} height={14} viewBox="0 0 16 16" fill="currentColor" aria-hidden>
    <rect x="2" y="2" width="5" height="5" rx="1.5" />
    <rect x="9" y="2" width="5" height="5" rx="1.5" opacity="0.55" />
    <rect x="2" y="9" width="5" height="5" rx="1.5" opacity="0.55" />
    <rect x="9" y="9" width="5" height="5" rx="1.5" />
  </svg>
);

export const HomeIcon = () => (
  <svg width={18} height={18} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
    <path d="M4 16.5V11m5 5.5V6.5m5 10v-4m5 4V4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const StarIcon = ({ filled = false, size = 16 }: { filled?: boolean; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" aria-hidden>
    <path d="M8 1.9l1.83 3.8 4.17.56-3.04 2.9.75 4.14L8 11.3l-3.71 2 .75-4.14L2 6.26l4.17-.56L8 1.9Z" />
  </svg>
);

export const LinkIcon = () => (
  <svg {...base} aria-hidden>
    <path d="M6.6 9.4a2.8 2.8 0 0 0 4 0l2.3-2.3a2.8 2.8 0 0 0-4-4l-.8.8M9.4 6.6a2.8 2.8 0 0 0-4 0L3.1 8.9a2.8 2.8 0 0 0 4 4l.8-.8" />
  </svg>
);

export const ChatIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" aria-hidden>
    <path d="M2.5 4.2c0-1 .8-1.7 1.7-1.7h7.6c1 0 1.7.8 1.7 1.7v5.1c0 1-.8 1.7-1.7 1.7H7.2L4.4 13.3V11h-.2c-1 0-1.7-.8-1.7-1.7V4.2Z" />
  </svg>
);

export const SendIcon = () => (
  <svg {...base} aria-hidden>
    <path d="M8 13V3m0 0L3.8 7.2M8 3l4.2 4.2" />
  </svg>
);

export const StopIcon = () => (
  <svg width={14} height={14} viewBox="0 0 16 16" fill="currentColor" aria-hidden>
    <rect x="4" y="4" width="8" height="8" rx="1.5" />
  </svg>
);

export const PlusIcon = () => (
  <svg {...base} aria-hidden>
    <path d="M8 3v10M3 8h10" />
  </svg>
);
