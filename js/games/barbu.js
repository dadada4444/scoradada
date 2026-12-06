// Le Barbu (règles de la maison) – 6 manches, le plus petit score gagne.
import { data, save } from '../store.js';
import { esc, stepper, bump, confirmBox, alertBox } from '../ui.js';
import { dealerIdx, seatOrder, scoreboard, finishGame, announceDealer } from './common.js';

export const DECK = 52;

export const ROUNDS = [
  { name: 'Les plis', icon: '🂠', kind: 'count', unit: 'pli', per: 5, total: (n) => Math.floor(DECK / n), help: '5 points par pli remporté' },
  { name: 'Les cœurs', icon: '♥️', kind: 'count', unit: 'cœur', per: 5, total: () => 13, help: '5 points par carte de cœur' },
  { name: 'Les têtes', icon: '🤴', kind: 'count', unit: 'tête', per: 10, total: () => 12, help: '10 points par valet, dame ou roi' },
  { name: 'Les dames', icon: '👸', kind: 'count', unit: 'dame', per: 20, total: () => 4, help: '20 points par dame' },
  { name: 'Le roi de cœur', icon: '👑', kind: 'king', per: 50, help: '50 points pour celui qui le ramasse' },
  { name: 'Manche libre', icon: '✍️', kind: 'free', help: 'Saisis le score calculé de chaque joueur' },
];

/** Nombre de cartes écartées (non distribuées) quand 52 n'est pas divisible par le nombre de joueurs */
export const excludedCards = (n) => DECK % n;

/** Total attendu pour une manche « à compter » (k = 0..3) */
export function expected(k, n, discard = 0) {
  const R = ROUNDS[k];
  return k === 0 ? R.total(n) : R.total(n) - discard;
}

export function points(st, k, i) {
  const R = ROUNDS[k];
  if (R.kind === 'count') return st.vals[k][i] * R.per;
  if (R.kind === 'king') return st.king === i ? R.per : 0;
  return Math.trunc(Number(st.free[i])) || 0;
}

export function totals(cur) {
  return cur.players.map((_, i) => ROUNDS.reduce((s, _r, k) => s + points(cur.state, k, i), 0));
}

function table(cur) {
  const upto = cur.state.reached;
  return {
    rows: ROUNDS.slice(0, upto + 1).map((R, k) => ({ label: `${k + 1}. ${R.name}`, values: cur.players.map((_, i) => points(cur.state, k, i)) })),
    totals: totals(cur),
  };
}

function announce(cur) {
  const k = cur.state.round;
  const R = ROUNDS[k];
  return announceDealer(cur, k + 1, `Manche ${k + 1} / 6 — ${R.name}`, R.help, k === 0 && cur.state.reached === 0);
}

function render(cur) {
  const st = cur.state;
  const k = st.round;
  const R = ROUNDS[k];
  const n = cur.players.length;
  const names = cur.players.map((p) => p.name);
  const dealer = dealerIdx(cur, k + 1);
  const first = (dealer + 1) % n;
  const order = seatOrder(n, first);
  const ex = excludedCards(n);

  const dots = ROUNDS.map(
    (x, j) =>
      `<button type="button" class="round-dot ${j === k ? 'cur' : j <= st.reached ? 'done' : ''}" data-act="bb-goto" data-k="${j}" ${j > st.reached ? 'disabled' : ''} aria-label="Manche ${j + 1} : ${x.name}">${j + 1}</button>`,
  ).join('');

  const head = `<section class="panel game-head">
    <div class="game-title"><span class="emoji" aria-hidden="true">${R.icon}</span>
      <div><h2>Barbu — ${esc(R.name)}</h2><p class="muted">Manche <strong>${k + 1}</strong> / 6 · ${esc(R.help)}</p></div>
    </div>
    <div class="round-dots">${dots}</div>
    <p class="dealer">🃏 Donneur : <strong>${esc(names[dealer])}</strong>${ex ? ` · ${ex} carte${ex > 1 ? 's' : ''} écartée${ex > 1 ? 's' : ''}` : ''}</p>
  </section>`;

  let body = '';
  if (R.kind === 'count') {
    const exp = expected(k, n, st.discard[k]);
    const sum = st.vals[k].reduce((a, b) => a + b, 0);
    const ok = sum === exp;
    body = `<ul class="rows">${order
      .map(
        (i) => `<li class="row-item">
          <span class="pname">${esc(names[i])}</span>
          ${stepper({ act: 'bb-val', value: st.vals[k][i], max: R.total(n), label: `${R.unit}s de ${names[i]}`, attrs: `data-i="${i}"`, cls: ok ? '' : 'bad' })}
          <span class="pts">${points(st, k, i)} pts</span>
        </li>`,
      )
      .join('')}</ul>
      ${
        k > 0 && ex > 0
          ? `<div class="discard">
              <p>🂠 À ${n} joueurs, <strong>${ex} carte${ex > 1 ? 's sont écartées' : ' est écartée'}</strong>. Retourne-les à la fin de la manche : combien de <strong>${R.unit}s</strong> y a-t-il dedans ?</p>
              <div class="row-item"><span>Dans les cartes écartées</span>
                ${stepper({ act: 'bb-discard', value: st.discard[k], max: Math.min(ex, R.total(n)), label: `${R.unit}s dans les cartes écartées` })}
              </div>
            </div>`
          : ''
      }
      <p class="check ${ok ? 'ok' : 'bad'}">${ok ? '✅' : '❌'} Total : <strong>${sum}</strong> / ${exp} ${R.unit}s${
        k > 0 && st.discard[k] ? ` (${R.total(n)} − ${st.discard[k]} écarté${st.discard[k] > 1 ? 's' : ''})` : ''
      }</p>`;
  } else if (R.kind === 'king') {
    body = `<p>Qui a ramassé le <strong>roi de cœur</strong> ?</p>
      <div class="choice-grid">${order
        .map((i) => `<button type="button" class="choice" aria-pressed="${st.king === i}" data-act="bb-king" data-i="${i}">${esc(names[i])}</button>`)
        .join('')}
        ${ex > 0 ? `<button type="button" class="choice" aria-pressed="${st.king === -1}" data-act="bb-king" data-i="-1">🂠 Personne (écarté)</button>` : ''}
      </div>`;
  } else {
    body = `<ul class="rows">${order
      .map(
        (i) => `<li class="row-item">
          <label class="pname" for="bbf${i}">${esc(names[i])}</label>
          <div class="num-input">
            <button type="button" class="icon-btn" data-act="bb-neg" data-i="${i}" aria-label="Changer le signe du score de ${esc(names[i])}">±</button>
            <input id="bbf${i}" type="number" inputmode="numeric" step="1" placeholder="0" data-input="bb-free" data-i="${i}" value="${esc(st.free[i])}">
          </div>
        </li>`,
      )
      .join('')}</ul>`;
  }

  const panel = `<section class="panel">
    ${body}
    <button type="button" class="btn primary block" data-act="bb-next">${k < 5 ? 'Manche suivante →' : '🏁 Terminer la partie'}</button>
    ${k > 0 ? '<button type="button" class="btn ghost block" data-act="bb-prev">← Manche précédente</button>' : ''}
  </section>`;

  return head + panel + scoreboard(cur, totals(cur), 'min', table(cur));
}

const st = () => data.current.state;

const actions = {
  'bb-val'(el) {
    const s = st();
    const i = Number(el.dataset.i);
    const n = data.current.players.length;
    s.vals[s.round][i] = bump(el, s.vals[s.round][i], 0, ROUNDS[s.round].total(n));
    save();
  },
  'bb-discard'(el) {
    const s = st();
    const n = data.current.players.length;
    s.discard[s.round] = bump(el, s.discard[s.round], 0, Math.min(excludedCards(n), ROUNDS[s.round].total(n)));
    save();
  },
  'bb-king'(el) {
    st().king = Number(el.dataset.i);
    save();
  },
  'bb-neg'(el) {
    const s = st();
    const i = Number(el.dataset.i);
    const v = Number(s.free[i]) || 0;
    s.free[i] = v ? String(-v) : '';
    save();
  },
  'bb-free'(el) {
    st().free[Number(el.dataset.i)] = el.value;
    save();
  },
  'bb-goto'(el) {
    const s = st();
    const k = Number(el.dataset.k);
    if (k <= s.reached) s.round = k;
    save();
  },
  'bb-prev'() {
    const s = st();
    if (s.round > 0) s.round -= 1;
    save();
  },
  async 'bb-next'(el, ctx) {
    const cur = data.current;
    const s = cur.state;
    const k = s.round;
    const R = ROUNDS[k];
    const n = cur.players.length;

    if (R.kind === 'count') {
      const sum = s.vals[k].reduce((a, b) => a + b, 0);
      const exp = expected(k, n, s.discard[k]);
      if (sum !== exp && !(await confirmBox(`Le total est de <strong>${sum}</strong> ${R.unit}s au lieu de ${exp}. Continuer quand même ?`, { ok: 'Continuer' }))) return;
    } else if (R.kind === 'king' && s.king === null) {
      await alertBox('Indique qui a ramassé le roi de cœur.');
      return;
    } else if (R.kind === 'free') {
      if (s.free.some((v) => v === '' || v == null) && !(await confirmBox('Certains scores sont vides (ils compteront 0). Continuer ?', { ok: 'Continuer' }))) return;
    }

    if (k === ROUNDS.length - 1) {
      if (!(await confirmBox('Terminer la partie et enregistrer les scores ?', { ok: 'Terminer' }))) return;
      s.reached = k;
      await finishGame(cur, totals(cur), table(cur), 'min', ctx);
      return false;
    }

    s.round = k + 1;
    const isNew = s.round > s.reached;
    if (isNew) s.reached = s.round;
    save();
    ctx.render();
    window.scrollTo(0, 0);
    if (isNew) await announce(cur);
    return false;
  },
};

export default {
  id: 'barbu',
  name: 'Le Barbu',
  emoji: '🃏',
  theme: 'cards',
  color: '#0e5a36',
  min: 3,
  max: 6,
  rule: 'min',
  blurb: '6 manches · le plus petit score gagne',
  init: (n) => ({
    round: 0,
    reached: 0,
    vals: [0, 1, 2, 3].map(() => Array(n).fill(0)),
    discard: [0, 0, 0, 0],
    king: null,
    free: Array(n).fill(''),
  }),
  announce,
  render,
  actions,
};
