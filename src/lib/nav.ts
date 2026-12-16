import { useCallback, useMemo } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { readFilters, writeFilters, type Filters } from "./filters";
import { SHARE_KEYS } from "./saved";
import type { Period } from "./years";

export function useFilters(): [Filters, (next: Partial<Filters>) => void] {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const update = useCallback(
    (next: Partial<Filters>) => setParams((p) => writeFilters(p, { ...readFilters(p), ...next }), { replace: true }),
    [setParams],
  );
  return [filters, update];
}

export function usePickPeriod(): (period: Period) => void {
  const [filters, update] = useFilters();
  return (p) => {
    if (p.isYear) return update({ years: { from: p.year, to: p.year }, batches: [] });
    const [batch] = p.batches;
    update({ batches: filters.batches.includes(batch!) ? filters.batches.filter((b) => b !== batch) : [...filters.batches, batch!] });
  };
}

export const periodQuery = (p: Period): Record<string, string | null> => (p.isYear ? { years: p.id, batch: null } : { batch: p.id });

export function useLinkTo(): (path: string, extra?: Record<string, string | null>) => string {
  const [params] = useSearchParams();
  return useCallback(
    (path, extra = {}) => {
      const next = new URLSearchParams(params);
      next.delete("company");
      for (const key of Object.values(SHARE_KEYS)) next.delete(key);
      for (const [k, v] of Object.entries(extra)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      const query = next.toString();
      return query ? `${path}?${query}` : path;
    },
    [params],
  );
}

export function useOpenCompany(): [string | null, (slug: string | null) => void] {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const open = useCallback(
    (slug: string | null) => {
      const next = new URLSearchParams(location.search);
      if (slug) next.set("company", slug);
      else next.delete("company");
      const query = next.toString();
      navigate({ pathname: location.pathname, search: query ? `?${query}` : "" }, { replace: true });
    },
    [location.pathname, location.search, navigate],
  );
  return [params.get("company"), open];
}

export function useCompare(): [number[], (id: number) => void, (ids: number[]) => void] {
  const [params, setParams] = useSearchParams();
  const ids = useMemo(
    () =>
      (params.get("cmp") ?? "")
        .split(",")
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
    [params],
  );
  const set = useCallback(
    (next: number[]) =>
      setParams(
        (p) => {
          const out = new URLSearchParams(p);
          if (next.length) out.set("cmp", next.slice(0, 4).join(","));
          else out.delete("cmp");
          return out;
        },
        { replace: true },
      ),
    [setParams],
  );
  const toggle = useCallback((id: number) => set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-4)), [ids, set]);
  return [ids, toggle, set];
}
