import type { BatchCode, Company } from "../lib/types";
import { useIndex } from "../lib/data";
import { batchName } from "../lib/labels";

type Props = {
  batches: BatchCode[];
  companies: Company[];
  active?: BatchCode[];
  onToggle?: (batch: BatchCode) => void;
};

export function BatchBars({ batches, companies, active = [], onToggle }: Props) {
  const { upcoming } = useIndex().dataset;
  const counts = batches.map((b) => companies.filter((c) => c.batch === b).length);
  const max = Math.max(1, ...counts);
  return (
    <div className="batch-bars" role="list" aria-label="Companies per batch">
      {batches.map((b, i) => {
        const on = active.length === 0 || active.includes(b);
        const bar = (
          <>
            <span className="bar-track">
              <span className="bar" style={{ height: `${(counts[i]! / max) * 100}%` }} />
            </span>
            <span className="bar-count">{counts[i]}</span>
            <span className="bar-label">{b}</span>
          </>
        );
        const title = `${batchName(b)}: ${counts[i]} ${counts[i] === 1 ? "company" : "companies"}${b === upcoming ? " so far, YC is still adding companies" : ""}`;
        return onToggle ? (
          <button key={b} type="button" role="listitem" className={`bar-col${on ? "" : " off"}`} title={title} aria-pressed={active.includes(b)} onClick={() => onToggle(b)}>
            {bar}
          </button>
        ) : (
          <span key={b} role="listitem" className={`bar-col${on ? "" : " off"}`} title={title}>
            {bar}
          </span>
        );
      })}
    </div>
  );
}
