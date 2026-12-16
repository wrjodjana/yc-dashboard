import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { MAX_CONTEXT, contextStore, toggleContext } from "../lib/ask";
import { useIndex, industryOf } from "../lib/data";
import { useLocalStore } from "../lib/localStore";
import { FORM_HINT, FORM_LABEL, batchName, number } from "../lib/labels";
import { useCompare, useLinkTo, useOpenCompany } from "../lib/nav";
import type { Company } from "../lib/types";
import { CloseIcon, GlobeIcon } from "./icons";
import { Logo } from "./Logo";
import { SaveButton } from "./SaveButton";

export function CompanyDrawer() {
  const index = useIndex();
  const [slug, open] = useOpenCompany();
  const company = slug ? index.bySlug.get(slug) : undefined;

  useEffect(() => {
    if (!company) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(e.target instanceof HTMLElement && e.target.closest("input")) && open(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [company, open]);

  if (!company) return null;
  return <DrawerBody key={company.id} company={company} onClose={() => open(null)} />;
}

function DrawerBody({ company: c, onClose }: { company: Company; onClose: () => void }) {
  const index = useIndex();
  const linkTo = useLinkTo();
  const [compare, toggleCompare] = useCompare();
  const group = index.group.get(c.group)!;
  const industry = industryOf(index, c);
  const neighbours = c.neighbours.map((id) => index.byId.get(id)).filter((n): n is Company => Boolean(n));
  const sameGroup = neighbours.filter((n) => n.group === c.group);
  const elsewhere = neighbours.filter((n) => n.group !== c.group);
  const inCompare = compare.includes(c.id);
  const chat = useLocalStore(contextStore);
  const inChat = chat.includes(c.id);
  const onGroupPage = useLocation().pathname === `/${group.industry}/${group.id}`;

  return (
    <aside className="drawer" aria-label={`${c.name} details`}>
      <div className="drawer-head">
        <Logo src={c.logo} name={c.name} size={40} />
        <div className="drawer-title">
          <h2>{c.name}</h2>
          <p>{c.oneLiner}</p>
        </div>
        <SaveButton kind="companies" id={c.id} name={c.name} />
        <button type="button" className="icon-button" aria-label="Close details" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      <div className="drawer-scroll">
        <div className="drawer-actions">
          {c.website && (
            <a className="button" href={c.website} target="_blank" rel="noreferrer">
              <GlobeIcon /> Website
            </a>
          )}
          <a className="button" href={c.ycUrl} target="_blank" rel="noreferrer">
            YC profile
          </a>
          <button type="button" className="button" aria-pressed={inCompare} onClick={() => toggleCompare(c.id)} disabled={!inCompare && compare.length >= 4} title={!inCompare && compare.length >= 4 ? "You can compare up to 4 companies" : undefined}>
            {inCompare ? "In compare" : "Compare"}
          </button>
          <button type="button" className="button" aria-pressed={inChat} onClick={() => toggleContext(c.id)} disabled={!inChat && chat.length >= MAX_CONTEXT} title={!inChat && chat.length >= MAX_CONTEXT ? `You can add up to ${MAX_CONTEXT} companies to the chat` : undefined}>
            {inChat ? "In chat" : "Chat"}
          </button>
        </div>

        <dl className="facts">
          <div>
            <dt>Batch</dt>
            <dd>{batchName(c.batch)}</dd>
          </div>
          <div>
            <dt>Form</dt>
            <dd title={FORM_HINT[c.form]}>{FORM_LABEL[c.form]}</dd>
          </div>
          <div>
            <dt>Team</dt>
            <dd>{c.teamSize === null ? "–" : number.format(c.teamSize)}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              {c.status}
              {c.isHiring && <span className="badge-hiring">Hiring</span>}
            </dd>
          </div>
          {c.location && (
            <div className="wide">
              <dt>Location</dt>
              <dd>{c.location}</dd>
            </div>
          )}
        </dl>

        {c.description && <p className="description">{c.description}</p>}

        {onGroupPage ? (
          c.suggested && <p className="muted small">Placed in this group automatically, not reviewed yet</p>
        ) : (
          <section className="drawer-section">
            <h3>Group</h3>
            <Link className="group-card" to={linkTo(`/${group.industry}/${group.id}`)}>
              <span className="group-card-path">{industry.name}</span>
              <strong>{group.name}</strong>
              <span className="why">{group.why}</span>
              {c.suggested && <span className="muted">Placed automatically, not reviewed yet</span>}
            </Link>
          </section>
        )}

        <NeighbourList title="Closest in this group" companies={sameGroup} />
        <NeighbourList title="Closest in other groups" companies={elsewhere} showGroup />

        {c.tags.length > 0 && (
          <section className="drawer-section">
            <h3>YC tags</h3>
            <div className="tags">
              {c.tags.map((t) => (
                <span key={t} className="tag">
                  {t}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}

function NeighbourList({ title, companies, showGroup = false }: { title: string; companies: Company[]; showGroup?: boolean }) {
  const index = useIndex();
  const [, open] = useOpenCompany();
  return (
    <section className="drawer-section">
      <h3>{title}</h3>
      {companies.length === 0 ? (
        <p className="muted small">None among its closest matches.</p>
      ) : (
        <ul className="neighbours">
          {companies.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => open(n.slug)}>
                <Logo src={n.logo} name={n.name} size={20} />
                <span>
                  <strong>{n.name}</strong> <span className="muted">{n.batch}</span>
                  <span className="neighbour-line">{showGroup ? index.group.get(n.group)?.name : n.oneLiner}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
