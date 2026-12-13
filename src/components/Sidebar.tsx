import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { REVIEW_GROUP, useIndex } from "../lib/data";
import { matches } from "../lib/filters";
import { useFilters, useLinkTo } from "../lib/nav";
import { number } from "../lib/labels";
import { contextStore } from "../lib/ask";
import { useLocalStore } from "../lib/localStore";
import { count, useSaved } from "../lib/saved";
import { ChatIcon, ChevronIcon, HomeIcon, StarIcon } from "./icons";

const WIDTH_KEY = "yc-groups:rail";
const MIN = 220;
const MAX = 480;

function readWidth(): number {
  try {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    return saved >= MIN && saved <= MAX ? saved : 288;
  } catch {
    return 288;
  }
}

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const index = useIndex();
  const [filters] = useFilters();
  const linkTo = useLinkTo();
  const activeIndustry = decodeURIComponent(useLocation().pathname.split("/")[1] ?? "");
  const [toggled, setToggled] = useState<Map<string, boolean>>(() => new Map());
  const [width, setWidth] = useState(readWidth);
  const dragging = useRef(false);
  const { saved } = useSaved();
  const savedCount = count(saved);
  const askCount = useLocalStore(contextStore).length;

  useEffect(() => {
    document.documentElement.style.setProperty("--rail", `${width}px`);
  }, [width]);

  const counts = useMemo(() => {
    const byGroup = new Map<string, number>();
    for (const c of index.dataset.companies) if (matches(c, filters)) byGroup.set(c.group, (byGroup.get(c.group) ?? 0) + 1);
    return byGroup;
  }, [index, filters]);

  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const industries = index.dataset.industries.filter((i) => i.id !== REVIEW_GROUP || counts.get(REVIEW_GROUP));

  const startDrag = (e: ReactPointerEvent) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e: ReactPointerEvent) => {
    if (!dragging.current) return;
    setWidth(Math.min(MAX, Math.max(MIN, e.clientX)));
  };
  const endDrag = () => {
    dragging.current = false;
    try {
      localStorage.setItem(WIDTH_KEY, String(width));
    } catch {
      return;
    }
  };

  return (
    <nav className={`rail${open ? " open" : ""}`} aria-label="Industries and groups">
      <div className="rail-scroll">
        <NavLink to={linkTo("/")} end className="rail-link overview-link" onClick={onNavigate}>
          <HomeIcon />
          <span className="label">Overview</span>
          <span className="rail-count">{number.format(total)}</span>
        </NavLink>
        <NavLink to={linkTo("/saved")} className="rail-link overview-link" onClick={onNavigate}>
          <StarIcon size={18} />
          <span className="label">Saved</span>
          {savedCount > 0 && <span className="rail-count">{number.format(savedCount)}</span>}
        </NavLink>
        <NavLink to={linkTo("/ask")} className="rail-link overview-link" onClick={onNavigate}>
          <ChatIcon size={18} />
          <span className="label">Ask</span>
          {askCount > 0 && <span className="rail-count">{number.format(askCount)}</span>}
        </NavLink>
        <div className="rail-heading">Industries</div>
        <ul className="tree">
          {industries.map((industry) => {
            const groups = index.groupsOf.get(industry.id) ?? [];
            const n = groups.reduce((sum, g) => sum + (counts.get(g.id) ?? 0), 0);
            const isOpen = toggled.get(industry.id) ?? industry.id === activeIndustry;
            return (
              <li key={industry.id} className={n ? "" : "empty"}>
                <div className="tree-row">
                  <button
                    type="button"
                    className="twisty"
                    aria-label={`${isOpen ? "Collapse" : "Expand"} ${industry.name}`}
                    aria-expanded={isOpen}
                    onClick={() => setToggled((m) => new Map(m).set(industry.id, !isOpen))}
                  >
                    <ChevronIcon open={isOpen} />
                  </button>
                  <NavLink to={linkTo(`/${industry.id}`)} end className="rail-link industry-link" onClick={onNavigate}>
                    <span className="label">{industry.name}</span>
                    <span className="rail-count">{n}</span>
                  </NavLink>
                </div>
                {isOpen && (
                  <ul className="tree-groups">
                    {groups.map((g) => (
                      <li key={g.id} className={counts.get(g.id) ? "" : "empty"}>
                        <NavLink to={linkTo(`/${industry.id}/${g.id}`)} className="rail-link group-link" onClick={onNavigate} title={g.why}>
                          <span className="label">{g.name}</span>
                          <span className="rail-count">{counts.get(g.id) ?? 0}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="rail-handle" role="separator" aria-orientation="vertical" aria-label="Resize sidebar" onPointerDown={startDrag} onPointerMove={drag} onPointerUp={endDrag} />
    </nav>
  );
}
