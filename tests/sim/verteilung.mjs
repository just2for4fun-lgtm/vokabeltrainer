/* Tageslast vorher/nachher (2.5.0). Aufruf: node tests/sim/verteilung.mjs
   300 Karten eingestuft (120 sicher, 90 unsicher, 90 unbekannt), danach
   90 Tage lang jeden Abend alle fälligen Karten, 85 % richtig. */
process.env.TZ = 'Europe/Berlin';
const DAY = 86400000;
let NOW = new Date(2026, 10, 27, 18).getTime();
Date.now = () => NOW;
const mem = {};
globalThis.localStorage = { getItem:k=>k in mem?mem[k]:null, setItem:(k,v)=>{mem[k]=String(v);}, removeItem:k=>{delete mem[k];} };
const { Catalog } = await import('../../js/core/catalog.js');

function run(spread){
  for (const k of Object.keys(mem)) delete mem[k];
  NOW = new Date(2026, 10, 27, 18).getTime();
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const c = new Catalog();
  const cards = Array.from({ length: 300 }, (_, i) => ({ id: 'd:' + i, group: 'd', cat: '1', latein: 'w', deutsch: 'x' }));
  c.setDecks([{ id: 'd', name: 'D', cards }]);
  if (!spread) c.spread = () => {};
  cards.forEach((k, i) => c.assess(k.id, i < 120 ? 'sure' : i < 210 ? 'unsure' : 'unknown'));
  const load = [];
  for (let day = 0; day < 90; day++){
    const due = cards.filter(k => c.isDue(k));
    load.push(due.length);
    for (const k of due) c.answer(k.id, rnd() < 0.85);
    NOW += DAY;
  }
  return load;
}
const a = run(false), b = run(true);
const stat = l => { const s = l.slice(7); const m = s.reduce((x, y) => x + y, 0) / s.length;
  return { max: Math.max(...s), mittel: +m.toFixed(1), streuung: +Math.sqrt(s.reduce((x, y) => x + (y - m) ** 2, 0) / s.length).toFixed(1) }; };
console.log('Tag    ' + a.map((_, i) => String(i).padStart(3)).join(''));
console.log('vorher ' + a.map(x => String(x).padStart(3)).join(''));
console.log('nachher' + b.map(x => String(x).padStart(3)).join(''));
console.log('ab Tag 7 – vorher:', stat(a), ' nachher:', stat(b));
