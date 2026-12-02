interface CacheEntry<T> {
  value: T;
  at: number;
  expiresAt: number;
}

const MAX_ENTRIES = 400;
const store = new Map<string, CacheEntry<unknown>>();

function prune(now = Date.now()): void {
  for (const [key, entry] of store) {
    if (entry.expiresAt <= now) store.delete(key);
  }
  while (store.size > MAX_ENTRIES) {
    const first = store.keys().next().value;
    if (first === undefined) break;
    store.delete(first);
  }
}

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  staleOnError = true,
): Promise<T> {
  const now = Date.now();
  const entry = store.get(key) as CacheEntry<T> | undefined;
  if (entry && entry.expiresAt > now) return entry.value;
  try {
    const value = await loader();
    store.set(key, { value, at: now, expiresAt: now + ttlMs });
    prune(now);
    return value;
  } catch (error) {
    if (staleOnError && entry) return entry.value;
    throw error;
  }
}

export function clearWenku8Cache(): void {
  store.clear();
}
