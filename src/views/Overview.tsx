import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { CompanyTable } from "../components/CompanyTable";
import { Logo } from "../components/Logo";
import { REVIEW_GROUP, useIndex } from "../lib/data";
import { hasFilters, matches } from "../lib/filters";
import { FORM_HINT, FORM_LABEL, FORMS, batchName, number } from "../lib/labels";
import { periodQuery, useFilters, useLinkTo, usePickPeriod } from "../lib/nav";
import type { Company, Form, Group } from "../lib/types";
import { inSpan, periodsOf, started, trendOf, yearOf, type Period } from "../lib/years";

type Order = "taxonomy" | "size" | "growth";

const sum = (row: number[]) => row.reduce((a, b) => a + b, 0);

export function Overview() {
  const index = useIndex();
  const [filters, update] = useFilters();
  const linkTo = useLinkTo();
  const [order, setOrder] = useState<Order>("taxonomy");
  const peek = usePeek();
  const pick = usePickPeriod();
  const { batches: all, upcoming } = index.dataset;
  const batches = useMemo(() => all.filter((b) => inSpan(yearOf(b), filters.years) && (!filters.batches.length || filters.batches.includes(b))), [all, filters.years, filters.batches]);
  const periods = useMemo(() => periodsOf(batches, upcoming), [batches, upcoming]);
  const begun = useMemo(() => started({ batches, upcoming }), [batches, upcoming]);

  const shown = useMemo(() => index.dataset.companies.filter((c) => matches(c, filters)), [index, filters]);
  const cells = useMemo(() => {
    const m = new Map<string, number[]>();
    const col = new Map(periods.flatMap((p, i) => p.batches.map((b) => [b, i] as const)));
    for (const c of shown) {
      const row = m.get(c.group) ?? periods.map(() => 0);
      row[col.get(c.batch)!]! += 1;
      m.set(c.group, row);
    }
    return m;
  }, [shown, periods]);
  const trend = useMemo(() => trendOf(shown, begun), [shown, begun]);
  const growth = (g: string) => trend.change.get(g) ?? 0;

  const max = Math.max(1, ...[...cells.values()].flat());
  const rowOf = (g: Group) => cells.get(g.id) ?? periods.map(() => 0);

  const sections = useMemo(() => {
    const filled = (groups: Group[]) => groups.filter((g) => cells.has(g.id));
    if (order === "taxonomy") return index.dataset.industries.map((i) => ({ title: i.name, href: `/${i.id}`, groups: filled(index.groupsOf.get(i.id) ?? []) })).filter((s) => s.groups.length > 0);
    const all = filled(index.dataset.groups);
    const key = (g: Group) => (order === "size" ? sum(cells.get(g.id) ?? []) : (trend.change.get(g.id) ?? 0));
    return [{ title: order === "size" ? "All groups, largest first" : "All groups, fastest growing first", href: null, groups: [...all].sort((a, b) => key(b) - key(a) || a.name.localeCompare(b.name)) }];
  }, [index, order, cells, trend]);

  const busiest = [...cells].filter(([g]) => g !== REVIEW_GROUP).sort((a, b) => sum(b[1]) - sum(a[1]))[0];
  const rising = [...cells].filter(([g]) => g !== REVIEW_GROUP).sort((a, b) => growth(b[0]) - growth(a[0]))[0];

  return (
    <div className="view">
      <header className="view-header">
        <div className="view-heading">
          <h1>What YC companies are building</h1>
          <p className="muted">
            {rangeText(begun.map(batchName), upcoming && batches.includes(upcoming) ? batchName(upcoming) : null)} Companies sit in stable groups of the same buyer and product. {periods[0]?.isYear ? "Click a year to see its batches, or a number to open its companies." : "Point at a number to see its companies, and click it to open them."}
          </p>
        </div>
      </header>

      {shown.length === 0 ? (
        <p className="empty-state">No companies match these filters.</p>
      ) : (
        <>
          <div className="kpis">
            <Kpi label="Companies" value={number.format(shown.length)} note={hasFilters(filters) ? `of ${number.format(index.dataset.companies.length)}` : `in ${batches.length} batches`} />
            {busiest && <Kpi label="Largest group" value={index.group.get(busiest[0])!.name} note={`${sum(busiest[1])} companies`} href={linkTo(`/${index.group.get(busiest[0])!.industry}/${busiest[0]}`)} />}
            {rising && growth(rising[0]) > 0 && <Kpi label="Fastest growing" value={index.group.get(rising[0])!.name} note={`+${growth(rising[0])} in ${trend.size === 1 ? begun.at(-1) : `the last ${trend.size} batches`}, against the ${trend.size === 1 ? "batch" : trend.size} before`} href={linkTo(`/${index.group.get(rising[0])!.industry}/${rising[0]}`)} />}
          </div>

          {filters.q && (
            <>
              <h2 className="section-title">Companies matching “{filters.q}”</h2>
              <CompanyTable companies={shown} showGroup query={filters.q} preview />
            </>
          )}

          <FormMix companies={shown} periods={periods} onPick={pick} active={filters.forms} onToggle={(f) => update({ forms: filters.forms.includes(f) ? filters.forms.filter((x) => x !== f) : [...filters.forms, f] })} />

          <div className="section-bar">
            <h2 className="section-title">Groups by {periods[0]?.isYear ? "year" : "batch"}</h2>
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
                  {periods.map((p) => (
                    <th key={p.id} className="hm-cell" title={p.title}>
                      {p.isYear ? (
                        <button type="button" aria-label={`Show only ${p.id}`} onClick={() => pick(p)}>
                          <PeriodLabel period={p} />
                        </button>
                      ) : (
                        p.id
                      )}
                    </th>
                  ))}
                  <th className="hm-total">Total</th>
                </tr>
              </thead>
              {sections.map((s) => (
                <tbody key={s.title}>
                  <tr className="hm-section">
                    <th colSpan={periods.length + 2}>{s.href ? <Link to={linkTo(s.href)}>{s.title}</Link> : s.title}</th>
                  </tr>
                  {s.groups.map((g) => {
                    const row = rowOf(g);
                    const total = sum(row);
                    return (
                      <tr key={g.id}>
                        <td className="hm-name">
                          <Link to={linkTo(`/${g.industry}/${g.id}`)} title={g.why}>
                            {g.name}
                          </Link>
                        </td>
                        {row.map((n, i) => {
                          const p = periods[i]!;
                          return (
                            <td key={p.id} className={`hm-cell${n / max > 0.45 ? " hot" : ""}`} style={{ "--heat": n / max } as React.CSSProperties}>
                              {n > 0 && (
                                <Link
                                  className="hm-chip"
                                  to={linkTo(`/${g.industry}/${g.id}`, periodQuery(p))}
                                  aria-label={`${g.name}, ${periodName(p)}: ${n} ${n === 1 ? "company" : "companies"}`}
                                  onPointerEnter={(e) => e.pointerType === "mouse" && peek.show(g, p, e.currentTarget)}
                                  onPointerLeave={peek.hide}
                                  onFocus={(e) => peek.show(g, p, e.currentTarget, 0)}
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
        </>
      )}
      {peek.at && <CellCard at={peek.at} companies={shown} />}
    </div>
  );
}

const periodName = (p: Period) => (p.isYear ? p.id : batchName(p.batches[0]!));

function PeriodLabel({ period }: { period: Period }) {
  if (!period.isYear) return period.id;
  return (
    <>
      <span className="century">{period.id.slice(0, 2)}</span>
      {period.id.slice(2)}
    </>
  );
}

function rangeText(begun: string[], upcoming: string | null): string {
  const first = begun[0];
  if (!first) return upcoming ? `The first ${upcoming} companies.` : "";
  const range = begun.length > 1 ? `${first} to ${begun.at(-1)}` : first;
  return `${range}${upcoming ? `, and the first ${upcoming} companies` : ""}.`;
}

type Peek = { group: Group; period: Period; rect: DOMRect };

const PEEK_DELAY = 150;

function usePeek() {
  const [at, setAt] = useState<Peek | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const open = useRef(false);

  const show = useCallback((group: Group, period: Period, el: HTMLElement, delay = PEEK_DELAY) => {
    clearTimeout(timer.current);
    const reveal = () => {
      open.current = true;
      setAt({ group, period, rect: el.getBoundingClientRect() });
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
  const { group, period, rect } = at;
  const inCell = companies.filter((c) => c.group === group.id && period.batches.includes(c.batch)).sort((a, b) => (b.teamSize ?? 0) - (a.teamSize ?? 0) || a.name.localeCompare(b.name));
  const below = window.innerHeight - rect.bottom > CARD_ROOM || rect.top < CARD_ROOM;
  const left = Math.min(Math.max(12, rect.left + rect.width / 2 - CARD_WIDTH / 2), window.innerWidth - CARD_WIDTH - 12);
  const style = below ? { left, top: rect.bottom + 8 } : { left, bottom: window.innerHeight - rect.top + 8 };
  const more = inCell.length - CARD_LIMIT;
  return createPortal(
    <div className={`cell-card${below ? "" : " above"}`} style={style} role="tooltip">
      <div className="cell-card-head">
        <strong>{group.name}</strong>
        <span>
          {periodName(period)} · {inCell.length} {inCell.length === 1 ? "company" : "companies"}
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

function FormMix({ companies, periods, active, onToggle, onPick }: { companies: Company[]; periods: Period[]; active: Form[]; onToggle: (f: Form) => void; onPick: (p: Period) => void }) {
  const columns = useMemo(
    () =>
      periods.map((period) => {
        const own = companies.filter((c) => period.batches.includes(c.batch));
        return { period, total: own.length, parts: FORMS.map((f) => ({ form: f, n: own.filter((c) => c.form === f).length })).filter((x) => x.n > 0) };
      }),
    [companies, periods],
  );
  const unit = periods[0]?.isYear ? "year" : "batch";
  return (
    <section className="form-mix" aria-label={`What kind of product, by ${unit}`}>
      <div className="section-bar">
        <h2 className="section-title">What kind of product, by {unit}</h2>
        <div className="legend">
          {FORMS.map((f) => (
            <button key={f} type="button" className="legend-item" aria-pressed={active.includes(f)} title={FORM_HINT[f]} onClick={() => onToggle(f)}>
              <span className={`swatch form-bg-${f}`} />
              {FORM_LABEL[f]}
            </button>
          ))}
        </div>
      </div>
      <div className="mix">
        {columns.map(({ period, total, parts }) => (
          <button key={period.id} type="button" className="mix-col" aria-label={`Show only ${periodName(period)}: ${number.format(total)} ${total === 1 ? "company" : "companies"}`} onClick={() => onPick(period)}>
            <span className="mix-total">{number.format(total)}</span>
            <span className="mix-bar">
              {parts.map(({ form, n }) => (
                <span key={form} className={`mix-seg form-bg-${form}`} style={{ flexGrow: n }} title={`${periodName(period)} · ${FORM_LABEL[form]}: ${n} (${Math.round((n / total) * 100)}%)`} />
              ))}
            </span>
            <span className="mix-label" title={period.title}>
              <PeriodLabel period={period} />
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
