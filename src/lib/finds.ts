import { useSyncExternalStore } from "react";

/** What the visitor has found under water so far, for as long as the tab is open. */
const KEY = "portfolio-finds";
const nothing: ReadonlySet<string> = new Set();

let found: ReadonlySet<string> | null = null;
const listeners = new Set<() => void>();

function read() {
  if (found) return found;
  try {
    found = new Set(JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as string[]);
  } catch {
    // No storage, or somebody else's entry in it: start from nothing.
    found = nothing;
  }
  return found;
}

export const finds = {
  has: (id: string) => read().has(id),
  add(...ids: string[]) {
    const before = read();
    if (ids.every((id) => before.has(id))) return;
    found = new Set([...before, ...ids]);
    try {
      sessionStorage.setItem(KEY, JSON.stringify([...found]));
    } catch {
      // It will have to be found again next time.
    }
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export const useFinds = () => useSyncExternalStore(finds.subscribe, read, () => nothing);
