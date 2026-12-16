import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { CompanyTable } from "../components/CompanyTable";
import { PeriodBars } from "../components/PeriodBars";
import { SaveButton } from "../components/SaveButton";
import { useIndex } from "../lib/data";
import { matches } from "../lib/filters";
import { FORM_LABEL, number } from "../lib/labels";
import { useFilters, useLinkTo, usePickPeriod } from "../lib/nav";
import type { Form } from "../lib/types";
import { inSpan, periodsOf, yearOf } from "../lib/years";
import { NotFound } from "./NotFound";

export function GroupView() {
  const { industry: industryId, group: groupId } = useParams();
  const index = useIndex();
  const [filters, update] = useFilters();
  const linkTo = useLinkTo();
  const pick = usePickPeriod();
  const group = groupId ? index.group.get(groupId) : undefined;
  const industry = industryId ? index.industry.get(industryId) : undefined;

  const all = useMemo(() => index.dataset.companies.filter((c) => c.group === groupId), [index, groupId]);
  const shown = useMemo(() => all.filter((c) => matches(c, filters)), [all, filters]);
  const withoutBatch = useMemo(() => all.filter((c) => matches(c, { ...filters, batches: [] })), [all, filters]);

  const { batches, upcoming } = index.dataset;
  const periods = useMemo(() => periodsOf(batches.filter((b) => inSpan(yearOf(b), filters.years)), upcoming), [batches, upcoming, filters.years]);

  const forms = useMemo(() => {
    const counts = new Map<Form, number>();
    for (const c of shown) counts.set(c.form, (counts.get(c.form) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [shown]);

  const related = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of all) {
      for (const id of c.neighbours) {
        const n = index.byId.get(id);
        if (n && n.group !== groupId) counts.set(n.group, (counts.get(n.group) ?? 0) + 1);
      }
    }
    return [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id]) => index.group.get(id)!)
      .filter(Boolean);
  }, [all, index, groupId]);

  if (!group || !industry || group.industry !== industry.id) return <NotFound />;

  return (
    <div className="view">
      <header className="view-header">
        <div className="view-heading">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link to={linkTo("/")}>Overview</Link>
            <span aria-hidden>/</span>
            <Link to={linkTo(`/${industry.id}`)}>{industry.name}</Link>
          </nav>
          <div className="title-row">
            <h1>{group.name}</h1>
            <SaveButton kind="groups" id={group.id} name={group.name} />
          </div>
          <p className="why">{group.why}</p>
          <div className="stats">
            <span>
              <strong>{number.format(shown.length)}</strong> {shown.length === all.length ? (all.length === 1 ? "company" : "companies") : `of ${all.length} companies`}
            </span>
            {forms.map(([f, n]) => (
              <button key={f} type="button" className={`form form-${f}`} aria-pressed={filters.forms.includes(f)} onClick={() => update({ forms: filters.forms.includes(f) ? filters.forms.filter((x) => x !== f) : [...filters.forms, f] })}>
                {FORM_LABEL[f]} {n}
              </button>
            ))}
          </div>
        </div>
        <div className="view-aside">
          <PeriodBars periods={periods} companies={withoutBatch} active={filters.batches} onPick={pick} />
        </div>
      </header>
      {related.length > 0 && (
        <div className="related">
          <span className="related-label">Often similar to</span>
          {related.map((g) => (
            <Link key={g.id} to={linkTo(`/${g.industry}/${g.id}`)} title={g.why}>
              {g.name}
            </Link>
          ))}
        </div>
      )}
      <CompanyTable companies={shown} showGroup={false} showForm={false} query={filters.q} />
    </div>
  );
}
