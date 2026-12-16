import { industryOf, useIndex } from "../lib/data";
import { batchName } from "../lib/labels";
import { useOpenCompany } from "../lib/nav";
import type { Company } from "../lib/types";
import { GlobeIcon } from "./icons";
import { Logo } from "./Logo";

const people = (n: number | null) => (n === null ? "Team size unknown" : n === 1 ? "1 person" : `${n} people`);

export function Focus({ companies }: { companies: Company[] }) {
  const [first] = companies;
  if (!first) return null;
  return companies.length === 1 ? <Profile company={first} /> : <Lineup companies={companies} />;
}

function Profile({ company: c }: { company: Company }) {
  const index = useIndex();
  const [, open] = useOpenCompany();
  return (
    <section className="focus-profile" aria-label={`${c.name} in focus`}>
      <Logo src={c.logo} name={c.name} size={44} />
      <div>
        <h2>
          <button type="button" onClick={() => open(c.slug)}>
            {c.name}
          </button>
        </h2>
        <p>{c.oneLiner}</p>
        <p className="focus-facts">
          {[batchName(c.batch), people(c.teamSize), c.location, `${industryOf(index, c).name} / ${index.group.get(c.group)!.name}`].filter(Boolean).join(" · ")}
        </p>
        <p className="focus-links">
          {c.website && (
            <a href={c.website} target="_blank" rel="noreferrer">
              <GlobeIcon /> Website
            </a>
          )}
          <a href={c.ycUrl} target="_blank" rel="noreferrer">
            YC profile
          </a>
        </p>
      </div>
    </section>
  );
}

function Lineup({ companies }: { companies: Company[] }) {
  const [, open] = useOpenCompany();
  return (
    <ul className="lineup" aria-label="Companies in focus">
      {companies.map((c) => (
        <li key={c.id}>
          <button type="button" onClick={() => open(c.slug)}>
            <Logo src={c.logo} name={c.name} size={28} />
            <span className="lineup-what">
              <strong>{c.name}</strong>
              <span>{c.oneLiner}</span>
            </span>
            <span className="lineup-facts">
              <span>{batchName(c.batch)}</span>
              <span>{people(c.teamSize)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
