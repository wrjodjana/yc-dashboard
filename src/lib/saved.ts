import { useCallback, useSyncExternalStore } from "react";

export const SAVED_KEY = "yc-groups:saved";

export type Saved = { companies: number[]; groups: string[]; industries: string[] };
export type SavedKind = keyof Saved;
export type SavedId<K extends SavedKind> = Saved[K][number];

export const EMPTY: Saved = { companies: [], groups: [], industries: [] };

type Backend = Pick<Storage, "getItem" | "setItem">;

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isCompanyId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

function unique<T>(values: unknown, keep: (v: unknown) => v is T): T[] {
  return Array.isArray(values) ? [...new Set(values.filter(keep))] : [];
}

export function parseSaved(raw: string | null): Saved {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null || (data as { v?: unknown }).v !== 1) return EMPTY;
    const d = data as Record<string, unknown>;
    return { companies: unique(d.companies, isCompanyId), groups: unique(d.groups, isId), industries: unique(d.industries, isId) };
  } catch {
    return EMPTY;
  }
}

export function serialise(saved: Saved): string {
  return JSON.stringify({ v: 1, ...saved });
}

export function isSaved<K extends SavedKind>(saved: Saved, kind: K, id: SavedId<K>): boolean {
  return (saved[kind] as SavedId<K>[]).includes(id);
}

export function toggled<K extends SavedKind>(saved: Saved, kind: K, id: SavedId<K>): Saved {
  const list = saved[kind] as SavedId<K>[];
  return { ...saved, [kind]: list.includes(id) ? list.filter((x) => x !== id) : [id, ...list] };
}

export function without(saved: Saved, drop: Partial<Saved>): Saved {
  const out = { ...saved };
  for (const kind of Object.keys(saved) as SavedKind[]) {
    const gone = new Set<unknown>(drop[kind] ?? []);
    if (gone.size) out[kind] = (saved[kind] as unknown[]).filter((x) => !gone.has(x)) as never;
  }
  return out;
}

export const SHARE_KEYS = { companies: "c", groups: "g", industries: "i" } as const satisfies Record<SavedKind, string>;

export function shareQuery(saved: Saved): string {
  return (Object.keys(SHARE_KEYS) as SavedKind[])
    .filter((kind) => saved[kind].length)
    .map((kind) => `${SHARE_KEYS[kind]}=${saved[kind].join(",")}`)
    .join("&");
}

export function readShare(params: URLSearchParams): Saved {
  const list = (kind: SavedKind) => (params.get(SHARE_KEYS[kind]) ?? "").split(",").filter(Boolean);
  return {
    companies: unique(list("companies").map(Number), isCompanyId),
    groups: unique(list("groups"), isId),
    industries: unique(list("industries"), isId),
  };
}

export function count(saved: Saved): number {
  return saved.companies.length + saved.groups.length + saved.industries.length;
}

export function merged(saved: Saved, extra: Saved): Saved {
  const add = <T,>(mine: T[], theirs: T[]) => [...theirs.filter((x) => !mine.includes(x)), ...mine];
  return { companies: add(saved.companies, extra.companies), groups: add(saved.groups, extra.groups), industries: add(saved.industries, extra.industries) };
}

export function createSavedStore(backend: () => Backend | null) {
  const listeners = new Set<() => void>();
  let raw: string | null | undefined;
  let snapshot = EMPTY;

  const read = (): string | null => {
    try {
      return backend()?.getItem(SAVED_KEY) ?? null;
    } catch {
      return null;
    }
  };

  const get = (): Saved => {
    const next = read();
    if (next !== raw) {
      raw = next;
      snapshot = parseSaved(next);
    }
    return snapshot;
  };

  const notify = () => listeners.forEach((l) => l());

  const set = (next: Saved) => {
    const text = serialise(next);
    try {
      backend()?.setItem(SAVED_KEY, text);
      raw = text;
    } catch {
      raw = read();
    }
    snapshot = next;
    notify();
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { get, set, subscribe, notify };
}

const store = createSavedStore(() => (typeof window === "undefined" ? null : window.localStorage));

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === SAVED_KEY || e.key === null) store.notify();
  });
}

export type SavedApi = {
  saved: Saved;
  toggle: <K extends SavedKind>(kind: K, id: SavedId<K>) => void;
  remove: (drop: Partial<Saved>) => void;
  add: (extra: Saved) => void;
};

export function useSaved(): SavedApi {
  const saved = useSyncExternalStore(store.subscribe, store.get, () => EMPTY);
  const toggle = useCallback(<K extends SavedKind>(kind: K, id: SavedId<K>) => store.set(toggled(store.get(), kind, id)), []);
  const remove = useCallback((drop: Partial<Saved>) => store.set(without(store.get(), drop)), []);
  const add = useCallback((extra: Saved) => store.set(merged(store.get(), extra)), []);
  return { saved, toggle, remove, add };
}
