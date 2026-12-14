/**
 * A tiny external store backed by localStorage, for use with
 * `useSyncExternalStore`. Values load lazily on the client; the server (and
 * the hydration pass) always sees `defaults`.
 */
export interface PersistedStore<T> {
  get(): T;
  set(next: T | ((previous: T) => T)): void;
  subscribe(listener: () => void): () => void;
  /** Writes a pending debounced value immediately. */
  flush(): void;
  readonly defaults: T;
}

export function createPersistedStore<T>(
  key: string,
  defaults: T,
  validate: (raw: unknown) => T,
  options: { debounceMs?: number } = {},
): PersistedStore<T> {
  let value = defaults;
  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const read = (raw: string | null): T => {
    if (raw === null) return defaults;
    try {
      return validate(JSON.parse(raw));
    } catch {
      return defaults;
    }
  };

  const load = () => {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try {
      value = read(window.localStorage.getItem(key));
    } catch {
      value = defaults;
    }
    // Keep several open tabs in step.
    window.addEventListener("storage", (event) => {
      if (event.key !== key) return;
      value = read(event.newValue);
      notify();
    });
  };

  const write = () => {
    timer = null;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or blocked: keep working in memory */
    }
  };

  return {
    defaults,
    get() {
      load();
      return value;
    },
    set(next) {
      load();
      const resolved = typeof next === "function" ? (next as (previous: T) => T)(value) : next;
      if (Object.is(resolved, value)) return;
      value = resolved;
      notify();
      if (typeof window === "undefined") return;
      if (options.debounceMs) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(write, options.debounceMs);
      } else {
        write();
      }
    },
    subscribe(listener) {
      load();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    flush() {
      if (timer) {
        clearTimeout(timer);
        write();
      }
    },
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
