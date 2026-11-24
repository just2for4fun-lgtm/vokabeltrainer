/* Dauerhafte Ablage selbst importierter Decks in IndexedDB.
   (localStorage wäre bei mehreren großen Decks zu knapp; Fortschritt und
   Einstellungen bleiben wie bisher in localStorage, siehe storage.js.)
   Fällt IndexedDB aus (z. B. sehr restriktiver Privatmodus), arbeitet das Modul
   nur im Arbeitsspeicher weiter und meldet das über isPersistent(). */

const DB_NAME = 'vokabeltrainer';
const DB_VERSION = 1;
const STORE = 'decks';

let dbPromise = null;
let memoryFallback = null;

function openDb(){
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) { reject(new Error('IndexedDB nicht verfügbar')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch(err => {
    console.warn('[deck-store] IndexedDB nicht nutzbar, nur Arbeitsspeicher:', err);
    memoryFallback = memoryFallback || new Map();
    return null;
  });
  return dbPromise;
}

function tx(db, mode, fn){
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const result = fn(store);
    t.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaktion abgebrochen'));
  });
}

export async function getAllUserDecks(){
  const db = await openDb();
  if (!db) return Array.from(memoryFallback.values());
  return (await tx(db, 'readonly', s => s.getAll())) || [];
}

export async function saveUserDeck(deck){
  const db = await openDb();
  if (!db) { memoryFallback.set(deck.id, deck); return; }
  await tx(db, 'readwrite', s => s.put(deck));
}

export async function deleteUserDeck(id){
  const db = await openDb();
  if (!db) { memoryFallback.delete(id); return; }
  await tx(db, 'readwrite', s => s.delete(id));
}

export async function replaceAllUserDecks(decks){
  const db = await openDb();
  if (!db) { memoryFallback = new Map(decks.map(d => [d.id, d])); return; }
  await tx(db, 'readwrite', s => { s.clear(); decks.forEach(d => s.put(d)); });
}

export async function isPersistent(){
  return !!(await openDb());
}
