// Tarot – règles officielles FFT, de 3 à 5 joueurs (à 5 : appel au roi).
//  Score du preneur par donne (avant répartition) :
//   (25 + écart) × contrat  ± petit au bout (10 × contrat)  ± poignée  ± chelem
//  Répartition : 3 j. → preneur ×2 ; 4 j. → preneur ×3 ; 5 j. → preneur ×2 et partenaire ×1
//  (preneur seul à 5 → ×4). Chaque défenseur marque l'opposé. La somme fait toujours 0.
import { data, save } from '../store.js';
import { esc, confirmBox, alertBox } from '../ui.js';
import { dealerIdx, scoreboard, finishGame, announceDealer } from './common.js';

export const CONTRACTS = [
  { k: 'petite', label: 'Petite', mult: 1 },
  { k: 'garde', label: 'Garde', mult: 2 },
  { k: 'gsans', label: 'Garde sans', mult: 4 },
  { k: 'gcontre', label: 'Garde contre', mult: 6 },
];
/** Points à réaliser selon le nombre de bouts (0 à 3) */
export const NEEDED = [56, 51, 41, 36];

/** Nombre d'atouts pour chaque poignée selon le nombre de joueurs */
const POIGNEE_ATOUTS = { 3: [13, 15, 18], 4: [10, 13, 15], 5: [8, 10, 13] };
export const POIGNEES = [
  { v: 0, label: 'Aucune' },
  { v: 20, label: 'Simple' },
  { v: 30, label: 'Double' },
  { v: 40, label: 'Triple' },
];
export const PETIT = [
  { k: 'none', label: 'Non' },
  { k: 'att', label: 'Attaque' },
  { k: 'def', label: 'Défense' },
];
export const CHELEM = [
  { k: 'none', label: 'Aucun', pts: 0 },
  { k: 'ann', label: 'Annoncé et réussi', pts: 400 },
  { k: 'nonann', label: 'Non annoncé, réussi', pts: 200 },
  { k: 'chute', label: 'Annoncé mais raté', pts: -200 },
];

export const parsePts = (v) => {
  const x = Number(String(v ?? '').replace(',', '.').trim());
  return String(v ?? '').trim() === '' || !Number.isFinite(x) ? null : x;
};

/** Résultat du contrat : points réalisés, points nécessaires, écart, gagné ? */
export function contractResult(d) {
  const pts = parsePts(d.pts);
  if (pts === null || d.bouts == null) return null;
  const needed = NEEDED[d.bouts];
  const diff = pts - needed;
  return { pts, needed, diff, won: diff >= 0 };
}

/** Score « de base » du preneur pour une donne */
export function takerScore(d) {
  const res = contractResult(d);
  const c = CONTRACTS.find((x) => x.k === d.contract);
  if (!res || !c) return 0;
  const sign = res.won ? 1 : -1;
  let s = sign * (25 + Math.ceil(Math.abs(res.diff))) * c.mult;
  if (d.petit === 'att') s += 10 * c.mult;
  if (d.petit === 'def') s -= 10 * c.mult;
  s += sign * (d.poignee || 0); // la poignée va toujours au camp gagnant
  s += CHELEM.find((x) => x.k === d.chelem)?.pts || 0;
  return s;
}

/** Points de chaque joueur pour une donne */
export function donneScores(n, d) {
  if (d.passed) return Array(n).fill(0);
  const s = takerScore(d);
  const out = Array(n).fill(-s);
  if (n === 5 && d.partner != null && d.partner !== d.taker) {
    out[d.taker] = 2 * s;
    out[d.partner] = s;
  } else {
    out[d.taker] = (n - 1) * s;
  }
  return out.map((v) => v + 0); // évite les « -0 »
}

const blankDonne = () => ({ taker: null, contract: null, partner: null, bouts: null, pts: '', petit: 'none', poignee: 0, chelem: 'none' });

export function totals(cur) {
  const n = cur.players.length;
  const t = Array(n).fill(0);
  cur.state.donnes.forEach((d) => donneScores(n, d).forEach((v, i) => (t[i] += v)));
  return t;
}

function table(cur) {
  const n = cur.players.length;
  return {
    rows: cur.state.donnes.map((d, k) => ({ label: `D${k + 1}${d.passed ? ' (passée)' : ''}`, values: donneScores(n, d) })),
    totals: totals(cur),
  };
}

const donneNo = (cur) => cur.state.donnes.length + 1;

function announce(cur) {
  const k = donneNo(cur);
  const n = cur.players.length;
  const cards = { 3: 24, 4: 18, 5: 15 }[n];
  return announceDealer(cur, k, `Donne ${k}`, `${cards} cartes par joueur · chien de ${n === 5 ? 3 : 6} cartes`, cur.state.donnes.length === 0);
}

const choice = (act, value, selected, label, extra = '') =>
  `<button type="button" class="choice" aria-pressed="${selected}" data-act="${act}" data-v="${esc(value)}" ${extra}>${label}</button>`;

function render(cur) {
  const st = cur.state;
  const d = st.cur;
  const n = cur.players.length;
  const names = cur.players.map((p) => p.name);
  const k = donneNo(cur);
  const dealer = dealerIdx(cur, k);
  const res = contractResult(d);
  const atouts = POIGNEE_ATOUTS[n];

  const head = `<section class="panel game-head">
    <div class="game-title"><span class="emoji" aria-hidden="true">🌙</span>
      <div><h2>Tarot</h2><p class="muted">Donne <strong>${k}</strong> · ${n} joueurs</p></div>
    </div>
    <p class="dealer">🃏 Donneur : <strong>${esc(names[dealer])}</strong> · ${esc(names[(dealer + 1) % n])} parle en premier</p>
  </section>`;

  const fr = (x) => x.toLocaleString('fr-FR');
  const resultHtml = res
    ? `<p class="check ${res.won ? 'ok' : 'bad'}">${res.won ? '✅ Contrat réussi' : '❌ Chuté'} de <strong>${fr(Math.abs(res.diff))}</strong>
        <span class="small">(${fr(res.pts)} pts pour ${res.needed} nécessaires · défense : ${fr(91 - res.pts)})</span></p>`
    : `<p class="hint">Saisis les bouts et les points du preneur.</p>`;

  const ready = d.taker != null && d.contract && res && (n !== 5 || d.partner != null);
  const preview = ready
    ? `<ul class="rows">${donneScores(n, d)
        .map((v, i) => `<li class="row-item"><span class="pname">${esc(names[i])}${i === d.taker ? ' <span class="tag">preneur</span>' : ''}${n === 5 && i === d.partner && i !== d.taker ? ' <span class="tag">appelé</span>' : ''}</span><strong class="pts ${v >= 0 ? 'pos' : 'neg'}">${v > 0 ? '+' : ''}${v}</strong></li>`)
        .join('')}</ul>`
    : '<p class="muted small">Le détail des points apparaîtra ici.</p>';

  const bonusOpen = !!st.bonusOpen;
  const bonusCount = (d.petit !== 'none') + (d.poignee > 0) + (d.chelem !== 'none');

  const form = `<section class="panel">
    <h3>Qui prend ?</h3>
    <div class="choice-grid">${names.map((nm, i) => choice('tr-taker', i, d.taker === i, esc(nm))).join('')}</div>

    <h4>Contrat</h4>
    <div class="choice-grid">${CONTRACTS.map((c) => choice('tr-contract', c.k, d.contract === c.k, `${c.label} <span class="small">×${c.mult}</span>`)).join('')}</div>

    ${
      n === 5
        ? `<h4>Partenaire (roi appelé)</h4>
          <div class="choice-grid">${names.map((nm, i) => choice('tr-partner', i, d.partner === i, i === d.taker ? '🙋 Seul (roi au chien ou dans son jeu)' : esc(nm))).join('')}</div>`
        : ''
    }

    <h4>Bouts du preneur</h4>
    <div class="choice-grid four">${[0, 1, 2, 3].map((b) => choice('tr-bouts', b, d.bouts === b, `${b} <span class="small">(${NEEDED[b]} pts)</span>`)).join('')}</div>

    <h4><label for="tr-pts">Points réalisés par le preneur</label></h4>
    <div class="row-item">
      <span class="muted small">Entre 0 et 91 (les demi-points sont acceptés : 40,5)</span>
      <input id="tr-pts" class="num" type="text" inputmode="decimal" placeholder="0" data-input="tr-pts" value="${esc(d.pts)}">
    </div>
    <div data-out="tr-result">${resultHtml}</div>

    <button type="button" class="bonus-toggle" data-act="tr-bonus" aria-expanded="${bonusOpen}">
      <span>🎁 Annonces et primes ${bonusCount ? `<strong>(${bonusCount})</strong>` : ''}</span><span aria-hidden="true">${bonusOpen ? '▲' : '▼'}</span>
    </button>
    ${
      bonusOpen
        ? `<h4>Petit au bout</h4>
          <div class="choice-grid">${PETIT.map((p) => choice('tr-petit', p.k, d.petit === p.k, p.label)).join('')}</div>
          <h4>Poignée <span class="muted small">(va au camp gagnant)</span></h4>
          <div class="choice-grid">${POIGNEES.map((p, j) => choice('tr-poignee', p.v, d.poignee === p.v, p.v ? `${p.label} <span class="small">${atouts[j - 1]} atouts · ${p.v}</span>` : p.label)).join('')}</div>
          <h4>Chelem</h4>
          <div class="choice-grid">${CHELEM.map((c) => choice('tr-chelem', c.k, d.chelem === c.k, `${c.label}${c.pts ? ` <span class="small">${c.pts > 0 ? '+' : ''}${c.pts}</span>` : ''}`)).join('')}</div>`
        : ''
    }

    <h4>Points de la donne</h4>
    <div data-out="tr-preview">${preview}</div>

    <button type="button" class="btn primary block" data-act="tr-validate">✅ Valider la donne ${k}</button>
    <button type="button" class="btn ghost block" data-act="tr-pass">🤷 Personne ne prend (on redistribue)</button>
    ${st.donnes.length ? `<button type="button" class="btn ghost block" data-act="tr-undo">↩︎ Corriger la donne ${k - 1}</button>` : ''}
  </section>`;

  return `${head}${form}${scoreboard(cur, totals(cur), 'max', table(cur))}
    ${st.donnes.length ? '<button type="button" class="btn primary block" data-act="tr-finish">🏁 Terminer la partie</button>' : ''}`;
}

const cur = () => data.current;
const donne = () => cur().state.cur;

async function nextDonne(ctx) {
  const c = cur();
  c.state.cur = blankDonne();
  c.state.bonusOpen = false;
  save();
  ctx.render();
  window.scrollTo(0, 0);
  await announce(c);
  return false;
}

const actions = {
  'tr-taker'(el) {
    const d = donne();
    d.taker = Number(el.dataset.v);
    if (d.partner != null && cur().players.length !== 5) d.partner = null;
    save();
  },
  'tr-contract'(el) {
    donne().contract = el.dataset.v;
    save();
  },
  'tr-partner'(el) {
    donne().partner = Number(el.dataset.v);
    save();
  },
  'tr-bouts'(el) {
    donne().bouts = Number(el.dataset.v);
    save();
  },
  'tr-pts'(el) {
    donne().pts = el.value;
    save();
  },
  'tr-bonus'() {
    cur().state.bonusOpen = !cur().state.bonusOpen;
    save();
  },
  'tr-petit'(el) {
    donne().petit = el.dataset.v;
    save();
  },
  'tr-poignee'(el) {
    donne().poignee = Number(el.dataset.v);
    save();
  },
  'tr-chelem'(el) {
    donne().chelem = el.dataset.v;
    save();
  },
  async 'tr-validate'(el, ctx) {
    const c = cur();
    const d = c.state.cur;
    const n = c.players.length;
    const pts = parsePts(d.pts);
    const missing = [];
    if (d.taker == null) missing.push('le preneur');
    if (!d.contract) missing.push('le contrat');
    if (n === 5 && d.partner == null) missing.push('le partenaire appelé');
    if (d.bouts == null) missing.push('le nombre de bouts');
    if (pts === null) missing.push('les points du preneur');
    if (missing.length) {
      await alertBox(`Il manque : ${missing.join(', ')}.`);
      return;
    }
    if (pts < 0 || pts > 91 || (pts * 2) % 1 !== 0) {
      await alertBox('Les points du preneur doivent être entre 0 et 91 (demi-points possibles).');
      return;
    }
    c.state.donnes.push({ ...d, partner: n === 5 ? d.partner : null });
    return nextDonne(ctx);
  },
  async 'tr-pass'(el, ctx) {
    if (!(await confirmBox('Personne ne prend : on passe à la donne suivante sans compter de points ?', { ok: 'Redistribuer' }))) return;
    cur().state.donnes.push({ passed: true });
    return nextDonne(ctx);
  },
  async 'tr-undo'() {
    const c = cur();
    if (!(await confirmBox(`Revenir à la donne ${c.state.donnes.length} pour la corriger ?`, { ok: 'Corriger' }))) return;
    const last = c.state.donnes.pop();
    c.state.cur = last.passed ? blankDonne() : { ...blankDonne(), ...last };
    save();
  },
  async 'tr-finish'(el, ctx) {
    const c = cur();
    const filled = c.state.cur.taker != null || String(c.state.cur.pts).trim() !== '';
    const msg = `Terminer la partie après ${c.state.donnes.length} donne${c.state.donnes.length > 1 ? 's' : ''} ?${filled ? '<br><strong>La donne en cours de saisie ne sera pas comptée.</strong>' : ''}`;
    if (!(await confirmBox(msg, { ok: 'Terminer' }))) return;
    await finishGame(c, totals(c), table(c), 'max', ctx);
    return false;
  },
};

export default {
  id: 'tarot',
  name: 'Tarot',
  emoji: '🌙',
  theme: 'tarot',
  color: '#7a1f3d',
  min: 3,
  max: 5,
  rule: 'max',
  blurb: 'Règles FFT · 3 à 5 joueurs',
  init: () => ({ donnes: [], cur: blankDonne(), bonusOpen: false }),
  announce,
  render,
  actions,
};
