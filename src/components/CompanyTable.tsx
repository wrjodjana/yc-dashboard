import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useIndex } from "../lib/data";
import { FORM_LABEL, batchName } from "../lib/labels";
import { useLinkTo, useOpenCompany } from "../lib/nav";
import type { Company } from "../lib/types";
import { Logo } from "./Logo";
import { SaveButton } from "./SaveButton";

type SortKey = "name" | "batch" | "team" | "group";
type Sort = { key: SortKey; dir: 1 | -1 };

export function CompanyTable({ companies, showGroup, showForm = true }: { companies: Company[]; showGroup: boolean; showForm?: boolean }) {
  const index = useIndex();
  const linkTo = useLinkTo();
  const [openSlug, open] = useOpenCompany();
  const [sort, setSort] = useState<Sort>({ key: "batch", dir: -1 });
  const body = useRef<HTMLTableSectionElement>(null);

  const order = useMemo(() => new Map(index.dataset.batches.map((b, i) => [b, i])), [index]);
  const rows = useMemo(() => {
    const byName = (a: Company, b: Company) => a.name.localeCompare(b.name);
    const cmp: Record<SortKey, (a: Company, b: Company) => number> = {
      name: byName,
      batch: (a, b) => order.get(a.batch)! - order.get(b.batch)!,
      team: (a, b) => (a.teamSize ?? -1) - (b.teamSize ?? -1),
      group: (a, b) => (index.group.get(a.group)?.name ?? "").localeCompare(index.group.get(b.group)?.name ?? ""),
    };
    return [...companies].sort((a, b) => cmp[sort.key](a, b) * sort.dir || byName(a, b));
  }, [companies, sort, order, index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      if (e.key !== "j" && e.key !== "k") return;
      if (!rows.length) return;
      const at = rows.findIndex((c) => c.slug === openSlug);
      const next = e.key === "j" ? Math.min(rows.length - 1, at + 1) : Math.max(0, at === -1 ? 0 : at - 1);
      open(rows[next]!.slug);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, openSlug, open]);

  useEffect(() => {
    body.current?.querySelector<HTMLElement>("tr.selected")?.scrollIntoView({ block: "nearest" });
  }, [openSlug]);

  const header = (key: SortKey, label: string, className = "") => (
    <th className={className} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((-s.dir) as 1 | -1) : key === "batch" || key === "team" ? -1 : 1 }))}>
        {label}
        <span className="sort-mark">{sort.key === key ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
      </button>
    </th>
  );

  if (!rows.length) return <p className="empty-state">No companies match these filters.</p>;

  return (
    <div className="table-wrap">
      <table className="companies">
        <thead>
          <tr>
            {header("name", "Company", "col-name")}
            <th className="col-what">What they build</th>
            {showGroup && header("group", "Group", "col-group")}
            {header("batch", "Batch", "col-batch")}
            {showForm && <th className="col-form">Form</th>}
            {header("team", "Team", "col-team num")}
          </tr>
        </thead>
        <tbody ref={body}>
          {rows.map((c) => {
            const group = index.group.get(c.group);
            return (
              <tr key={c.id} className={c.slug === openSlug ? "selected" : ""} onClick={() => open(c.slug)}>
                <td className="col-name">
                  <span className="company-cell">
                    <Logo src={c.logo} name={c.name} />
                    <button type="button" className="company-name" onClick={(e) => (e.stopPropagation(), open(c.slug))}>
                      {c.name}
                    </button>
                    {c.isHiring && <span className="dot-hiring" title="Hiring" />}
                    <SaveButton kind="companies" id={c.id} name={c.name} className="row-save" />
                  </span>
                </td>
                <td className="col-what">{c.oneLiner || <span className="muted">No description</span>}</td>
                {showGroup && (
                  <td className="col-group">
                    {group && (
                      <Link to={linkTo(`/${group.industry}/${group.id}`)} onClick={(e) => e.stopPropagation()} title={group.why}>
                        {group.name}
                      </Link>
                    )}
                    {c.suggested && <span className="tag-suggested" title="Placed automatically by similarity; not reviewed yet">auto</span>}
                  </td>
                )}
                <td className="col-batch" title={batchName(c.batch)}>
                  {c.batch}
                </td>
                {showForm && (
                  <td className="col-form">
                    <span className={`form form-${c.form}`}>{FORM_LABEL[c.form]}</span>
                  </td>
                )}
                <td className="col-team num">{c.teamSize ?? "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
