import { useEffect, useMemo, useRef, useState } from "react";
import { useIndex } from "../lib/data";
import { matches } from "../lib/filters";
import { batchTitle, number } from "../lib/labels";
import { useFilters } from "../lib/nav";
import type { BatchCode } from "../lib/types";
import { PRESETS, inSpan, lastYears, pickSpan, sameSpan, spanLabel, thisYear, yearOf, yearsIn, type Span } from "../lib/years";
import { Menu } from "./Menu";

export function YearPresets({ ruler = false, ref }: { ruler?: boolean; ref?: React.Ref<HTMLDivElement> }) {
  const { dataset } = useIndex();
  const [filters, update] = useFilters();
  const latest = thisYear(dataset);
  const options: { label: string; title: string; span: Span | null }[] = [
    { label: "All years", title: `Every batch since ${yearsIn(dataset.batches)[0]}`, span: null },
    ...PRESETS.map((n) => ({ label: `${n} years`, title: `Last ${n} years: since ${lastYears(n, latest).from}`, span: lastYears(n, latest) })),
  ];
  return (
    <div className={`chips${ruler ? " chips-ruler" : ""}`} role={ruler ? undefined : "group"} aria-label={ruler ? undefined : "Years"} aria-hidden={ruler || undefined} inert={ruler} ref={ref}>
      {options.map((o) => (
        <button key={o.label} type="button" className="chip" aria-pressed={!filters.batches.length && sameSpan(filters.years, o.span)} title={o.title} onClick={() => update({ years: o.span, batches: [] })}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function YearMenu({ withPresets }: { withPresets: boolean }) {
  const { dataset } = useIndex();
  const [filters] = useFilters();
  const label = spanLabel(filters.years, thisYear(dataset));
  const custom = filters.batches.length > 0 || Boolean(filters.years);
  const isPreset = !filters.years || label.startsWith("Last");
  return (
    <Menu label={!withPresets && isPreset ? "Pick years" : label} count={filters.batches.length} on={custom && (withPresets || !isPreset || filters.batches.length > 0)} panelClassName="years-panel">
      {withPresets && <YearPresets />}
      <YearRange />
      <BatchPicks />
    </Menu>
  );
}

function YearRange() {
  const { dataset } = useIndex();
  const [filters, update] = useFilters();
  const years = useMemo(() => yearsIn(dataset.batches), [dataset]);
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of dataset.companies) if (matches(c, { ...filters, years: null, batches: [] })) m.set(yearOf(c.batch), (m.get(yearOf(c.batch)) ?? 0) + 1);
    return m;
  }, [dataset, filters]);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const span = drag ? pickSpan(drag.from, drag.to, years) : filters.years;
  const max = Math.max(1, ...counts.values());
  const total = years.reduce((sum, y) => sum + (inSpan(y, span) ? (counts.get(y) ?? 0) : 0), 0);
  const first = years[0]!;
  const last = years.at(-1)!;
  const set = (a: number, b: number) => update({ years: pickSpan(a, b, years), batches: [] });

  const yearAt = (x: number) => {
    const box = row.current!.getBoundingClientRect();
    const at = Math.floor(((x - box.left) / box.width) * years.length);
    return years[Math.min(years.length - 1, Math.max(0, at))]!;
  };

  useEffect(() => {
    if (!drag) return;
    const cancel = () => setDrag(null);
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, [drag]);

  return (
    <section className="year-range">
      <div className="year-range-head">
        <strong>{spanLabel(span, thisYear(dataset))}</strong>
        <span className="muted">
          {number.format(total)} {total === 1 ? "company" : "companies"}
        </span>
      </div>
      <div
        className="year-bars"
        ref={row}
        role="group"
        aria-label="Companies per year"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const year = yearAt(e.clientX);
          setDrag({ from: year, to: year });
        }}
        onPointerMove={(e) => drag && setDrag({ ...drag, to: yearAt(e.clientX) })}
        onPointerUp={() => {
          if (drag) set(drag.from, drag.to);
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        {years.map((y) => {
          const n = counts.get(y) ?? 0;
          return (
            <button
              key={y}
              type="button"
              className={`year-bar${inSpan(y, span) ? "" : " off"}`}
              aria-label={`${y}: ${number.format(n)} ${n === 1 ? "company" : "companies"}`}
              title={`${y}: ${number.format(n)} ${n === 1 ? "company" : "companies"}`}
              onClick={(e) => e.detail === 0 && set(y, y)}
            >
              <span className="year-bar-track">
                <span className="bar" style={{ height: `${(n / max) * 100}%` }} />
              </span>
              <span className="year-bar-label">{String(y).slice(2)}</span>
            </button>
          );
        })}
      </div>
      <div className="year-selects">
        <YearSelect label="From" value={filters.years?.from ?? first} years={years} onChange={(y) => set(y, Math.max(y, filters.years?.to ?? last))} />
        <YearSelect label="To" value={filters.years?.to ?? last} years={years} onChange={(y) => set(Math.min(y, filters.years?.from ?? first), y)} />
        <span className="muted small">Drag across the years, or click one</span>
      </div>
    </section>
  );
}

function YearSelect({ label, value, years, onChange }: { label: string; value: number; years: number[]; onChange: (year: number) => void }) {
  return (
    <label className="select">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {[...years].reverse().map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </label>
  );
}

function BatchPicks() {
  const { dataset } = useIndex();
  const [filters, update] = useFilters();
  const batches = dataset.batches.filter((b) => inSpan(yearOf(b), filters.years)).reverse();
  const toggle = (b: BatchCode) => update({ batches: filters.batches.includes(b) ? filters.batches.filter((x) => x !== b) : [...filters.batches, b] });
  return (
    <section className="batch-picks" role="group" aria-label="Batches">
      <div className="section-title">Single batches</div>
      <div className="batch-pick-list">
        {batches.map((b) => (
          <button key={b} type="button" className={`chip${b === dataset.upcoming ? " upcoming" : ""}`} aria-pressed={filters.batches.includes(b)} title={batchTitle(b, dataset.upcoming)} onClick={() => toggle(b)}>
            {b}
          </button>
        ))}
      </div>
    </section>
  );
}
