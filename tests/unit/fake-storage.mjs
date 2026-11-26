/* Gefälschtes localStorage für Node-Tests: mit Größenlimit (Quota) und
   Fehler-Simulation. Länge wird wie im Browser in Zeichen (UTF-16) gezählt. */
export function installFakeStorage({ quota = Infinity } = {}){
  const mem = new Map();
  const fake = {
    quota,
    failNextWrites: 0,
    used(){ let n = 0; for (const [k, v] of mem) n += k.length + v.length; return n; },
    getItem(k){ return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v){
      v = String(v);
      if (this.failNextWrites > 0){ this.failNextWrites--; const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      const old = mem.has(k) ? k.length + mem.get(k).length : 0;
      if (this.used() - old + k.length + v.length > this.quota){ const e = new Error('quota'); e.name = 'QuotaExceededError'; e.code = 22; throw e; }
      mem.set(k, v);
    },
    removeItem(k){ mem.delete(k); },
    keys(){ return Array.from(mem.keys()); },
    clear(){ mem.clear(); }
  };
  globalThis.localStorage = fake;
  return fake;
}
