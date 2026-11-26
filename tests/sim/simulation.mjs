/* Simulation realer Lernverläufe mit simulierter Uhr.
   Aufruf: node tests/sim/simulation.mjs  (ändert keine App-Daten) */
const DAY = 86400000;
let NOW = Date.UTC(2026, 0, 5, 17, 0, 0);       // Montag 18:00 MEZ
const realNow = Date.now;
Date.now = () => NOW;
const mem = {};
globalThis.localStorage = { getItem:k=>k in mem?mem[k]:null, setItem:(k,v)=>{mem[k]=String(v);}, removeItem:k=>{delete mem[k];} };

const { Algo } = await import('../../js/core/algorithm.js');
const { Catalog } = await import('../../js/core/catalog.js');

const f = x => (Math.round(x*100)/100).toString();
function runSeq(label, st, answers){
  // wartet jeweils genau bis zur Fälligkeit, antwortet dann
  const t0 = NOW; const rows = [];
  for (const a of answers){
    NOW = Math.max(NOW, st.due);
    Algo.applyAnswer(st, a);
    rows.push({ tag: f((NOW - t0)/DAY), antwort: a?'richtig':'FALSCH', intervall: f(st.interval), peak: f(st.peak), streak: st.streak, erholung: st.recovering });
  }
  console.log('\n### ' + label); console.table(rows);
  return st;
}
// 1) Neulerner
runSeq('Neu -> 9x richtig', Algo.freshState(), Array(9).fill(true));
// 2) Neulerner bis ~60 Tage, dann Fehler, dann 4x richtig
{
  const st = Algo.freshState();
  runSeq('Neulerner bis >=60 T, Fehler, 4x richtig', st, [true,true,true,true,true,true,true,false,true,true,true,true,true]);
}
// 3) Seed sure / unsure / unknown, dann richtig
for (const r of ['sure','unsure','unknown']){
  const st = Algo.seedFromAssessment(Algo.freshState(), r);
  console.log('\nEinstufung', r, '-> faellig in', f((st.due-NOW)/DAY), 'Tagen, interval', st.interval);
  runSeq('Einstufung '+r+' -> 5x richtig', st, Array(5).fill(true));
}
// 4) doppelter Fehler nach langem Intervall
{
  const st = { ...Algo.freshState(), interval: 60, peak: 60, streak: 6, state:'review' };
  runSeq('60 T, Fehler, Fehler am naechsten Tag, dann 5x richtig', st, [false,false,true,true,true,true,true]);
}
{
  const st = { ...Algo.freshState(), interval: 60, peak: 60, streak: 6, state:'review' };
  runSeq('60 T, Fehler, richtig, Fehler, dann 5x richtig', st, [false,true,false,true,true,true,true,true]);
}
// 4b) Szenarien 2.1.0 (Folgefehler während der Erholung)
const L60 = () => ({ ...Algo.freshState(), interval: 60, peak: 60, streak: 6, state: 'review' });
runSeq('2.1.0: 60 T -> falsch -> 4x richtig', L60(), [false,true,true,true,true]);
runSeq('2.1.0: 60 T -> falsch -> falsch -> 4x richtig', L60(), [false,false,true,true,true,true]);
runSeq('2.1.0: 60 T -> (falsch, richtig) x2 -> 3x richtig', L60(), [false,true,false,true,true,true,true]);
function correctTo(st, target){ let n=0; while (st.interval < target && n<30){ Algo.applyAnswer(st,true); n++; } return n; }
console.log('\nRichtige bis >= 28 T: nach Fehler bei 60 T', correctTo(Algo.applyAnswer(L60(), false), 28),
  '| nach 2 Fehlern bei 60 T', correctTo(Algo.applyAnswer(Algo.applyAnswer(L60(), false), false), 28),
  '| Neulerner', correctTo(Algo.freshState(), 28));

// 5) Vergleich: Anzahl richtiger Antworten bis Intervall >= 60
function stepsTo(st, target){ let n=0; while (st.interval < target*0.95 && n<30){ Algo.applyAnswer(st,true); n++; } return n; }
console.log('\nRichtige bis >=57 T (95% von 60): Neulerner', stepsTo(Algo.freshState(),60),
  '| nach Fehler bei 60 T', stepsTo(Algo.applyAnswer({...Algo.freshState(),interval:60,peak:60,streak:6,state:'review'},false),60),
  '| nach Fehler bei 365 T', stepsTo(Algo.applyAnswer({...Algo.freshState(),interval:365,peak:365,streak:9,state:'review'},false),365), '(bis 347)');

// 6) Catalog: Einstufung -> Fälligkeit, auch nach "Neustart" (neuer Catalog aus localStorage)
{
  const deck = { id:'lektion', name:'L', catColumn:'Lektion', cards:[
    {id:'lektion:1:a',group:'lektion',cat:'1',latein:'a',deutsch:'x'},
    {id:'lektion:1:b',group:'lektion',cat:'1',latein:'b',deutsch:'y'},
    {id:'lektion:2:c',group:'lektion',cat:'2',latein:'c',deutsch:'z'}]};
  let cat = new Catalog(); cat.setDecks([deck]);
  console.log('\nKatalog Start:', cat.counts(cat.activeCards()));
  cat.assess('lektion:1:a','sure'); cat.assess('lektion:1:b','unsure'); cat.assess('lektion:2:c','unknown');
  console.log('nach Einstufung:', cat.counts(cat.activeCards()));
  cat = new Catalog(); cat.setDecks([deck]);   // Neustart
  for (const d of [0,2.99,3,27.99,28]){
    console.log(' +'+d+' T nach Neustart (Fälligkeit = ganzer lokaler Kalendertag):', cat.counts(cat.activeCards(), NOW + d*DAY));
  }
  cat.toggleCat('lektion','2'); console.log('Lektion 2 abgewaehlt:', cat.counts(cat.activeCards()));
  cat = new Catalog(); cat.setDecks([deck]); console.log('nach Neustart, L2 noch aus?', !cat.isActive('lektion','2'));
  cat.toggleCat('lektion','2'); console.log('wieder an:', cat.counts(cat.activeCards()));
  // Deck ersetzen (CSV-Import mit gleicher ID, ein Wort ergänzt)
  const deck2 = { ...deck, cards:[...deck.cards, {id:'lektion:3:d',group:'lektion',cat:'3',latein:'d',deutsch:'w'}] };
  cat.setDecks([deck2]); console.log('nach Deck-Ersetzen:', cat.counts(cat.activeCards()), 'L3 aktiv:', cat.isActive('lektion','3'));
}
Date.now = realNow;
