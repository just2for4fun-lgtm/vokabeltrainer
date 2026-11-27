/* Lern-Ansicht (Karteikarte oder Eingabe, beide Richtungen) und Fertig-Ansicht.

   Wiederholung falscher Karten (2.1.0, Entscheidung Frank 26.11.2026):
   Eine falsch beantwortete Karte kommt am Ende derselben Runde noch einmal dran,
   bis sie einmal richtig ist, höchstens MAX_EXTRA_PASSES-mal. Für den Algorithmus
   zählt NUR die erste Antwort der Runde (sofort gespeichert); Wiederholungen
   werden nur in der Historie vermerkt und ändern Intervall/Fälligkeit nicht.
   Die Rundenlogik steckt in core/session.js (ohne DOM, testbar). */

import { $, escapeHtml, showView } from './dom.js';
import { evaluateAnswer } from '../core/answer-check.js';
import { sourceLabel } from '../data/deck-model.js';
import { createSession } from '../core/session.js';

function shuffle(arr){
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function createLearnView(catalog, { onExit, onRoundDone = () => {} }){
  let session = null;
  let answered = false;      // wurde die aktuelle Karte im Eingabe-Modus schon geprüft?
  let autoVerdict = null;    // Ergebnis der automatischen Prüfung

  const S = () => catalog.settings;

  function start(){
    const cards = shuffle(catalog.activeCards().filter(c => catalog.isDue(c)));
    if (cards.length === 0){ onExit(); return; }
    session = createSession(catalog, cards, () => ({ mode: S().mode, direction: S().direction }));
    showView('lernen');
    renderCard();
  }

  function frontText(card){ return S().direction === 'l2d' ? card.latein : card.deutsch; }

  function renderCard(){
    if (session.done){
      $('doneHeadline').textContent = 'Sitzung beendet';
      $('doneDetail').textContent = session.correctFirst + ' von ' + session.firstCount + ' richtig'
        + (session.repeats ? ' · ' + session.repeats + ' Wiederholung' + (session.repeats > 1 ? 'en' : '') : '');
      showView('done');
      onRoundDone();
      return;
    }
    const item = session.current;
    const card = item.card;
    const deck = catalog.deckById.get(card.group);
    answered = false; autoVerdict = null;

    $('learnProgressText').textContent = (session.position + 1) + ' / ' + session.length;
    $('learnScoreText').textContent = session.correctFirst + ' richtig';
    $('learnSrc').textContent = sourceLabel(deck, card.cat) + (item.pass > 0 ? ' · Wiederholung' : '');
    const front = frontText(card);
    $('learnPrompt').textContent = front;
    $('learnCard').classList.toggle('long', front.length > 28);
    $('learnAnswer').hidden = true;
    $('learnInput').value = '';
    $('learnInput').readOnly = false;
    $('learnVerdict').replaceChildren();

    const flip = S().mode === 'flip';
    $('learnCard').style.cursor = flip ? 'pointer' : 'default';
    $('learnTapNote').hidden = !flip;
    $('learnInputArea').hidden = flip;
    $('flipButtons').hidden = true;
    $('inputNextRow').hidden = true;

    if (flip) $('learnInput').blur();
    else setTimeout(() => $('learnInput').focus(), 50);
  }

  function renderAnswer(card){
    $('learnAnswer').hidden = false;
    $('learnAnswerMain').textContent = S().direction === 'l2d' ? card.deutsch : card.latein;
    const meta = [];
    if (S().direction === 'd2l') meta.push('<b>Deutsch:</b> ' + escapeHtml(card.deutsch));
    if (card.formen) meta.push('<b>Formen:</b> ' + escapeHtml(card.formen));
    if (card.gebrauch) meta.push('<b>Gebrauch:</b> ' + escapeHtml(card.gebrauch));
    if (card.hinweis) meta.push('<b>Hinweis:</b> ' + escapeHtml(card.hinweis));
    $('learnAnswerMeta').innerHTML = meta.join(' &nbsp;·&nbsp; ');
  }

  function finish(correct){
    if (!session || !session.current) return;
    session.answer(correct);   // speichert sofort (Fehler meldet storage.js an die App)
    renderCard();
  }

  function setVerdict(ok, typo){
    const v = document.createElement('div');
    v.className = 'verdict ' + (ok ? 'correct' : 'wrong');
    v.textContent = ok ? (typo ? 'Richtig (kleiner Tippfehler)' : 'Richtig') : 'Nicht erkannt als richtig';
    $('learnVerdict').replaceChildren(v);
  }

  function check(){
    if (answered) { finish(autoVerdict); return; }
    const card = session && session.current && session.current.card;
    if (!card) return;
    const res = evaluateAnswer(card, S().direction, $('learnInput').value);
    autoVerdict = res.correct;
    answered = true;
    renderAnswer(card);
    setVerdict(res.correct, res.typo);
    // Tastatur bleibt offen: ein zweites Enter geht direkt weiter
    $('learnInput').readOnly = true;
    $('inputNextRow').hidden = false;
  }

  // Karteikarte: Tippen deckt auf
  $('learnCard').addEventListener('click', () => {
    if (S().mode !== 'flip' || !$('learnAnswer').hidden) return;
    renderAnswer(session.current.card);
    $('learnTapNote').hidden = true;
    $('flipButtons').hidden = false;
  });
  $('btnWrong').addEventListener('click', () => finish(false));
  $('btnRight').addEventListener('click', () => finish(true));

  // Eingabe: Enter/„Prüfen“ prüft, zweites Enter geht weiter
  $('learnInputArea').addEventListener('submit', e => { e.preventDefault(); check(); });
  $('btnNext').addEventListener('click', () => finish(autoVerdict));
  $('btnOverride').addEventListener('click', () => {
    // wie bisher: Bewertung umkehren und direkt weiter
    finish(!autoVerdict);
  });

  $('btnLearnAbort').addEventListener('click', onExit);
  $('btnDoneBack').addEventListener('click', onExit);

  return { start };
}
