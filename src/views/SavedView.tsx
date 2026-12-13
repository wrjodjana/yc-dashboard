import { Fragment, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AskButton } from "../components/AskButton";
import { CompanyTable } from "../components/CompanyTable";
import { LinkIcon, StarIcon } from "../components/icons";
import { Logo } from "../components/Logo";
import { SaveButton } from "../components/SaveButton";
import { useIndex } from "../lib/data";
import { hasFilters, matches } from "../lib/filters";
import { number } from "../lib/labels";
import { useFilters, useLinkTo } from "../lib/nav";
import { count, merged, readShare, shareQuery, useSaved, type Saved } from "../lib/saved";
import type { Company, Group, Industry } from "../lib/types";

function plural(n: number, one: string, many: string): string {
  return `${number.format(n)} ${n === 1 ? one : many}`;
}

export function SavedView() {
  const { saved, remove } = useSaved();
  const [link, setLink] = useState<{ url: string; copied: boolean } | null>(null);
  const share = async () => {
    const url = `${window.location.origin}${import.meta.env.BASE_URL}shared?${shareQuery(saved)}`;
    try {
      await navigator.clipboard.writeText(url);
      setLink({ url, copied: true });
    } catch {
      setLink({ url, copied: false });
    }
  };
  return (
    <SavedList
      list={saved}
      title="Saved"
      actions={
        count(saved) > 0 && (
          <>
            {saved.companies.length > 0 && <AskButton ids={saved.companies} />}
            <button type="button" className="button" onClick={share}>
              <LinkIcon /> Share
            </button>
          </>
        )
      }
      banner={
        link && (
          <div className="notice share-link" role="status">
            <span>{link.copied ? "Link copied. Anyone with it can see this list." : "Copy this link to share the list."}</span>
            <input readOnly aria-label="Share link" value={link.url} onFocus={(e) => e.currentTarget.select()} />
          </div>
        )
      }
      missingNote={(n, missing) => (
        <>
          <span>{plural(n, "saved item is", "saved items are")} no longer in the data, because the company left the batches shown here or the group changed.</span>
          <button type="button" className="button" onClick={() => remove(missing)}>
            Remove {n === 1 ? "it" : "them"}
          </button>
        </>
      )}
      empty={
        <>
          <p>Nothing saved yet.</p>
          <p className="muted">Click the star on a company, a group or an industry to keep it here.</p>
        </>
      }
    />
  );
}

export function SharedView() {
  const [params] = useSearchParams();
  const shared = useMemo(() => readShare(params), [params]);
  const { saved, add } = useSaved();
  const toAdd = count(merged(saved, shared)) - count(saved);
  return (
    <SavedList
      list={shared}
      title="Shared list"
      intro="Someone shared these with you. Stars here add single items to your own Saved list."
      actions={
        <button type="button" className="button" disabled={toAdd === 0} onClick={() => add(shared)}>
          <StarIcon filled={toAdd === 0 && count(shared) > 0} />
          {toAdd === 0 ? "All in your Saved list" : `Add ${plural(toAdd, "item", "items")} to my Saved`}
        </button>
      }
      missingNote={(n) => <span>{plural(n, "item in this link is", "items in this link are")} no longer in the data.</span>}
      empty={
        <>
          <p>This link has nothing in it.</p>
          <p className="muted">Ask for the link again, or open the Saved page to start your own list.</p>
        </>
      }
    />
  );
}

type ListProps = {
  list: Saved;
  title: string;
  intro?: string;
  actions: React.ReactNode;
  banner?: React.ReactNode;
  missingNote: (n: number, missing: Saved) => React.ReactNode;
  empty: React.ReactNode;
};

function SavedList({ list: saved, title, intro, actions, banner, missingNote, empty }: ListProps) {
  const index = useIndex();
  const [filters] = useFilters();
  const linkTo = useLinkTo();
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
  const parts = (
    [
      [found.companies.length, "company", "companies"],
      [found.groups.length, "group", "groups"],
      [found.industries.length, "industry", "industries"],
    ] as const
  ).filter(([n]) => n > 0);

  return (
    <div className="view">
      <header className="view-header">
        <div className="view-heading">
          <h1>{title}</h1>
          {intro && <p className="muted">{intro}</p>}
          <div className="stats">
            {total > 0 && (
              <span>
                {parts.map(([n, one, many], i) => (
                  <Fragment key={one}>
                    {i > 0 && (i === parts.length - 1 ? " and " : ", ")}
                    <strong>{number.format(n)}</strong> {n === 1 ? one : many}
                  </Fragment>
                ))}
              </span>
            )}
          </div>
        </div>
        <div className="view-aside">{actions}</div>
      </header>

      {banner}

      {missingCount > 0 && (
        <div className="notice" role="status">
          {missingNote(missingCount, found.missing)}
        </div>
      )}

      {total === 0 && missingCount === 0 && (
        <div className="saved-empty">
          <StarIcon size={20} />
          {empty}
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
