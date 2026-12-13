import { useSyncExternalStore } from "react";

type Backend = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type LocalStore<T> = {
  get: () => T;
  set: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createLocalStore<T>(key: string, empty: T, parse: (raw: string) => T | null, backend: () => Backend | null = defaultBackend): LocalStore<T> {
  const listeners = new Set<() => void>();
  let raw: string | null | undefined;
  let snapshot = empty;

  const read = (): string | null => {
    try {
      return backend()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };

  const get = (): T => {
    const next = read();
    if (next !== raw) {
      raw = next;
      snapshot = next === null ? empty : (safeParse(parse, next) ?? empty);
    }
    return snapshot;
  };

  const set = (next: T) => {
    const text = next === empty ? null : JSON.stringify(next);
    try {
      if (text === null) backend()?.removeItem(key);
      else backend()?.setItem(key, text);
      raw = text;
    } catch {
      raw = read();
    }
    snapshot = next;
    listeners.forEach((l) => l());
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => (e.key === key || e.key === null) && listener();
    if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
    };
  };

  return { get, set, subscribe };
}

function safeParse<T>(parse: (raw: string) => T | null, raw: string): T | null {
  try {
    return parse(raw);
  } catch {
    return null;
  }
}

function defaultBackend(): Backend | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

export function useLocalStore<T>(store: LocalStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
