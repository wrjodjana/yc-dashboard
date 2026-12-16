import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { hasFilters, NO_FILTERS, STATUSES, TEAM_BUCKETS, type TeamBucket } from "../lib/filters";
import { FORM_HINT, FORM_LABEL, FORMS } from "../lib/labels";
import { useCompare, useFilters, useLinkTo } from "../lib/nav";
import type { Form } from "../lib/types";
import { MenuIcon, SearchIcon } from "./icons";
import { Menu } from "./Menu";
import { YearMenu, YearPresets } from "./YearFilter";

const UNFOLD_SLACK = 24;

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

export function TopBar({ onMenu }: { onMenu: () => void }) {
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
        Cohort
      </Link>
      <label className="search">
        <SearchIcon />
        <input
          ref={input}
          type="search"
          placeholder="Search companies"
          aria-label="Search companies by keyword"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && (setQ(""), e.currentTarget.blur())}
        />
        <kbd>/</kbd>
      </label>
      <YearPresets ruler ref={ruler} />
      <div className="batch-slot">{!folded && <YearPresets />}</div>
      <YearMenu withPresets={folded} />
      <Menu label="Form" count={filters.forms.length}>
        <div className="menu-heading section-title">Form</div>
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
      <Menu label="Status" count={filters.status.length + Number(filters.hiring)} panelClassName="narrow">
        <div className="menu-heading section-title">Status</div>
        {STATUSES.map((s) => (
          <label key={s} className="menu-option inline">
            <input type="checkbox" className="checkbox" checked={filters.status.includes(s)} onChange={() => update({ status: toggle(filters.status, s) })} />
            <span>{s}</span>
          </label>
        ))}
        <label className="menu-option inline apart">
          <input type="checkbox" className="checkbox" checked={filters.hiring} onChange={() => update({ hiring: !filters.hiring })} />
          <span>Hiring now</span>
        </label>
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
      <button type="button" className={`link-button${hasFilters(filters) ? "" : " idle"}`} onClick={() => update(NO_FILTERS)}>
        Clear
      </button>
      <span className="spacer" />
      <Link to={linkTo("/compare")} className={`compare-button${compare.length ? " has" : ""}`} aria-disabled={!compare.length}>
        Compare <span className="count">{compare.length}</span>
      </Link>
    </header>
  );
}
