/* Lern-Ansicht (Karteikarte oder Eingabe, beide Richtungen) und Fertig-Ansicht. */

import { $, escapeHtml, showView } from './dom.js';
import { evaluateAnswer } from '../core/answer-check.js';
import { sourceLabel } from '../data/deck-model.js';

function shuffle(arr){
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function createLearnView(catalog, { onExit }){
  let queue = [];
  let idx = 0;
  let correctCount = 0;
  let answered = false;      // wurde die aktuelle Karte im Eingabe-Modus schon geprüft?
  let autoVerdict = null;    // Ergebnis der automatischen Prüfung

  const S = () => catalog.settings;

  function start(){
    queue = shuffle(catalog.activeCards().filter(c => catalog.isDue(c)));
    idx = 0; correctCount = 0;
    if (queue.length === 0){ onExit(); return; }
    showView('lernen');
    renderCard();
  }

  function frontText(card){ return S().direction === 'l2d' ? card.latein : card.deutsch; }

  function renderCard(){
    if (idx >= queue.length){
      $('doneHeadline').textContent = 'Sitzung beendet';
      $('doneDetail').textContent = correctCount + ' von ' + queue.length + ' richtig';
      showView('done');
      return;
    }
    const card = queue[idx];
    const deck = catalog.deckById.get(card.group);
    answered = false; autoVerdict = null;

    $('learnProgressText').textContent = (idx + 1) + ' / ' + queue.length;
    $('learnScoreText').textContent = correctCount + ' richtig';
    $('learnSrc').textContent = sourceLabel(deck, card.cat);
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
    const card = queue[idx];
    if (!card) return;
    catalog.answer(card.id, correct);
    if (correct) correctCount++;
    idx++;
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
    const card = queue[idx];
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
    renderAnswer(queue[idx]);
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
