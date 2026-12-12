import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CompanyTable } from "../components/CompanyTable";
import { REVIEW_GROUP, useIndex } from "../lib/data";
import { hasFilters, matches } from "../lib/filters";
import { FORM_HINT, FORM_LABEL, FORMS, batchName, number } from "../lib/labels";
import { useFilters, useLinkTo } from "../lib/nav";
import type { BatchCode, Company, Group } from "../lib/types";

type Order = "taxonomy" | "size" | "growth";

const sum = (row: number[]) => row.reduce((a, b) => a + b, 0);

function growth(row: number[]): number {
  const half = Math.floor(row.length / 2);
  return sum(row.slice(half)) - sum(row.slice(0, half));
}

export function Overview() {
  const index = useIndex();
  const [filters, update] = useFilters();
  const linkTo = useLinkTo();
  const [order, setOrder] = useState<Order>("taxonomy");
  const { batches } = index.dataset;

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
    const key = order === "size" ? (g: Group) => sum(row(g)) : (g: Group) => growth(row(g));
    return [{ title: order === "size" ? "All groups, largest first" : "All groups, fastest growing first", href: null, groups: [...all].sort((a, b) => key(b) - key(a) || a.name.localeCompare(b.name)) }];
  }, [index, order, cells]);

  const agentShare = shown.length ? shown.filter((c) => c.form === "agent").length / shown.length : 0;
  const busiest = [...cells].filter(([g]) => g !== REVIEW_GROUP).sort((a, b) => sum(b[1]) - sum(a[1]))[0];
  const rising = [...cells].filter(([g]) => g !== REVIEW_GROUP).sort((a, b) => growth(b[1]) - growth(a[1]))[0];

  return (
    <div className="view">
      <header className="view-header">
        <div className="view-heading">
          <h1>What YC companies are building</h1>
          <p className="muted">
            {batchName(batches[0]!)} to {batchName(batches.at(-1)!)}. Companies sit in stable groups of the same buyer and product. Click a row to open a group.
          </p>
        </div>
      </header>

      <div className="kpis">
        <Kpi label="Companies" value={number.format(shown.length)} note={hasFilters(filters) ? `of ${number.format(index.dataset.companies.length)}` : `${batches.length} batches`} />
        <Kpi label="Groups with companies" value={String([...cells.keys()].filter((g) => g !== REVIEW_GROUP).length)} note={`${index.dataset.industries.length - 1} industries`} />
        <Kpi label="Agents" value={`${Math.round(agentShare * 100)}%`} note="do the work end to end" />
        {busiest && <Kpi label="Largest group" value={index.group.get(busiest[0])!.name} note={`${sum(busiest[1])} companies`} href={linkTo(`/${index.group.get(busiest[0])!.industry}/${busiest[0]}`)} />}
        {rising && growth(rising[1]) > 0 && <Kpi label="Fastest growing" value={index.group.get(rising[0])!.name} note={`+${growth(rising[1])} in the last ${Math.ceil(batches.length / 2)} batches`} href={linkTo(`/${index.group.get(rising[0])!.industry}/${rising[0]}`)} />}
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
                <th key={b} className="hm-cell" title={batchName(b)}>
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
                    {row.map((n, i) => (
                      <td key={batches[i]} className={`hm-cell${n / max > 0.45 ? " hot" : ""}`} style={{ "--heat": n / max } as React.CSSProperties} title={`${g.name}, ${batchName(batches[i] as BatchCode)}: ${n}`}>
                        {n > 0 && <span className="hm-chip">{n}</span>}
                      </td>
                    ))}
                    <td className="hm-total">{total}</td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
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
              <span className="mix-label" title={batchName(b)}>
                {b}
              </span>
              <span className="mix-bar">
                {FORMS.map((f) => {
                  const n = inBatch.filter((c) => c.form === f).length;
                  if (!n) return null;
                  const share = n / inBatch.length;
                  return (
                    <span key={f} className={`mix-seg form-bg-${f}`} style={{ flexGrow: n }} title={`${batchName(b)} · ${FORM_LABEL[f]}: ${n} (${Math.round(share * 100)}%)`}>
                      {share >= 0.08 ? `${Math.round(share * 100)}%` : ""}
                    </span>
                  );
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
