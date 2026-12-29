/** Tiny IndexedDB key-value cache for engine results. Falls back to memory when storage is blocked. */
const DB = 'rooq';
const STORE = 'evals';
const mem = new Map<string, unknown>();
let dbp: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbp;
}

export async function getMany<T>(keys: string[]): Promise<(T | undefined)[]> {
  const out: (T | undefined)[] = keys.map((k) => mem.get(k) as T | undefined);
  const missing = keys.map((k, i) => (out[i] === undefined ? i : -1)).filter((i) => i >= 0);
  if (!missing.length) return out;
  const d = await db();
  if (!d) return out;
  await new Promise<void>((resolve) => {
    try {
      const tx = d.transaction(STORE, 'readonly');
      const st = tx.objectStore(STORE);
      for (const i of missing) {
        const r = st.get(keys[i]);
        r.onsuccess = () => { if (r.result !== undefined) { out[i] = r.result as T; mem.set(keys[i], r.result); } };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  return out;
}

export async function put(key: string, value: unknown): Promise<void> {
  mem.set(key, value);
  const d = await db();
  if (!d) return;
  try {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
  } catch { /* quota or blocked */ }
}

/** 53-bit FNV-style hash, base 36. */
export function hash(s: string): string {
  let h1 = 0xdeadbeef ^ s.length, h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
