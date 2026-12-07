// Point d'entrée : navigation entre les pages et gestion des actions.
import { GAMES } from './games/index.js';
import { commonActions } from './games/common.js';
import * as partie from './pages/partie.js';
import * as resultats from './pages/results.js';
import * as joueurs from './pages/players.js';

const PAGES = { partie, resultats, joueurs };
const ACTIONS = Object.assign({}, commonActions, partie.actions, resultats.actions, joueurs.actions, ...Object.values(GAMES).map((g) => g.actions));

const main = document.getElementById('app');

const currentRoute = () => {
  const r = location.hash.replace(/^#\/?/, '').split('/')[0];
  return PAGES[r] ? r : 'partie';
};

// Garde le focus sur le même bouton après un rafraîchissement (confort clavier / lecteur d'écran).
function focusSignature(el) {
  if (!el || !main.contains(el) || !el.dataset) return null;
  const parts = Object.entries(el.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${CSS.escape(v)}"]`);
  if (el.id) parts.unshift('#' + CSS.escape(el.id));
  return parts.length ? el.tagName.toLowerCase() + parts.join('') : null;
}

export function render() {
  const sig = focusSignature(document.activeElement);
  const route = currentRoute();
  const page = PAGES[route];
  main.innerHTML = page.render();
  document.body.dataset.theme = page.theme ? page.theme() : 'default';
  document.querySelectorAll('.tabbar a').forEach((a) => {
    if (a.dataset.tab === route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (sig) {
    const el = main.querySelector(sig);
    if (el && !el.disabled) el.focus({ preventScroll: true });
  }
}

// Mise à jour légère pendant la saisie au clavier (sans perdre le focus du champ).
function refresh() {
  const tmp = document.createElement('div');
  tmp.innerHTML = PAGES[currentRoute()].render();
  tmp.querySelectorAll('[data-out]').forEach((node) => {
    const target = main.querySelector(`[data-out="${node.dataset.out}"]`);
    if (target) {
      target.innerHTML = node.innerHTML;
      target.className = node.className;
    }
  });
}

const ctx = { render, refresh };
let busy = false;

async function run(fn, el) {
  if (busy) return;
  busy = true;
  try {
    const res = await fn(el, ctx);
    if (res !== false) render();
  } catch (err) {
    console.error(err);
    alert('Oups, une erreur : ' + err.message);
  } finally {
    busy = false;
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !main.contains(el)) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  run(fn, el);
});

main.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  const fn = el && ACTIONS[el.dataset.input];
  if (!fn) return;
  fn(el, ctx);
  refresh();
});

main.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  const fn = el && ACTIONS[el.dataset.change];
  if (fn) run(fn, el);
});

main.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-form]');
  const fn = form && ACTIONS[form.dataset.form];
  if (!fn) return;
  e.preventDefault();
  const key = form.dataset.form;
  await run(fn, form);
  main.querySelector(`form[data-form="${key}"] input`)?.focus();
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}));
}
