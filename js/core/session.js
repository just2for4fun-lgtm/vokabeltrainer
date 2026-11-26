/* Lernrunde ohne DOM: Reihenfolge, Wiederholung falsch beantworteter Karten,
   Zählung. Für den Algorithmus zählt nur die erste Antwort je Karte und Runde
   (catalog.answer, sofort gespeichert); Wiederholungen nur in der Historie
   (catalog.recordRepeat). Eine falsche Karte kommt am Ende der Runde erneut,
   bis sie einmal richtig ist, höchstens MAX_EXTRA_PASSES-mal. */

export const MAX_EXTRA_PASSES = 2;

/* Rundenlogik ohne DOM. cards = fällige Karten (bereits gemischt). */
export function createSession(catalog, cards, ctx = () => ({})){
  const queue = cards.map(card => ({ card, pass: 0 }));
  const firstCount = queue.length;
  let idx = 0, correctFirst = 0, repeats = 0;
  return {
    get current(){ return queue[idx] || null; },
    get position(){ return idx; },
    get length(){ return queue.length; },
    get firstCount(){ return firstCount; },
    get correctFirst(){ return correctFirst; },
    get repeats(){ return repeats; },
    get done(){ return idx >= queue.length; },
    /* Antwort auf die aktuelle Karte; liefert false, wenn das Speichern fehlschlug. */
    answer(correct){
      const item = queue[idx];
      if (!item) return true;
      let saved;
      if (item.pass === 0){
        saved = catalog.answer(item.card.id, correct, ctx());
        if (correct) correctFirst++;
      } else {
        repeats++;
        saved = catalog.recordRepeat(item.card.id, correct, ctx());
      }
      if (!correct && item.pass < MAX_EXTRA_PASSES) queue.push({ card: item.card, pass: item.pass + 1 });
      idx++;
      return saved !== false;
    }
  };
}
