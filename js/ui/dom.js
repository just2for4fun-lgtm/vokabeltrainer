/* Kleine DOM-Hilfen, die alle Ansichten gemeinsam nutzen. */

export const $ = id => document.getElementById(id);

export function escapeHtml(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

export function h(tag, attrs = {}, ...children){
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)){
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()){
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

let toastTimer = null;
export function toast(msg, ms = 2800){
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

/* ---------- Ansichten & Zurück-Taste ----------
   Beim Wechsel von der Übersicht in eine andere Ansicht wird ein History-Eintrag
   angelegt. So führt die Zurück-Taste/-Geste (Android, installierte App) zur
   Übersicht zurück, statt die App zu schließen. */
const VIEWS = ['loading', 'start', 'einstufung', 'lernen', 'done', 'import'];
let current = 'loading';
let pushed = false;
let suppressPop = false;
let onBackHandler = null;

export function currentView(){ return current; }

export function showView(name){
  VIEWS.forEach(v => { $('view-' + v).hidden = (v !== name); });
  if (name !== 'start' && name !== 'loading' && !pushed){
    history.pushState({ vt: name }, '');
    pushed = true;
  }
  if (name === 'start' && pushed){
    pushed = false;
    suppressPop = true;
    history.back();
  }
  current = name;
  window.scrollTo(0, 0);
}

/* handler() wird aufgerufen, wenn der Nutzer die Zurück-Taste benutzt. */
export function onBack(handler){ onBackHandler = handler; }

window.addEventListener('popstate', () => {
  if (suppressPop){ suppressPop = false; return; }
  if (pushed){ pushed = false; if (onBackHandler) onBackHandler(current); }
});

/* Datei als Download anbieten bzw. über das Teilen-Menü (iOS-App-Modus). */
export async function offerFile(filename, text, mime = 'application/json'){
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(display-mode: standalone)').matches){
      await navigator.share({ files: [file], title: filename });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* Fragt per <input type=file> eine Datei ab und liefert ihren Inhalt (ArrayBuffer). */
export function readFileInput(input){
  return new Promise(resolve => {
    input.value = '';
    input.onchange = async () => {
      const f = input.files && input.files[0];
      if (!f) { resolve(null); return; }
      resolve({ name: f.name, buffer: await f.arrayBuffer() });
    };
    input.click();
  });
}
