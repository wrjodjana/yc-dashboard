import { useEffect, useRef, useState } from "react";

type Props = { label: string; count?: number; on?: boolean; panelClassName?: string; children: React.ReactNode };

export function Menu({ label, count = 0, on = count > 0, panelClassName = "", children }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="menu" ref={root}>
      <button type="button" className="chip" aria-expanded={open} aria-pressed={on} onClick={() => setOpen(!open)}>
        {label}
        {count > 0 && <span className="count">{count}</span>}
      </button>
      {open && <div className={`menu-panel${panelClassName ? ` ${panelClassName}` : ""}`}>{children}</div>}
    </div>
  );
}
