/* Wiederholungsalgorithmus – 1:1 aus der bisherigen App übernommen
   (Spezifikation Abschnitt 1.3, dort numerisch validiert). Bitte NICHT durch
   einen Standard-Algorithmus (SM-2/Anki) ersetzen.

   Eigenständiges Modul (kein Standard-SM-2):
   - schnelles, auch exponentielles Wachstum bei mehreren Treffern in Folge
   - drastischer Rückfall bei einem Fehler nach einem langen Intervall,
     aber der zuvor erreichte Höchststand (peak) bleibt als Erinnerung erhalten
   - während der Erholungsphase nach einem Fehler wächst das Intervall schneller
     als normal, bis es wieder beim alten peak angekommen ist
   - noch nicht gefestigte Vokabeln (kurzes Intervall) fallen bei einem Fehler
     enger und ohne besondere Erholungsphase zurück

   interval/peak in Tagen (Fließkomma erlaubt), due = Unix-Zeitstempel in ms.
   Fällig ist eine Vokabel ab dem lokalen Kalendertag ihres due-Zeitpunkts
   (siehe catalog.js, Entscheidung Frank 26.11.2026).

   Änderung 2.1.0 (Entscheidung Frank 26.11.2026), sonst unverändert:
   Ein weiterer Fehler WÄHREND der Erholungsphase löscht den Erholungsvorteil
   nicht mehr. Vorher fiel die Vokabel dann auf 0 Tage ohne Erholung zurück und
   wurde wie ein Neulerner behandelt (peak wurde nie wieder genutzt).
   Jetzt: Intervall wieder 1 Tag, Erholung bleibt aktiv, und der peak sinkt pro
   solchem Folgefehler maßvoll um 20 % (REPEAT_FAIL_PEAK_FACTOR), aber nie unter
   FAIL_THRESHOLD_DAYS (7 Tage). Begründung: Wer ein Wort direkt nach dem
   Rückfall erneut nicht weiß, kann es offenbar schlechter als der alte
   Höchststand vermuten lässt – die Erholung soll dann etwas tiefer enden,
   die lange Lerngeschichte aber nicht verloren gehen. */
/* Beginn des nächsten lokalen Kalendertags (0:00 Uhr Ortszeit) in ms.
   setHours(24) rechnet in Ortszeit und ist damit auch an Sommerzeit-Tagen
   (23 bzw. 25 Stunden) korrekt. */
export function startOfNextLocalDay(now = Date.now()){
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export const Algo = {
  MAX_INTERVAL_DAYS: 365,
  FAIL_THRESHOLD_DAYS: 7,   // ab hier gilt eine Vokabel als "langfristig gefestigt"
  RECOVER_TARGET_FRACTION: 0.95,
  REPEAT_FAIL_PEAK_FACTOR: 0.8,  // Folgefehler während der Erholung: peak × 0.8 (mind. 7 T)

  freshState(){
    return { interval: 0, peak: 0, streak: 0, recovering: false,
             due: Date.now(), state: 'new', totalReviews: 0, totalCorrect: 0 };
  },

  /* Einstufung der initialen Lernrunde setzt den Startpunkt direkt,
     statt bei 0 zu beginnen - das vorhandene Wissen fließt sofort ein. */
  seedFromAssessment(st, rating){
    if (rating === 'sure'){ st.interval = 28; st.peak = 28; st.streak = 1; }
    else if (rating === 'unsure'){ st.interval = 3; st.peak = 3; st.streak = 0; }
    else { st.interval = 0; st.peak = 0; st.streak = 0; }
    st.recovering = false;
    st.state = 'review';
    st.due = Date.now() + st.interval*86400000;
    return st;
  },

  growthFactor(streak){
    return Math.min(1.5 + 0.15*streak, 3.5);
  },
  recoveryGrowthFactor(streak){
    return Math.min(2.5 + 0.3*streak, 6);
  },

  applyAnswer(st, correct){
    st.totalReviews++;
    if (correct) st.totalCorrect++;

    if (correct){
      st.streak++;
      if (st.recovering){
        const factor = this.recoveryGrowthFactor(st.streak);
        let next = st.interval * factor;
        next = Math.min(next, st.peak);
        st.interval = next;
        if (st.interval >= st.peak*this.RECOVER_TARGET_FRACTION || st.streak >= 4){
          st.recovering = false;
        }
      } else {
        const factor = this.growthFactor(st.streak);
        st.interval = Math.min(Math.max(st.interval,0.5) * factor, this.MAX_INTERVAL_DAYS);
      }
      st.peak = Math.max(st.peak, st.interval);
      st.interval = Math.min(st.interval, this.MAX_INTERVAL_DAYS);
    } else {
      const wasRecovering = st.recovering;
      st.peak = Math.max(st.peak, st.interval);
      if (wasRecovering){
        // Folgefehler während der Erholung: peak maßvoll senken, Erholung bleibt
        st.peak = Math.max(this.FAIL_THRESHOLD_DAYS, st.peak * this.REPEAT_FAIL_PEAK_FACTOR);
      }
      if (st.interval >= this.FAIL_THRESHOLD_DAYS || wasRecovering || st.peak >= this.FAIL_THRESHOLD_DAYS){
        // (peak >= 7 ohne Erholung: alter Zustand aus Version < 2.1.0 nach Doppelfehler)
        // langfristig beherrschte Vokabel: drastischer, aber nicht vollstaendiger Rueckfall
        st.interval = 1;
        st.recovering = true;
      } else {
        // noch nicht gefestigt: engmaschiger, keine Erholungsphase noetig
        st.interval = 0;
        st.recovering = false;
      }
      st.streak = 0;
    }
    st.state = 'review';
    const now = Date.now();
    st.due = now + st.interval*86400000;
    if (correct){
      // Entscheidung Frank 26.11.2026 (2.2.0): eine richtig beantwortete Karte
      // kommt frühestens am nächsten Kalendertag wieder (betrifft nur den
      // Termin, nicht interval/peak – die Formeln bleiben unverändert).
      st.due = Math.max(st.due, startOfNextLocalDay(now));
    }
    return st;
  }
};
