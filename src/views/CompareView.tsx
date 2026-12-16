import { Link } from "react-router-dom";
import { AskButton } from "../components/AskButton";
import { Logo } from "../components/Logo";
import { CloseIcon, GlobeIcon } from "../components/icons";
import { industryOf, useIndex } from "../lib/data";
import { FORM_LABEL, batchName, number } from "../lib/labels";
import { useCompare, useLinkTo, useOpenCompany } from "../lib/nav";
import type { Company } from "../lib/types";

export function CompareView() {
  const index = useIndex();
  const [ids, toggle, set] = useCompare();
  const [, open] = useOpenCompany();
  const linkTo = useLinkTo();
  const companies = ids.map((id) => index.byId.get(id)).filter((c): c is Company => Boolean(c));

  if (!companies.length) {
    return (
      <div className="view centered">
        <h1>Compare companies</h1>
        <p className="muted">Open any company and press “Compare”. You can put up to 4 side by side.</p>
        <Link to={linkTo("/")}>Browse groups</Link>
      </div>
    );
  }

  const shared = new Map<number, number>();
  for (const c of companies) for (const n of c.neighbours) if (!ids.includes(n)) shared.set(n, (shared.get(n) ?? 0) + 1);
  const common = [...shared].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).map(([id]) => index.byId.get(id)!).filter(Boolean);

  const rows: { label: string; render: (c: Company) => React.ReactNode }[] = [
    { label: "What they build", render: (c) => c.oneLiner },
    {
      label: "Group",
      render: (c) => {
        const g = index.group.get(c.group)!;
        return (
          <Link to={linkTo(`/${g.industry}/${g.id}`)} title={g.why}>
            {industryOf(index, c).name} / {g.name}
          </Link>
        );
      },
    },
    { label: "Form", render: (c) => <span className={`form form-${c.form}`}>{FORM_LABEL[c.form]}</span> },
    { label: "Batch", render: (c) => batchName(c.batch) },
    { label: "Team", render: (c) => (c.teamSize === null ? "–" : number.format(c.teamSize)) },
    { label: "Location", render: (c) => c.location || "–" },
    { label: "Status", render: (c) => `${c.status}${c.isHiring ? " · Hiring" : ""}` },
    {
      label: "Links",
      render: (c) => (
        <span className="links">
          {c.website && (
            <a href={c.website} target="_blank" rel="noreferrer">
              <GlobeIcon /> Website
            </a>
          )}
          <a href={c.ycUrl} target="_blank" rel="noreferrer">
            YC profile
          </a>
        </span>
      ),
    },
    { label: "Description", render: (c) => <span className="description">{c.description || "–"}</span> },
  ];

  return (
    <div className="view">
      <header className="view-header">
        <div className="view-heading">
          <h1>Compare</h1>
          <p className="muted">
            {companies.length} of 4 · <button type="button" className="link-button" onClick={() => set([])}>Clear all</button>
          </p>
        </div>
        <AskButton ids={companies.map((c) => c.id)} />
      </header>
      <div className="table-wrap">
        <table className="compare" style={{ "--cols": companies.length } as React.CSSProperties}>
          <thead>
            <tr>
              <th className="compare-label" />
              {companies.map((c) => (
                <th key={c.id}>
                  <span className="compare-head">
                    <Logo src={c.logo} name={c.name} size={32} />
                    <button type="button" className="company-name" onClick={() => open(c.slug)}>
                      {c.name}
                    </button>
                    <button type="button" className="icon-button" aria-label={`Remove ${c.name} from compare`} onClick={() => toggle(c.id)}>
                      <CloseIcon />
                    </button>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th className="compare-label">{r.label}</th>
                {companies.map((c) => (
                  <td key={c.id}>{r.render(c)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {common.length > 0 && (
        <section>
          <h2 className="section-title">Close to more than one of these</h2>
          <ul className="chip-list">
            {common.map((c) => (
              <li key={c.id}>
                <button type="button" className="company-chip" onClick={() => open(c.slug)}>
                  <Logo src={c.logo} name={c.name} size={18} />
                  {c.name}
                  <span className="muted">{c.batch}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
