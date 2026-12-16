import type { Company } from "../lib/types";
import { Logo } from "./Logo";

const SHOWN = 5;

export function TileLogos({ companies }: { companies: Company[] }) {
  const largest = companies
    .filter((c) => c.logo)
    .sort((a, b) => (b.teamSize ?? 0) - (a.teamSize ?? 0))
    .slice(0, SHOWN);
  return (
    <span className="logos">
      {largest.map((c) => (
        <Logo key={c.id} src={c.logo} name={c.name} size={20} />
      ))}
    </span>
  );
}
