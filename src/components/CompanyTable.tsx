import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useIndex } from "../lib/data";
import { relevance } from "../lib/filters";
import { FORM_LABEL, batchName, number } from "../lib/labels";
import { useLinkTo, useOpenCompany } from "../lib/nav";
import type { Company } from "../lib/types";
import { Logo } from "./Logo";
import { SaveButton } from "./SaveButton";

type SortKey = "name" | "batch" | "team" | "group";
type Sort = { key: SortKey; dir: 1 | -1 };

const PAGE = 100;
const PREVIEW = 10;
const NEWEST: Sort = { key: "batch", dir: -1 };

export function CompanyTable({ companies, showGroup, showForm = true, query = "", preview = false }: { companies: Company[]; showGroup: boolean; showForm?: boolean; query?: string; preview?: boolean }) {
  const index = useIndex();
  const linkTo = useLinkTo();
  const [openSlug, open] = useOpenCompany();
  const [picked, setPicked] = useState<Sort | null>(null);
  const [limit, setLimit] = useState(preview ? PREVIEW : PAGE);
  const body = useRef<HTMLTableSectionElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const byMatch = Boolean(query) && !picked;
  const sort = picked ?? NEWEST;

  const order = useMemo(() => new Map(index.dataset.batches.map((b, i) => [b, i])), [index]);
  const rows = useMemo(() => {
    const byName = (a: Company, b: Company) => a.name.localeCompare(b.name);
    const cmp: Record<SortKey, (a: Company, b: Company) => number> = {
      name: byName,
      batch: (a, b) => order.get(a.batch)! - order.get(b.batch)!,
      team: (a, b) => (a.teamSize ?? -1) - (b.teamSize ?? -1),
      group: (a, b) => (index.group.get(a.group)?.name ?? "").localeCompare(index.group.get(b.group)?.name ?? ""),
    };
    const bySort = (a: Company, b: Company) => cmp[sort.key](a, b) * sort.dir || byName(a, b);
    if (!byMatch) return [...companies].sort(bySort);
    const score = new Map(companies.map((c) => [c.id, relevance(c, query)]));
    return [...companies].sort((a, b) => score.get(b.id)! - score.get(a.id)! || bySort(a, b));
  }, [companies, sort, order, index, byMatch, query]);

  const visible = rows.slice(0, limit);
  const hidden = rows.length - visible.length;

  useEffect(() => {
    if (preview || !more.current) return;
    const grow = new IntersectionObserver(([entry]) => entry?.isIntersecting && setLimit((n) => n + PAGE), { rootMargin: "600px" });
    grow.observe(more.current);
    return () => grow.disconnect();
  }, [preview, limit, hidden]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      if (e.key !== "j" && e.key !== "k") return;
      if (!rows.length) return;
      const at = rows.findIndex((c) => c.slug === openSlug);
      const next = e.key === "j" ? Math.min(rows.length - 1, at + 1) : Math.max(0, at === -1 ? 0 : at - 1);
      setLimit((n) => Math.max(n, next + 1));
      open(rows[next]!.slug);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, openSlug, open]);

  useEffect(() => {
    body.current?.querySelector<HTMLElement>("tr.selected")?.scrollIntoView({ block: "nearest" });
  }, [openSlug]);

  const header = (key: SortKey, label: string, className = "") => (
    <th className={className} aria-sort={!byMatch && sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => setPicked({ key, dir: !byMatch && sort.key === key ? ((-sort.dir) as 1 | -1) : key === "batch" || key === "team" ? -1 : 1 })}>
        {label}
        <span className="sort-mark">{!byMatch && sort.key === key ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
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
          {visible.map((c) => {
            const group = index.group.get(c.group);
            return (
              <tr key={c.id} className={c.slug === openSlug ? "selected" : ""} onClick={() => open(c.slug)}>
                <td className="col-name">
                  <span className="company-cell">
                    <Logo src={c.logo} name={c.name} />
                    <button type="button" className="company-name" onClick={(e) => (e.stopPropagation(), open(c.slug))}>
                      {c.name}
                    </button>
                    {c.status !== "Active" && <span className={`status status-${c.status.toLowerCase()}`}>{c.status}</span>}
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
                <td className="col-team num">{c.teamSize === null ? "–" : number.format(c.teamSize)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {hidden > 0 && (
        <button type="button" className="show-more" ref={more} onClick={() => setLimit((n) => n + PAGE)}>
          Show more: {number.format(hidden)} left
        </button>
      )}
    </div>
  );
}
