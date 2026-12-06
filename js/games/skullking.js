// Skull King – système de score « Rascal ».
//  • Valeur de la manche = 10 × numéro de manche (+ bonus)
//  • Mise exacte            → 100 % de la valeur + 100 % des bonus
//  • Mise ratée d'un pli    →  50 % de la valeur +  50 % des bonus
//  • Mise ratée de 2 plis+  →   0
import { data, save } from '../store.js';
import { esc, stepper, bump, confirmBox } from '../ui.js';
import { dealerIdx, seatOrder, scoreboard, finishGame, announceDealer } from './common.js';

export const ROUNDS = 10;

export const BONUS = [
  { k: 'c14', label: '14 de couleur', pts: 10, max: 3 },
  { k: 'b14', label: '14 noir', pts: 20, max: 1 },
  { k: 'mp', label: 'Sirène capturée par un pirate', pts: 20, max: 2 },
  { k: 'ps', label: 'Pirate capturé par le Skull King', pts: 30, max: 6 },
  { k: 'sm', label: 'Skull King capturé par une sirène', pts: 40, max: 1 },
  { k: 'loot', label: 'Alliance Butin', pts: 20, max: 2 },
];

export const bonusPoints = (b = {}) => BONUS.reduce((s, x) => s + (b[x.k] || 0) * x.pts, 0);

export function roundScore(round, bid, tricks, bonus) {
  const diff = Math.abs(bid - tricks);
  const full = 10 * round + bonusPoints(bonus);
  if (diff === 0) return full;
  if (diff === 1) return full / 2;
  return 0;
}

const blankRound = (n) => ({
  bids: Array(n).fill(0),
  tricks: Array(n).fill(0),
  bonus: Array.from({ length: n }, () => ({})),
  touched: false,
});

const roundScores = (st, k) => {
  const rd = st.done[k];
  return rd.bids.map((b, i) => roundScore(k + 1, b, rd.tricks[i], rd.bonus[i]));
};

export function totals(cur) {
  const t = Array(cur.players.length).fill(0);
  cur.state.done.forEach((_, k) => roundScores(cur.state, k).forEach((v, i) => (t[i] += v)));
  return t;
}

function table(cur) {
  return {
    rows: cur.state.done.map((_, k) => ({ label: `M${k + 1}`, values: roundScores(cur.state, k) })),
    totals: totals(cur),
  };
}

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

function announce(cur) {
  const r = cur.state.round;
  return announceDealer(cur, r, `Manche ${r} / ${ROUNDS}`, `${plural(r, 'carte')} par joueur`, cur.state.done.length === 0);
}

function render(cur) {
  const st = cur.state;
  const r = st.round;
  const n = cur.players.length;
  const rd = st.cur;
  const names = cur.players.map((p) => p.name);
  const dealer = dealerIdx(cur, r);
  const first = (dealer + 1) % n;
  const order = seatOrder(n, first);

  const head = `<section class="panel game-head">
    <div class="game-title"><span class="emoji" aria-hidden="true">🏴‍☠️</span>
      <div><h2>Skull King</h2><p class="muted">Manche <strong>${r}</strong> / ${ROUNDS} · ${plural(r, 'carte')}</p></div>
    </div>
    <div class="progress" aria-hidden="true">${Array.from({ length: ROUNDS }, (_, k) => `<i class="${k + 1 < r ? 'done' : k + 1 === r ? 'cur' : ''}"></i>`).join('')}</div>
    <p class="dealer">🃏 Donneur : <strong>${esc(names[dealer])}</strong> · ${esc(names[first])} commence</p>
  </section>`;

  let body;
  if (st.phase === 'bid') {
    const sum = rd.bids.reduce((a, b) => a + b, 0);
    body = `<section class="panel">
      <h3>⚓ Les mises</h3>
      <p class="muted small">Combien de plis chaque pirate annonce-t-il ?</p>
      <ul class="rows">${order
        .map(
          (i) => `<li class="row-item">
            <span class="pname">${esc(names[i])}${i === dealer ? ' <span class="tag">donneur</span>' : ''}</span>
            ${stepper({ act: 'sk-bid', value: rd.bids[i], max: r, label: `mise de ${names[i]}`, attrs: `data-i="${i}"` })}
          </li>`,
        )
        .join('')}</ul>
      <p class="hint">Total des mises : <strong>${sum}</strong> pour ${plural(r, 'pli')}</p>
      <button type="button" class="btn primary block" data-act="sk-play">⚔️ Mises enregistrées — on joue !</button>
      ${st.done.length ? `<button type="button" class="btn ghost block" data-act="sk-undo">↩︎ Corriger la manche ${r - 1}</button>` : ''}
    </section>`;
  } else {
    const sum = rd.tricks.reduce((a, b) => a + b, 0);
    body = `<section class="panel">
      <h3>🏴‍☠️ Résultats de la manche</h3>
      <p class="muted small">Les plis sont pré-remplis avec les mises : corrige seulement ceux qui se sont trompés.</p>
      <ul class="pcards">${order.map((i) => playerCard(cur, i)).join('')}</ul>
      <p class="check ${sum === r ? 'ok' : 'bad'}">${sum === r ? '✅' : '⚠️'} Plis gagnés : <strong>${sum}</strong> / ${r}${sum !== r ? ' — vérifie les saisies (sauf si le Kraken a fait disparaître un pli)' : ''}</p>
      <button type="button" class="btn primary block" data-act="sk-validate">✅ Valider la manche ${r}</button>
      <button type="button" class="btn ghost block" data-act="sk-back">← Modifier les mises</button>
    </section>`;
  }

  return head + body + scoreboard(cur, totals(cur), 'max', table(cur));
}

function playerCard(cur, i) {
  const st = cur.state;
  const r = st.round;
  const rd = st.cur;
  const name = cur.players[i].name;
  const bid = rd.bids[i];
  const tricks = rd.tricks[i];
  const b = rd.bonus[i];
  const bp = bonusPoints(b);
  const pts = roundScore(r, bid, tricks, b);
  const diff = Math.abs(bid - tricks);
  const [cls, txt] = diff === 0 ? ['ok', '🎯 Mise réussie'] : diff === 1 ? ['half', '½ À un pli près'] : ['bad', '💀 Mise ratée'];
  const open = !!st.open?.[i];

  return `<li class="pcard">
    <div class="pcard-top"><span class="pname">${esc(name)}</span><span class="chip">Mise : ${bid}</span></div>
    <div class="row-item"><span>Plis gagnés</span>
      ${stepper({ act: 'sk-trick', value: tricks, max: r, label: `plis gagnés par ${name}`, attrs: `data-i="${i}"` })}
    </div>
    <button type="button" class="bonus-toggle" data-act="sk-open" data-i="${i}" aria-expanded="${open}">
      <span>🎁 Bonus ${bp ? `<strong>+${bp}</strong>` : ''}</span><span aria-hidden="true">${open ? '▲' : '▼'}</span>
    </button>
    ${
      open
        ? `<ul class="bonus-list">${BONUS.map(
            (x) => `<li class="row-item small"><span>${x.label} <span class="muted">+${x.pts}</span></span>
              ${stepper({ act: 'sk-bonus', value: b[x.k] || 0, max: x.max, label: `${x.label} – ${name}`, attrs: `data-i="${i}" data-k="${x.k}"` })}
            </li>`,
          ).join('')}</ul>`
        : ''
    }
    <div class="pcard-foot ${cls}"><span>${txt}</span><strong>${pts} pts</strong></div>
  </li>`;
}

const st = () => data.current.state;

const actions = {
  'sk-bid'(el) {
    const s = st();
    const i = Number(el.dataset.i);
    s.cur.bids[i] = bump(el, s.cur.bids[i], 0, s.round);
    save();
  },
  'sk-play'() {
    const s = st();
    if (!s.cur.touched) s.cur.tricks = [...s.cur.bids];
    s.phase = 'result';
    s.open = [];
    save();
    window.scrollTo(0, 0);
  },
  'sk-trick'(el) {
    const s = st();
    const i = Number(el.dataset.i);
    s.cur.tricks[i] = bump(el, s.cur.tricks[i], 0, s.round);
    s.cur.touched = true;
    save();
  },
  'sk-open'(el) {
    const s = st();
    s.open = s.open || [];
    s.open[Number(el.dataset.i)] = !s.open[Number(el.dataset.i)];
    save();
  },
  'sk-bonus'(el) {
    const s = st();
    const i = Number(el.dataset.i);
    const def = BONUS.find((x) => x.k === el.dataset.k);
    s.cur.bonus[i][def.k] = bump(el, s.cur.bonus[i][def.k] || 0, 0, def.max);
    save();
  },
  'sk-back'() {
    st().phase = 'bid';
    save();
  },
  async 'sk-undo'() {
    const s = st();
    if (!(await confirmBox(`Revenir à la manche ${s.round - 1} pour la corriger ?`, { ok: 'Corriger' }))) return;
    const rd = s.done.pop();
    s.round -= 1;
    s.cur = { ...rd, touched: true };
    s.phase = 'result';
    s.open = [];
    save();
  },
  async 'sk-validate'(el, ctx) {
    const cur = data.current;
    const s = cur.state;
    const r = s.round;
    const sum = s.cur.tricks.reduce((a, b) => a + b, 0);
    if (sum !== r && !(await confirmBox(`Le total des plis est de <strong>${sum}</strong> au lieu de ${r}. Valider quand même ?`, { ok: 'Valider' }))) return;

    s.done.push({ bids: [...s.cur.bids], tricks: [...s.cur.tricks], bonus: s.cur.bonus.map((b) => ({ ...b })) });
    if (r === ROUNDS) {
      save();
      await finishGame(cur, totals(cur), table(cur), 'max', ctx);
      return false;
    }
    s.round += 1;
    s.phase = 'bid';
    s.cur = blankRound(cur.players.length);
    s.open = [];
    save();
    ctx.render();
    window.scrollTo(0, 0);
    await announce(cur);
    return false;
  },
};

export default {
  id: 'skullking',
  name: 'Skull King',
  emoji: '🏴‍☠️',
  theme: 'pirates',
  color: '#0b1d33',
  min: 2,
  max: 8,
  rule: 'max',
  blurb: '10 manches · score Rascal',
  init: (n) => ({ round: 1, phase: 'bid', done: [], cur: blankRound(n), open: [] }),
  announce,
  render,
  actions,
};
