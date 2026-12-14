type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const DEFAULT_TTL_MS = (() => {
  const raw = process.env.NEXT_PUBLIC_API_CACHE_TTL_SECONDS;
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed * 1000 : 30_000;
})();

const entries = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
let generation = 0;

function clone<T>(value: T): T {
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(value);
    } catch {
      return value;
    }
  }
  return value;
}

export function getCached<T>(key: string): T | undefined {
  const entry = entries.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    entries.delete(key);
    return undefined;
  }
  return clone(entry.value as T);
}

export function setCached<T>(key: string, value: T, ttlMs = DEFAULT_TTL_MS): void {
  if (ttlMs <= 0) return;
  entries.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function invalidateCached(key: string): void {
  entries.delete(key);
  inflight.delete(key);
  generation += 1;
}

export function invalidateApiCache(): void {
  entries.clear();
  inflight.clear();
  generation += 1;
}

export function cachedRequest<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = DEFAULT_TTL_MS,
): Promise<T> {
  const cached = getCached<T>(key);
  if (cached !== undefined) return Promise.resolve(cached);

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const startedAt = generation;
  let request: Promise<T>;
  request = loader()
    .then((value) => {
      if (generation === startedAt) {
        setCached(key, clone(value), ttlMs);
      }
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === request) {
        inflight.delete(key);
      }
    });

  inflight.set(key, request);
  return request;
}
