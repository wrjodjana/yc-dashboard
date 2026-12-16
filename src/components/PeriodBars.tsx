import { number } from "../lib/labels";
import type { BatchCode, Company } from "../lib/types";
import type { Period } from "../lib/years";

type Props = { periods: Period[]; companies: Company[]; active: BatchCode[]; onPick: (period: Period) => void };

export function PeriodBars({ periods, companies, active, onPick }: Props) {
  const counts = periods.map((p) => companies.filter((c) => p.batches.includes(c.batch)).length);
  const max = Math.max(1, ...counts);
  return (
    <div className={`batch-bars${periods.length > 9 ? " dense" : ""}`} role="group" aria-label={periods[0]?.isYear ? "Companies per year" : "Companies per batch"}>
      {periods.map((p, i) => {
        const picked = p.batches.some((b) => active.includes(b));
        return (
          <button
            key={p.id}
            type="button"
            className={`bar-col${active.length === 0 || picked ? "" : " off"}`}
            title={`${p.title}: ${number.format(counts[i]!)} ${counts[i] === 1 ? "company" : "companies"}`}
            aria-label={`${p.title}: ${number.format(counts[i]!)} ${counts[i] === 1 ? "company" : "companies"}`}
            aria-pressed={picked}
            onClick={() => onPick(p)}
          >
            <span className="bar-track">
              <span className="bar" style={{ height: `${(counts[i]! / max) * 100}%` }} />
            </span>
            <span className="bar-count">{counts[i]}</span>
            <span className="bar-label">{p.isYear ? p.id.slice(2) : p.id}</span>
          </button>
        );
      })}
    </div>
  );
}
