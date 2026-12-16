import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { MAX_CONTEXT, toggleContext } from "../lib/ask";
import { useIndex } from "../lib/data";
import type { Company } from "../lib/types";
import { PlusIcon } from "./icons";
import { Logo } from "./Logo";

export function CompanyPicker({ chosen, up }: { chosen: Company[]; up: boolean }) {
  const index = useIndex();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const listId = useId();
  const full = chosen.length >= MAX_CONTEXT;
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const taken = new Set(chosen.map((c) => c.id));
    const all = index.dataset.companies.filter((c) => !taken.has(c.id));
    const byName = all.filter((c) => c.name.toLowerCase().includes(needle));
    const byLine = all.filter((c) => !byName.includes(c) && c.oneLiner.toLowerCase().includes(needle));
    return [...byName.sort((a, b) => Number(!a.name.toLowerCase().startsWith(needle)) - Number(!b.name.toLowerCase().startsWith(needle))), ...byLine].slice(0, 8);
  }, [q, chosen, index]);

  const pick = (c: Company) => {
    toggleContext(c.id);
    setQ("");
    setActive(0);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const target = results[active];
    if (!q) return;
    if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, results.length - 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
    else if (e.key === "Enter" && target) pick(target);
    else if (e.key === "Escape") setQ("");
    else return;
    e.preventDefault();
  };

  return (
    <div className={`picker${up ? " up" : ""}`}>
      <label className="picker-field">
        <PlusIcon />
        <input
          type="text"
          role="combobox"
          aria-expanded={focused && results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
          aria-label="Add a company to the chat"
          placeholder={full ? `Up to ${MAX_CONTEXT} companies` : "Add a company"}
          disabled={full}
          value={q}
          onChange={(e) => (setQ(e.target.value), setActive(0))}
          onKeyDown={onKey}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </label>
      {focused && results.length > 0 && (
        <ul className="picker-panel" role="listbox" id={listId}>
          {results.map((c, i) => (
            <li
              key={c.id}
              id={`${listId}-${c.id}`}
              role="option"
              aria-selected={i === active}
              className="picker-option"
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => (e.preventDefault(), pick(c))}
            >
              <Logo src={c.logo} name={c.name} size={20} />
              <span>
                <strong>{c.name}</strong> <span className="muted">{c.batch}</span>
                <span className="picker-line">{c.oneLiner}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
