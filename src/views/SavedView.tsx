import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CompanyTable } from "../components/CompanyTable";
import { StarIcon } from "../components/icons";
import { Logo } from "../components/Logo";
import { SaveButton } from "../components/SaveButton";
import { useIndex } from "../lib/data";
import { hasFilters, matches } from "../lib/filters";
import { number } from "../lib/labels";
import { useFilters, useLinkTo } from "../lib/nav";
import { useSaved, type Saved } from "../lib/saved";
import type { Company, Group, Industry } from "../lib/types";

function plural(n: number, one: string, many: string): string {
  return `${number.format(n)} ${n === 1 ? one : many}`;
}

export function SavedView() {
  const index = useIndex();
  const [filters] = useFilters();
  const linkTo = useLinkTo();
  const { saved, remove } = useSaved();

  const found = useMemo(() => {
    const companies = saved.companies.map((id) => index.byId.get(id)).filter((c): c is Company => Boolean(c));
    const groups = saved.groups.map((id) => index.group.get(id)).filter((g): g is Group => Boolean(g));
    const industries = saved.industries.map((id) => index.industry.get(id)).filter((i): i is Industry => Boolean(i));
    const missing: Saved = {
      companies: saved.companies.filter((id) => !index.byId.has(id)),
      groups: saved.groups.filter((id) => !index.group.has(id)),
      industries: saved.industries.filter((id) => !index.industry.has(id)),
    };
    return { companies, groups, industries, missing };
  }, [index, saved]);

  const inGroup = useMemo(() => {
    const counts = new Map<string, Company[]>();
    for (const c of index.dataset.companies) if (matches(c, filters)) counts.set(c.group, [...(counts.get(c.group) ?? []), c]);
    return counts;
  }, [index, filters]);

  const shown = useMemo(() => found.companies.filter((c) => matches(c, filters)), [found.companies, filters]);
  const missingCount = found.missing.companies.length + found.missing.groups.length + found.missing.industries.length;
  const total = found.companies.length + found.groups.length + found.industries.length;

  return (
    <div className="view">
      <header className="view-header">
        <div className="view-heading">
          <h1>Saved</h1>
          <div className="stats">
            <span>
              <strong>{number.format(found.companies.length)}</strong> {found.companies.length === 1 ? "company" : "companies"}, <strong>{number.format(found.groups.length)}</strong> {found.groups.length === 1 ? "group" : "groups"} and{" "}
              <strong>{number.format(found.industries.length)}</strong> {found.industries.length === 1 ? "industry" : "industries"}
            </span>
          </div>
        </div>
      </header>

      {missingCount > 0 && (
        <div className="notice" role="status">
          <span>{plural(missingCount, "saved item is", "saved items are")} no longer in the data, because the company left the last 8 batches or the group changed.</span>
          <button type="button" className="button" onClick={() => remove(found.missing)}>
            Remove {missingCount === 1 ? "it" : "them"}
          </button>
        </div>
      )}

      {total === 0 && (
        <div className="saved-empty">
          <StarIcon size={20} />
          <p>Nothing saved yet.</p>
          <p className="muted">Click the star on a company, a group or an industry to keep it here.</p>
        </div>
      )}

      {found.industries.length > 0 && (
        <section className="saved-section">
          <h2 className="section-title">Industries</h2>
          <div className="group-grid">
            {found.industries.map((industry) => {
              const groups = index.groupsOf.get(industry.id) ?? [];
              const companies = groups.flatMap((g) => inGroup.get(g.id) ?? []);
              return (
                <div key={industry.id} className="saved-tile">
                  <Link to={linkTo(`/${industry.id}`)} className={`group-tile${companies.length ? "" : " empty"}`}>
                    <span className="group-tile-head">
                      <strong>{industry.name}</strong>
                    </span>
                    <span className="why">
                      {plural(companies.length, "company", "companies")} in {plural(groups.length, "group", "groups")}
                    </span>
                    <TileLogos companies={companies} />
                  </Link>
                  <SaveButton kind="industries" id={industry.id} name={industry.name} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {found.groups.length > 0 && (
        <section className="saved-section">
          <h2 className="section-title">Groups</h2>
          <div className="group-grid">
            {found.groups.map((group) => {
              const companies = inGroup.get(group.id) ?? [];
              return (
                <div key={group.id} className="saved-tile">
                  <Link to={linkTo(`/${group.industry}/${group.id}`)} className={`group-tile${companies.length ? "" : " empty"}`}>
                    <span className="group-tile-path">{index.industry.get(group.industry)?.name}</span>
                    <span className="group-tile-head">
                      <strong>{group.name}</strong>
                    </span>
                    <span className="why">{group.why}</span>
                    <span className="group-tile-meta">{plural(companies.length, "company", "companies")}</span>
                    <TileLogos companies={companies} />
                  </Link>
                  <SaveButton kind="groups" id={group.id} name={group.name} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {found.companies.length > 0 && (
        <section className="saved-section">
          <h2 className="section-title">
            Companies{hasFilters(filters) && shown.length < found.companies.length ? ` - ${shown.length} of ${found.companies.length} match the filters` : ""}
          </h2>
          <CompanyTable companies={shown} showGroup />
        </section>
      )}
    </div>
  );
}

function TileLogos({ companies }: { companies: Company[] }) {
  return (
    <span className="logos">
      {companies.slice(0, 5).map((c) => (
        <Logo key={c.id} src={c.logo} name={c.name} size={20} />
      ))}
    </span>
  );
}
