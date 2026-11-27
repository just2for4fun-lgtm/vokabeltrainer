/* Dynamische Verteilung der Fälligkeiten (2.5.0, Entscheidung Frank 27.11.2026).

   Problem: Karten mit gleichem Intervall (z. B. alle als „sicher“ eingestuften
   mit 28 Tagen) werden am selben Tag fällig → Spitzen von hunderten Karten,
   danach wochenlang wenig.

   Lösung (Lastausgleich): Nur der Termin (due) wird innerhalb eines Fensters
   von ±15 % des Intervalls um den berechneten Tag verschoben, auf den Tag mit
   der geringsten bereits geplanten Last. Bei Gleichstand gewinnt der Tag, der
   dem berechneten am nächsten liegt (dann der frühere).
   - interval/peak/streak und alle Formeln bleiben unverändert (wie bei 2.2.0).
   - Nie früher als der nächste Kalendertag (2.2.0-Regel).
   - Intervalle unter MIN_INTERVAL_DAYS (3 T) werden nicht verschoben.
   - Kein Tageslimit (Frank: nur verteilen). */

export const SPREAD_FRACTION = 0.15;
export const MIN_INTERVAL_DAYS = 3;

/* Kalendertag-Schlüssel in Ortszeit, z. B. 20261127 */
export function dayKey(ms){
  const d = new Date(ms);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/* Gleiche Uhrzeit, aber `days` Kalendertage verschoben (sommerzeitfest). */
export function shiftDays(ms, days){
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function windowDays(interval){
  if (!(interval >= MIN_INTERVAL_DAYS)) return 0;
  return Math.max(1, Math.round(interval * SPREAD_FRACTION));
}

/* Liefert den verteilten Termin.
   due:       berechneter Termin (ms)
   interval:  Intervall in Tagen
   loadOf:    Funktion dayKey → Anzahl bereits geplanter Karten an diesem Tag
   earliest:  frühester erlaubter Zeitpunkt (Beginn des nächsten Tages) */
export function spreadDue(due, interval, loadOf, earliest){
  const w = windowDays(interval);
  if (w === 0) return due;
  const minKey = dayKey(earliest);
  let best = due, bestLoad = Infinity;
  for (let dist = 0; dist <= w; dist++){
    for (const k of dist === 0 ? [0] : [-dist, dist]){
      const t = shiftDays(due, k);
      if (dayKey(t) < minKey) continue;
      const load = loadOf(dayKey(t));
      if (load < bestLoad){ best = t; bestLoad = load; }
    }
  }
  // falls das ganze Fenster vor „morgen“ läge: unverändert lassen
  return bestLoad === Infinity ? due : best;
}
