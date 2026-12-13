import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { hasFilters, TEAM_BUCKETS, type TeamBucket } from "../lib/filters";
import { FORM_HINT, FORM_LABEL, FORMS, batchName, batchTitle } from "../lib/labels";
import { useCompare, useFilters, useLinkTo } from "../lib/nav";
import { useIndex } from "../lib/data";
import type { BatchCode, Form } from "../lib/types";
import { GroupsIcon, MenuIcon, SearchIcon } from "./icons";

const UNFOLD_SLACK = 24;

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const { dataset } = useIndex();
  const [filters, update] = useFilters();
  const [compare] = useCompare();
  const linkTo = useLinkTo();
  const [q, setQ] = useState(filters.q);
  const [seenQ, setSeenQ] = useState(filters.q);
  const input = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState(false);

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

  useEffect(() => {
    const el = bar.current;
    const chipsWidth = ruler.current;
    if (!el || !chipsWidth) return;
    const check = () => {
      const slot = el.querySelector<HTMLElement>(".batch-slot");
      const spacer = el.querySelector<HTMLElement>(".spacer");
      const search = el.querySelector<HTMLElement>(".search");
      if (!slot || !spacer || !search) return;
      const searchSlack = Math.max(0, search.offsetWidth - parseFloat(getComputedStyle(search).minWidth || "0"));
      const room = slot.offsetWidth + spacer.offsetWidth + searchSlack - Math.max(0, el.scrollWidth - el.clientWidth);
      const need = chipsWidth.offsetWidth;
      setFolded((was) => (was ? room < need + UNFOLD_SLACK : room < need));
    };
    const resize = new ResizeObserver(check);
    for (const node of [el, chipsWidth]) resize.observe(node);
    const mutate = new MutationObserver(check);
    mutate.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      resize.disconnect();
      mutate.disconnect();
    };
  }, []);

  return (
    <header className="topbar" ref={bar}>
      <button type="button" className="icon-button menu-button" aria-label="Show industries" onClick={onMenu}>
        <MenuIcon />
      </button>
      <Link to={linkTo("/")} className="brand">
        <span className="brand-mark" aria-hidden>
          <GroupsIcon />
        </span>
        <span className="brand-name">YC Groups</span>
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
      <BatchChips ruler ref={ruler} />
      <div className="batch-slot">
        {folded ? (
          <Menu label="Batch" count={filters.batches.length} panelClassName="narrow">
            {[...dataset.batches].reverse().map((b: BatchCode) => (
              <label key={b} className="menu-option inline">
                <input type="checkbox" className="checkbox" checked={filters.batches.includes(b)} onChange={() => update({ batches: toggle(filters.batches, b) })} />
                <span>
                  <strong>{b}</strong>
                  <small>{b === dataset.upcoming ? `${batchName(b)}, starts soon` : batchName(b)}</small>
                </span>
              </label>
            ))}
          </Menu>
        ) : (
          <BatchChips />
        )}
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
      <button type="button" className={`link-button${hasFilters(filters) ? "" : " idle"}`} onClick={() => update({ q: "", batches: [], forms: [], hiring: false, team: null })}>
        Clear
      </button>
      <span className="spacer" />
      <Link to={linkTo("/compare")} className={`compare-button${compare.length ? " has" : ""}`} aria-disabled={!compare.length}>
        Compare <span className="count">{compare.length}</span>
      </Link>
    </header>
  );
}

function BatchChips({ ruler = false, ref }: { ruler?: boolean; ref?: React.Ref<HTMLDivElement> }) {
  const { dataset } = useIndex();
  const [filters, update] = useFilters();
  return (
    <div className={`chips${ruler ? " chips-ruler" : ""}`} role={ruler ? undefined : "group"} aria-label={ruler ? undefined : "Batch"} aria-hidden={ruler || undefined} inert={ruler} ref={ref}>
      {dataset.batches.map((b: BatchCode) => (
        <button key={b} type="button" className={`chip${b === dataset.upcoming ? " upcoming" : ""}`} aria-pressed={filters.batches.includes(b)} title={batchTitle(b, dataset.upcoming)} onClick={() => update({ batches: toggle(filters.batches, b) })}>
          {b}
        </button>
      ))}
    </div>
  );
}

function Menu({ label, count, panelClassName = "", children }: { label: string; count: number; panelClassName?: string; children: React.ReactNode }) {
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
        <div className={`menu-panel${panelClassName ? ` ${panelClassName}` : ""}`}>
          <div className="menu-heading section-title">{label}</div>
          {children}
        </div>
      )}
    </div>
  );
}
