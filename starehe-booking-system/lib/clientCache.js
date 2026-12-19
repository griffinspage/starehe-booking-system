// lib/clientCache.js
// "Stale-while-revalidate" for page data in the browser.
//
// When a page is opened again, it shows the data it had last time straight
// away (peekCached) while fetchCached gets fresh data in the background and
// replaces it — usually within a second. Kept in memory only (never written
// to disk), and wiped on sign-out / sign-in so a shared computer never shows
// one person's data to the next.

const MAX_ENTRIES = 80;
const store = new Map(); // url → data

/** Data from the last successful load of url, or undefined. */
export function peekCached(url) {
  return store.get(url);
}

/**
 * fetch(url) with no HTTP caching; on success the JSON is remembered for
 * peekCached. Returns { res, data } so callers keep their error handling.
 */
export async function fetchCached(url) {
  const res = await fetch(url, { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    store.delete(url); // re-insert → most recently used last
    store.set(url, data);
    if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value);
  }
  return { res, data };
}

/** Forget everything (prefix omitted) or every url starting with prefix. */
export function clearClientCache(prefix) {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of [...store.keys()]) if (key.startsWith(prefix)) store.delete(key);
}
