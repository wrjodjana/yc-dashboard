import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { CompanyTable } from "../components/CompanyTable";
import { Logo } from "../components/Logo";
import { REVIEW_GROUP, useIndex } from "../lib/data";
import { hasFilters, matches } from "../lib/filters";
import { FORM_HINT, FORM_LABEL, FORMS, batchName, batchTitle, number } from "../lib/labels";
import { useFilters, useLinkTo } from "../lib/nav";
import type { BatchCode, Company, Group } from "../lib/types";

type Order = "taxonomy" | "size" | "growth";

const sum = (row: number[]) => row.reduce((a, b) => a + b, 0);

function growth(row: number[], started: number): number {
  const half = Math.floor(started / 2);
  return sum(row.slice(half, started)) - sum(row.slice(0, half));
}

export function Overview() {
  const index = useIndex();
  const [filters, update] = useFilters();
  const linkTo = useLinkTo();
  const [order, setOrder] = useState<Order>("taxonomy");
  const peek = usePeek();
  const { batches, upcoming } = index.dataset;
  const started = upcoming ? batches.length - 1 : batches.length;

  const shown = useMemo(() => index.dataset.companies.filter((c) => matches(c, filters)), [index, filters]);
  const cells = useMemo(() => {
    const m = new Map<string, number[]>();
    const col = new Map(batches.map((b, i) => [b, i]));
    for (const c of shown) {
      const row = m.get(c.group) ?? batches.map(() => 0);
      row[col.get(c.batch)!]! += 1;
      m.set(c.group, row);
    }
    return m;
  }, [shown, batches]);

  const max = Math.max(1, ...[...cells.values()].flat());
  const rowOf = (g: Group) => cells.get(g.id) ?? batches.map(() => 0);

  const sections = useMemo(() => {
    const industries = index.dataset.industries.filter((i) => i.id !== REVIEW_GROUP || cells.has(REVIEW_GROUP));
    if (order === "taxonomy") return industries.map((i) => ({ title: i.name, href: `/${i.id}`, groups: index.groupsOf.get(i.id) ?? [] }));
    const all = index.dataset.groups.filter((g) => g.id !== REVIEW_GROUP || cells.has(REVIEW_GROUP));
    const row = (g: Group) => cells.get(g.id) ?? [];
    const key = order === "size" ? (g: Group) => sum(row(g)) : (g: Group) => growth(row(g), started);
    return [{ title: order === "size" ? "All groups, largest first" : "All groups, fastest growing first", href: null, groups: [...all].sort((a, b) => key(b) - key(a) || a.name.localeCompare(b.name)) }];
  }, [index, order, cells, started]);

  const busiest = [...cells].filter(([g]) => g !== REVIEW_GROUP).sort((a, b) => sum(b[1]) - sum(a[1]))[0];
  const rising = [...cells].filter(([g]) => g !== REVIEW_GROUP).sort((a, b) => growth(b[1], started) - growth(a[1], started))[0];

  return (
    <div className="view">
      <header className="view-header">
        <div className="view-heading">
          <h1>What YC companies are building</h1>
          <p className="muted">
            {batchName(batches[0]!)} to {batchName(batches[started - 1]!)}
            {upcoming && `, and the first ${batchName(upcoming)} companies`}. Companies sit in stable groups of the same buyer and product. Point at a number to see its companies, and click it to open them.
          </p>
        </div>
      </header>

      <div className="kpis">
        <Kpi label="Companies" value={number.format(shown.length)} note={hasFilters(filters) ? `of ${number.format(index.dataset.companies.length)}` : `${batches.length} batches`} />
        {busiest && <Kpi label="Largest group" value={index.group.get(busiest[0])!.name} note={`${sum(busiest[1])} companies`} href={linkTo(`/${index.group.get(busiest[0])!.industry}/${busiest[0]}`)} />}
        {rising && growth(rising[1], started) > 0 && <Kpi label="Fastest growing" value={index.group.get(rising[0])!.name} note={`+${growth(rising[1], started)} in the last ${Math.ceil(started / 2)} batches`} href={linkTo(`/${index.group.get(rising[0])!.industry}/${rising[0]}`)} />}
      </div>

      <FormMix companies={shown} batches={batches} active={filters.forms} onToggle={(f) => update({ forms: filters.forms.includes(f) ? filters.forms.filter((x) => x !== f) : [...filters.forms, f] })} />

      {filters.q && (
        <>
          <h2 className="section-title">Companies matching “{filters.q}”</h2>
          <CompanyTable companies={shown} showGroup />
        </>
      )}

      <div className="section-bar">
        <h2 className="section-title">Groups by batch</h2>
        <div className="segmented" role="group" aria-label="Order groups">
          {(["taxonomy", "size", "growth"] as Order[]).map((o) => (
            <button key={o} type="button" aria-pressed={order === o} onClick={() => setOrder(o)}>
              {o === "taxonomy" ? "By industry" : o === "size" ? "Largest" : "Fastest growing"}
            </button>
          ))}
        </div>
      </div>
      <div className="table-wrap">
        <table className="heatmap">
          <thead>
            <tr>
              <th className="hm-name">Group</th>
              {batches.map((b) => (
                <th key={b} className="hm-cell" title={batchTitle(b, upcoming)}>
                  {b}
                </th>
              ))}
              <th className="hm-total">Total</th>
            </tr>
          </thead>
          {sections.map((s) => (
            <tbody key={s.title}>
              <tr className="hm-section">
                <th colSpan={batches.length + 2}>{s.href ? <Link to={linkTo(s.href)}>{s.title}</Link> : s.title}</th>
              </tr>
              {s.groups.map((g) => {
                const row = rowOf(g);
                const total = sum(row);
                return (
                  <tr key={g.id} className={total ? "" : "hm-empty"}>
                    <td className="hm-name">
                      <Link to={linkTo(`/${g.industry}/${g.id}`)} title={g.why}>
                        {g.name}
                      </Link>
                    </td>
                    {row.map((n, i) => {
                      const b = batches[i]!;
                      return (
                        <td key={b} className={`hm-cell${n / max > 0.45 ? " hot" : ""}`} style={{ "--heat": n / max } as React.CSSProperties}>
                          {n > 0 && (
                            <Link
                              className="hm-chip"
                              to={linkTo(`/${g.industry}/${g.id}`, { batch: b })}
                              aria-label={`${g.name}, ${batchName(b)}: ${n} ${n === 1 ? "company" : "companies"}`}
                              onPointerEnter={(e) => e.pointerType === "mouse" && peek.show(g, b, e.currentTarget)}
                              onPointerLeave={peek.hide}
                              onFocus={(e) => peek.show(g, b, e.currentTarget, 0)}
                              onBlur={peek.hide}
                            >
                              {n}
                            </Link>
                          )}
                        </td>
                      );
                    })}
                    <td className="hm-total">{total}</td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      {peek.at && <CellCard at={peek.at} companies={shown} />}
    </div>
  );
}

type Peek = { group: Group; batch: BatchCode; rect: DOMRect };

const PEEK_DELAY = 150;

function usePeek() {
  const [at, setAt] = useState<Peek | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const open = useRef(false);

  const show = useCallback((group: Group, batch: BatchCode, el: HTMLElement, delay = PEEK_DELAY) => {
    clearTimeout(timer.current);
    const reveal = () => {
      open.current = true;
      setAt({ group, batch, rect: el.getBoundingClientRect() });
    };
    if (open.current || delay === 0) reveal();
    else timer.current = setTimeout(reveal, delay);
  }, []);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      open.current = false;
      setAt(null);
    }, 60);
  }, []);

  useEffect(() => {
    if (!at) return;
    const close = () => {
      clearTimeout(timer.current);
      open.current = false;
      setAt(null);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [at]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { at, show, hide };
}

const CARD_WIDTH = 340;
const CARD_ROOM = 300;
const CARD_LIMIT = 6;

function CellCard({ at, companies }: { at: Peek; companies: Company[] }) {
  const { group, batch, rect } = at;
  const inCell = companies.filter((c) => c.group === group.id && c.batch === batch).sort((a, b) => (b.teamSize ?? 0) - (a.teamSize ?? 0) || a.name.localeCompare(b.name));
  const below = window.innerHeight - rect.bottom > CARD_ROOM || rect.top < CARD_ROOM;
  const left = Math.min(Math.max(12, rect.left + rect.width / 2 - CARD_WIDTH / 2), window.innerWidth - CARD_WIDTH - 12);
  const style = below ? { left, top: rect.bottom + 8 } : { left, bottom: window.innerHeight - rect.top + 8 };
  const more = inCell.length - CARD_LIMIT;
  return createPortal(
    <div className={`cell-card${below ? "" : " above"}`} style={style} role="tooltip">
      <div className="cell-card-head">
        <strong>{group.name}</strong>
        <span>
          {batchName(batch)} · {inCell.length} {inCell.length === 1 ? "company" : "companies"}
        </span>
      </div>
      <ul>
        {inCell.slice(0, CARD_LIMIT).map((c) => (
          <li key={c.id}>
            <Logo src={c.logo} name={c.name} size={20} />
            <span>
              <strong>{c.name}</strong>
              <span>{c.oneLiner}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="cell-card-foot">{more > 0 ? `${more} more. Click to see them all` : "Click to open this list"}</div>
    </div>,
    document.body,
  );
}

function Kpi({ label, value, note, href }: { label: string; value: string; note: string; href?: string }) {
  const body = (
    <>
      <span className="kpi-label">{label}</span>
      <span className={`kpi-value${/^[\d.,%+]+$/.test(value) ? "" : " text"}`}>{value}</span>
      <span className="kpi-note">{note}</span>
    </>
  );
  return href ? (
    <Link className="kpi" to={href}>
      {body}
    </Link>
  ) : (
    <div className="kpi">{body}</div>
  );
}

function FormMix({ companies, batches, active, onToggle }: { companies: Company[]; batches: BatchCode[]; active: string[]; onToggle: (f: (typeof FORMS)[number]) => void }) {
  const { upcoming } = useIndex().dataset;
  return (
    <section className="form-mix" aria-label="What kind of product, by batch">
      <div className="section-bar">
        <h2 className="section-title">What kind of product, by batch</h2>
        <div className="legend">
          {FORMS.map((f) => (
            <button key={f} type="button" className="legend-item" aria-pressed={active.includes(f)} title={FORM_HINT[f]} onClick={() => onToggle(f)}>
              <span className={`swatch form-bg-${f}`} />
              {FORM_LABEL[f]}
            </button>
          ))}
        </div>
      </div>
      <div className="mix-rows">
        {batches.map((b) => {
          const inBatch = companies.filter((c) => c.batch === b);
          return (
            <div key={b} className="mix-row">
              <span className="mix-label" title={batchTitle(b, upcoming)}>
                {b}
              </span>
              <span className="mix-bar">
                {FORMS.map((f) => {
                  const n = inBatch.filter((c) => c.form === f).length;
                  if (!n) return null;
                  return <span key={f} className={`mix-seg form-bg-${f}`} style={{ flexGrow: n }} title={`${batchName(b)} · ${FORM_LABEL[f]}: ${n} (${Math.round((n / inBatch.length) * 100)}%)`} />;
                })}
              </span>
              <span className="mix-total">{inBatch.length}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
