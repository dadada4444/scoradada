// Mille Sabords – chacun son tour, on lance 8 dés et on pioche une carte. Premier à 6000 points, puis dernier tour pour les autres.
import { data, save } from '../store.js';
import { esc, avatar, stepper, bump, confirmBox, showModal } from '../ui.js';
import { scoreboard, finishGame } from './common.js';

export const TARGET = 6000;
export const DICE = 8;
export const FULL_CHEST = 500;

/** Faces des dés */
export const FACES = [
  { k: 'skull', label: 'Tête de mort', icon: '💀' },
  { k: 'monkey', label: 'Singe', icon: '🐒' },
  { k: 'parrot', label: 'Perroquet', icon: '🦜' },
  { k: 'sword', label: 'Sabre', icon: '⚔️' },
  { k: 'coin', label: "Pièce d'or", icon: '🪙' },
  { k: 'diamond', label: 'Diamant', icon: '💎' },
];

/** Cartes du paquet */
export const CARDS = [
  { k: 'coin', label: "Pièce d'or", icon: '🪙', hint: "compte comme une pièce de plus" },
  { k: 'diamond', label: 'Diamant', icon: '💎', hint: 'compte comme un diamant de plus' },
  { k: 'captain', label: 'Capitaine', icon: '🏴‍☠️', hint: 'points du tour doublés' },
  { k: 'animals', label: 'Animaux', icon: '🐒🦜', hint: 'singes et perroquets comptent ensemble' },
  { k: 'chest', label: 'Coffre', icon: '🧰', hint: 'si 3 têtes de mort, on garde les dés mis au coffre' },
  { k: 'witch', label: 'Sorcière', icon: '🧙‍♀️', hint: 'relance une tête de mort (pas d’effet sur le calcul)' },
  { k: 'skull1', label: '1 tête de mort', icon: '💀', hint: 'compte comme une tête de mort', skulls: 1 },
  { k: 'skull2', label: '2 têtes de mort', icon: '💀💀', hint: 'comptent comme deux têtes de mort', skulls: 2 },
  { k: 'ship2', label: 'Bateau 2 sabres', icon: '⛵', hint: '2 sabres : +300, sinon −300', ship: [2, 300] },
  { k: 'ship3', label: 'Bateau 3 sabres', icon: '⛵', hint: '3 sabres : +500, sinon −500', ship: [3, 500] },
  { k: 'ship4', label: 'Bateau 4 sabres', icon: '⛵', hint: '4 sabres : +1000, sinon −1000', ship: [4, 1000] },
];
const cardOf = (k) => CARDS.find((c) => c.k === k);

/** Points d'une série de dés identiques */
export const setPoints = (n) => (n >= 8 ? 4000 : [0, 0, 0, 100, 200, 500, 1000, 2000][n] || 0);

export const blankDice = () => ({ skull: 0, monkey: 0, parrot: 0, sword: 0, coin: 0, diamond: 0 });
export const blankTurn = () => ({ card: null, dice: blankDice(), outcome: 'normal', island: 4 });

export const diceCount = (dice) => FACES.reduce((s, f) => s + (dice[f.k] || 0), 0);

/** Nombre de têtes de mort (dés + carte) */
export const skullsOf = (t) => (t.dice.skull || 0) + (cardOf(t.card)?.skulls || 0);

/**
 * Score d'un tour.
 * Renvoie { mine, others, dead, lines: [texte…] } :
 *  mine = points du joueur (peut être négatif avec le bateau), others = points retirés à chacun des autres (île de la tête de mort).
 */
export function turnScore(t) {
  const card = cardOf(t.card) || {};
  const mult = t.card === 'captain' ? 2 : 1;

  if (t.outcome === 'island') {
    const n = Math.max(0, t.island || 0);
    const loss = n * 100 * mult;
    return { mine: 0, others: loss, dead: false, lines: [`🏝️ Île de la tête de mort : ${n} têtes de mort × 100${mult > 1 ? ' × 2 (capitaine)' : ''} = −${loss} pour chaque adversaire`] };
  }

  const dead = t.outcome === 'dead' || skullsOf(t) >= 3;
  if (dead) {
    if (card.ship) return { mine: -card.ship[1], others: 0, dead, lines: [`☠️ 3 têtes de mort avec le bateau : −${card.ship[1]}`] };
    if (t.card !== 'chest') return { mine: 0, others: 0, dead, lines: ['☠️ 3 têtes de mort : 0 point'] };
  }

  const d = t.dice;
  const coin = d.coin + (t.card === 'coin' ? 1 : 0);
  const diamond = d.diamond + (t.card === 'diamond' ? 1 : 0);
  const groups =
    t.card === 'animals'
      ? [['Singes + perroquets', d.monkey + d.parrot], ['Sabres', d.sword]]
      : [['Singes', d.monkey], ['Perroquets', d.parrot], ['Sabres', d.sword]];
  groups.push(['Pièces', coin], ['Diamants', diamond]);

  const lines = [];
  let pts = 0;
  for (const [name, n] of groups) {
    const s = setPoints(n);
    if (s) lines.push(`${name} : ${n} identiques → ${s}`);
    pts += s;
  }
  if (coin + diamond) {
    lines.push(`Pièces et diamants : ${coin + diamond} × 100 → ${(coin + diamond) * 100}`);
    pts += (coin + diamond) * 100;
  }

  if (dead) {
    // Carte coffre : seuls les dés mis au coffre comptent, sans bonus.
    lines.unshift('☠️ 3 têtes de mort, mais le coffre sauve les dés qu’il contient :');
    return { mine: pts, others: 0, dead, lines };
  }

  if (card.ship) {
    const [need, bonus] = card.ship;
    if (d.sword < need) return { mine: -bonus, others: 0, dead: false, lines: [`⛵ Bateau raté (${d.sword} sabre${d.sword > 1 ? 's' : ''} sur ${need}) : −${bonus}`] };
    lines.push(`⛵ Bateau réussi : +${bonus}`);
    pts += bonus;
  }

  // Coffre plein : les 8 dés rapportent des points (aucune tête de mort, aucun dé isolé).
  const used = groups.every(([name, n]) => name === 'Pièces' || name === 'Diamants' || n === 0 || n >= 3);
  if (diceCount(d) === DICE && d.skull === 0 && used) {
    lines.push(`🧰 Coffre plein (les 8 dés marquent) : +${FULL_CHEST}`);
    pts += FULL_CHEST;
  }

  if (mult > 1) lines.push(`🏴‍☠️ Capitaine : ${pts} × 2`);
  return { mine: pts * mult, others: 0, dead: false, lines };
}

/** Points réellement ajoutés à chaque joueur (un score ne descend jamais sous 0) */
export function turnDeltas(t, p, totalsBefore) {
  const s = turnScore(t);
  return totalsBefore.map((tot, i) => {
    const raw = i === p ? s.mine : -s.others;
    return Math.max(-tot, raw) || 0; // évite -0
  });
}

export const totals = (cur) => cur.players.map((_, i) => cur.state.turns.reduce((s, t) => s + t.deltas[i], 0));

const playerOf = (cur, k) => (cur.firstDealer + k) % cur.players.length;

function table(cur) {
  const n = cur.players.length;
  const rows = [];
  cur.state.turns.forEach((t, k) => {
    const r = Math.floor(k / n);
    if (!rows[r]) rows[r] = { label: `Tour ${r + 1}`, values: Array(n).fill(0) };
    t.deltas.forEach((v, i) => (rows[r].values[i] += v));
  });
  return { rows, totals: totals(cur) };
}

/** Index du tour où quelqu'un a atteint l'objectif (déclenche le dernier tour), sinon -1 */
function triggerTurn(cur) {
  const run = cur.players.map(() => 0);
  for (let k = 0; k < cur.state.turns.length; k++) {
    cur.state.turns[k].deltas.forEach((v, i) => (run[i] += v));
    if (run.some((x) => x >= TARGET)) return k;
  }
  return -1;
}

function announce(cur) {
  const name = cur.players[playerOf(cur, 0)].name;
  return showModal({
    title: '⚓ Mille Sabords',
    body: `<p class="dealer-pop" aria-hidden="true">🎲</p><p class="big"><strong>${esc(name)}</strong> commence</p><p class="muted">Premier à ${TARGET} points</p>`,
    buttons: [{ label: "À l'abordage !", value: true, primary: true }],
  });
}

const choice = (act, v, pressed, label) =>
  `<button type="button" class="choice" aria-pressed="${pressed}" data-act="${act}" data-v="${esc(v)}">${label}</button>`;

function render(cur) {
  const st = cur.state;
  const n = cur.players.length;
  const names = cur.players.map((p) => p.name);
  const k = st.turns.length;
  const p = playerOf(cur, k);
  const t = st.draft;
  const tot = totals(cur);
  const lead = Math.max(...tot);
  const trig = triggerTurn(cur);
  const left = trig >= 0 ? trig + n - k : 0; // tours restants dans le dernier tour

  const head = `<section class="panel game-head">
    <div class="game-title"><span class="emoji" aria-hidden="true">⚓</span>
      <div><h2>Mille Sabords — Tour ${Math.floor(k / n) + 1}</h2><p class="muted">Premier à <strong>${TARGET}</strong> points · meneur : ${lead} pts</p></div>
    </div>
    <div class="f7-progress" role="progressbar" aria-label="Score du meneur" aria-valuemin="0" aria-valuemax="${TARGET}" aria-valuenow="${Math.min(lead, TARGET)}"><span style="width:${Math.min(100, (lead / TARGET) * 100)}%"></span></div>
    ${trig >= 0 ? `<p class="hint">🏁 <strong>Dernier tour !</strong> ${esc(names[playerOf(cur, trig)])} a passé ${TARGET} : encore ${left} joueur${left > 1 ? 's' : ''} à jouer.</p>` : ''}
  </section>`;

  const card = cardOf(t.card);
  const s = turnScore(t);
  const count = diceCount(t.dice);
  const skulls = skullsOf(t);

  const cards = `<h4>🃏 Carte piochée</h4>
    <div class="choice-grid">${CARDS.map((c) => choice('ms-card', c.k, t.card === c.k, `${c.icon} ${c.label}`)).join('')}</div>
    ${card ? `<p class="muted small">${card.icon} ${esc(card.hint)}</p>` : '<p class="muted small">Choisis la carte retournée en début de tour.</p>'}`;

  const outcome = `<h4>🎯 Fin du tour</h4>
    <div class="choice-grid">
      ${choice('ms-out', 'normal', t.outcome === 'normal', '💰 Il s’arrête et marque')}
      ${choice('ms-out', 'dead', t.outcome === 'dead', '☠️ 3 têtes de mort')}
      ${card?.ship ? '' : choice('ms-out', 'island', t.outcome === 'island', '🏝️ Île de la tête de mort')}
    </div>`;

  let body;
  if (t.outcome === 'island') {
    body = `<p class="muted small">4 têtes de mort ou plus au premier lancer (carte comprise) : le joueur ne marque rien, mais chaque adversaire perd 100 points par tête de mort obtenue${t.card === 'captain' ? ', 200 avec le capitaine' : ''}.</p>
      <div class="row-item"><span>💀 Têtes de mort au total (dés + carte)</span>${stepper({ act: 'ms-island', value: t.island, min: 4, max: DICE + 2, label: 'têtes de mort sur l’île' })}</div>`;
  } else {
    const chestDead = (t.outcome === 'dead' || skulls >= 3) && t.card === 'chest';
    const noDice = (t.outcome === 'dead' || skulls >= 3) && !chestDead && !card?.ship;
    body = noDice
      ? ''
      : `<h4>🎲 ${chestDead ? 'Dés mis au coffre' : 'Dés finaux'} <span class="muted small">(${count} / ${DICE})</span></h4>
      <ul class="rows">${FACES.filter((f) => !(chestDead && f.k === 'skull'))
        .map(
          (f) => `<li class="row-item"><span>${f.icon} ${f.label}</span>${stepper({ act: 'ms-die', value: t.dice[f.k], max: DICE - count + t.dice[f.k], label: f.label, attrs: `data-k="${f.k}"` })}</li>`,
        )
        .join('')}</ul>
      ${!chestDead && count !== DICE ? `<p class="hint">Il faut ${DICE} dés en tout (${count} saisis).</p>` : ''}
      ${t.outcome === 'normal' && skulls >= 3 ? `<p class="check bad">☠️ ${skulls} têtes de mort : le tour est perdu.</p>` : ''}`;
  }

  const calc = s.lines.length ? `<ul class="ms-lines">${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '';
  const result = t.outcome === 'island' ? `−${s.others} aux autres` : `${s.mine > 0 ? '+' : ''}${s.mine} pts`;

  const turn = `<section class="panel" id="ms-card">
    <h3 class="with-avatar">${avatar(names[p])} Au tour de ${esc(names[p])}</h3>
    ${cards}${outcome}${body}
    ${calc}
    <div class="total-line"><span>Ce tour</span><strong>${result}</strong></div>
    <button type="button" class="btn primary block" data-act="ms-validate">✅ Valider le tour de ${esc(names[p])}</button>
    ${k ? `<button type="button" class="btn ghost block" data-act="ms-undo">↩︎ Corriger le tour de ${esc(names[playerOf(cur, k - 1)])}</button>` : ''}
  </section>`;

  return `${head}${turn}${scoreboard(cur, tot, 'max', table(cur))}
    ${k ? '<button type="button" class="btn block" data-act="ms-finish">🏁 Terminer la partie maintenant</button>' : ''}`;
}

const cur = () => data.current;
const draft = () => cur().state.draft;

const actions = {
  'ms-card'(el) {
    const t = draft();
    t.card = t.card === el.dataset.v ? null : el.dataset.v;
    if (cardOf(t.card)?.ship && t.outcome === 'island') t.outcome = 'normal';
    save();
  },
  'ms-out'(el) {
    draft().outcome = el.dataset.v;
    save();
  },
  'ms-die'(el) {
    const t = draft();
    const f = el.dataset.k;
    const room = DICE - diceCount(t.dice) + t.dice[f];
    t.dice[f] = bump(el, t.dice[f], 0, room);
    save();
  },
  'ms-island'(el) {
    const t = draft();
    t.island = bump(el, t.island, 4, DICE + 2);
    save();
  },
  async 'ms-validate'(el, ctx) {
    const c = cur();
    const st = c.state;
    const n = c.players.length;
    const t = st.draft;
    const names = c.players.map((p) => p.name);
    const p = playerOf(c, st.turns.length);
    const issues = [];
    if (!t.card) issues.push('aucune carte choisie');
    const s = turnScore(t);
    const needDice = t.outcome === 'normal' && skullsOf(t) < 3;
    if (needDice && diceCount(t.dice) !== DICE) issues.push(`${diceCount(t.dice)} dés saisis au lieu de ${DICE}`);
    if (issues.length && !(await confirmBox(`À vérifier : ${issues.map(esc).join(', ')}.<br><br>Valider quand même ?`, { ok: 'Valider' }))) return;

    const deltas = turnDeltas(t, p, totals(c));
    st.turns.push({ ...t, p, deltas, score: s.mine });
    st.draft = blankTurn();
    save();
    ctx.render();
    window.scrollTo(0, 0);

    const k = st.turns.length;
    const trig = triggerTurn(c);
    if (trig === k - 1 && n > 1) {
      const who = names[playerOf(c, trig)];
      await showModal({
        title: `🎯 ${TARGET} points !`,
        body: `<p class="big"><strong>${esc(who)}</strong> passe les ${TARGET} points.</p><p>Chaque autre joueur joue encore un dernier tour.</p>`,
        buttons: [{ label: 'Dernier tour !', value: true, primary: true }],
      });
    }
    if (trig >= 0 && k >= trig + n) {
      await finishGame(c, totals(c), table(c), 'max', ctx);
    }
    return false;
  },
  async 'ms-undo'() {
    const st = cur().state;
    const last = st.turns[st.turns.length - 1];
    if (!last || !(await confirmBox(`Revenir au tour précédent pour le corriger ?`, { ok: 'Corriger' }))) return;
    st.turns.pop();
    st.draft = { card: last.card, dice: { ...last.dice }, outcome: last.outcome, island: last.island };
    save();
  },
  async 'ms-finish'(el, ctx) {
    const c = cur();
    if (!(await confirmBox('Terminer la partie maintenant ? Le tour en cours de saisie ne sera pas compté.', { ok: 'Terminer' }))) return;
    await finishGame(c, totals(c), table(c), 'max', ctx);
    return false;
  },
};

export default {
  id: 'millesabords',
  name: 'Mille Sabords',
  emoji: '⚓',
  theme: 'sabords',
  color: '#b8862b',
  min: 2,
  max: 8,
  rule: 'max',
  blurb: `Dés de pirates · premier à ${TARGET} points`,
  init: () => ({ turns: [], draft: blankTurn() }),
  announce,
  render,
  actions,
};
