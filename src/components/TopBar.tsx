import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { hasFilters, TEAM_BUCKETS, type TeamBucket } from "../lib/filters";
import { FORM_HINT, FORM_LABEL, FORMS, batchName } from "../lib/labels";
import { useCompare, useFilters, useLinkTo } from "../lib/nav";
import { useIndex } from "../lib/data";
import type { BatchCode, Form } from "../lib/types";
import { GroupsIcon, MenuIcon, SearchIcon } from "./icons";

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const { dataset } = useIndex();
  const [filters, update] = useFilters();
  const [compare] = useCompare();
  const linkTo = useLinkTo();
  const [q, setQ] = useState(filters.q);
  const [seenQ, setSeenQ] = useState(filters.q);
  const input = useRef<HTMLInputElement>(null);

  if (seenQ !== filters.q) {
    setSeenQ(filters.q);
    setQ(filters.q);
  }
  useEffect(() => {
    const id = setTimeout(() => q !== filters.q && update({ q }), 150);
    return () => clearTimeout(id);
  }, [q, filters.q, update]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="topbar">
      <button type="button" className="icon-button menu-button" aria-label="Show industries" onClick={onMenu}>
        <MenuIcon />
      </button>
      <Link to={linkTo("/")} className="brand">
        <span className="brand-mark" aria-hidden>
          <GroupsIcon />
        </span>
        YC Groups
      </Link>
      <label className="search">
        <SearchIcon />
        <input
          ref={input}
          type="search"
          placeholder="Filter companies"
          aria-label="Filter companies by keyword"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && (setQ(""), e.currentTarget.blur())}
        />
        <kbd>/</kbd>
      </label>
      <div className="chips" role="group" aria-label="Batch">
        {dataset.batches.map((b: BatchCode) => (
          <button key={b} type="button" className="chip" aria-pressed={filters.batches.includes(b)} title={batchName(b)} onClick={() => update({ batches: toggle(filters.batches, b) })}>
            {b}
          </button>
        ))}
      </div>
      <Menu label="Form" count={filters.forms.length}>
        {FORMS.map((f: Form) => (
          <label key={f} className="menu-option">
            <input type="checkbox" className="checkbox" checked={filters.forms.includes(f)} onChange={() => update({ forms: toggle(filters.forms, f) })} />
            <span>
              <strong>{FORM_LABEL[f]}</strong>
              <small>{FORM_HINT[f]}</small>
            </span>
          </label>
        ))}
      </Menu>
      <label className="select">
        <span>Team</span>
        <select value={filters.team ?? ""} onChange={(e) => update({ team: (e.target.value || null) as TeamBucket | null })}>
          <option value="">Any</option>
          {TEAM_BUCKETS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="chip" aria-pressed={filters.hiring} onClick={() => update({ hiring: !filters.hiring })}>
        Hiring
      </button>
      {hasFilters(filters) && (
        <button type="button" className="link-button" onClick={() => update({ q: "", batches: [], forms: [], hiring: false, team: null })}>
          Clear
        </button>
      )}
      <span className="spacer" />
      <Link to={linkTo("/compare")} className={`compare-button${compare.length ? " has" : ""}`} aria-disabled={!compare.length}>
        Compare <span className="count">{compare.length}</span>
      </Link>
    </header>
  );
}

function Menu({ label, count, children }: { label: string; count: number; children: React.ReactNode }) {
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
      <button type="button" className="chip" aria-expanded={open} aria-pressed={count > 0} onClick={() => setOpen(!open)}>
        {label}
        {count > 0 && <span className="count">{count}</span>}
      </button>
      {open && (
        <div className="menu-panel">
          <div className="menu-heading section-title">{label}</div>
          {children}
        </div>
      )}
    </div>
  );
}
