/* Tiny IndexedDB wrapper – everything stays on this iPad until you submit */
(function (g) {
  let dbp;
  function db() { return dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open("amcert", 1);
    r.onupgradeneeded = () => { const d = r.result; ["jobs", "photos", "clients", "kv"].forEach(s => d.objectStoreNames.contains(s) || d.createObjectStore(s)); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); }
  async function tx(store, mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store); const out = fn(s);
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out); t.onerror = () => rej(t.error); }); }
  const S = {
    get: (s, k) => tx(s, "readonly", st => st.get(k)),
    put: (s, k, v) => tx(s, "readwrite", st => st.put(v, k)),
    del: (s, k) => tx(s, "readwrite", st => st.delete(k)),
    all: async s => { const d = await db(); return new Promise((res, rej) => { const out = []; const t = d.transaction(s, "readonly"); const c = t.objectStore(s).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push(cur.value); cur.continue(); } else res(out); }; c.onerror = () => rej(c.error); }); },
  };
  g.Store = S;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})(window);
