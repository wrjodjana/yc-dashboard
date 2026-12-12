import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { BatchBars } from "../components/BatchBars";
import { CompanyTable } from "../components/CompanyTable";
import { Logo } from "../components/Logo";
import { useIndex } from "../lib/data";
import { hasFilters, matches } from "../lib/filters";
import { number } from "../lib/labels";
import { useFilters, useLinkTo } from "../lib/nav";
import { NotFound } from "./NotFound";

export function IndustryView() {
  const { industry: industryId } = useParams();
  const index = useIndex();
  const [filters] = useFilters();
  const linkTo = useLinkTo();
  const industry = industryId ? index.industry.get(industryId) : undefined;
  const groups = useMemo(() => index.groupsOf.get(industryId ?? "") ?? [], [index, industryId]);
  const groupIds = useMemo(() => new Set(groups.map((g) => g.id)), [groups]);
  const shown = useMemo(() => index.dataset.companies.filter((c) => groupIds.has(c.group) && matches(c, filters)), [index, groupIds, filters]);

  if (!industry) return <NotFound />;

  const cards = groups
    .map((g) => ({ group: g, companies: shown.filter((c) => c.group === g.id) }))
    .sort((a, b) => b.companies.length - a.companies.length);

  return (
    <div className="view">
      <header className="view-header">
        <div className="view-heading">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link to={linkTo("/")}>Overview</Link>
          </nav>
          <h1>{industry.name}</h1>
          <div className="stats">
            <span>
              <strong>{number.format(shown.length)}</strong> {shown.length === 1 ? "company" : "companies"} in <strong>{groups.length}</strong> groups
              {hasFilters(filters) && " (filtered)"}
            </span>
          </div>
        </div>
      </header>
      <div className="group-grid">
        {cards.map(({ group, companies }) => (
          <Link key={group.id} to={linkTo(`/${industry.id}/${group.id}`)} className={`group-tile${companies.length ? "" : " empty"}`}>
            <span className="group-tile-head">
              <strong>{group.name}</strong>
              <span className="group-tile-count">{companies.length}</span>
            </span>
            <span className="why">{group.why}</span>
            <span className="group-tile-foot">
              <span className="logos">
                {companies.slice(0, 5).map((c) => (
                  <Logo key={c.id} src={c.logo} name={c.name} size={20} />
                ))}
              </span>
              <BatchBars batches={index.dataset.batches} companies={companies} />
            </span>
          </Link>
        ))}
      </div>
      <h2 className="section-title">All companies</h2>
      <CompanyTable companies={shown} showGroup />
    </div>
  );
}
