/**
 * A small in-memory cache for data that rarely changes. A value is kept for `ttlMs`; `clear()` is called after every write.
 * Two requests for the same key share one load. On a host with several instances each keeps its own copy, so another instance can
 * show old data until the time runs out.
 */
function createTtlCache(ttlMs, { now = () => Date.now() } = {}) {
  const entries = new Map();

  return {
    get(key, load) {
      const found = entries.get(key);
      if (found && now() - found.at < ttlMs) return found.value;
      const entry = { at: now(), value: Promise.resolve().then(load) };
      entries.set(key, entry);
      // A failed load is not kept.
      entry.value.catch(() => entries.get(key) === entry && entries.delete(key));
      return entry.value;
    },
    clear() {
      entries.clear();
    },
  };
}

module.exports = createTtlCache;
