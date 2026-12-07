// Flip 7 – manches successives, le premier à 200 points déclenche la fin de partie.
import { data, save } from '../store.js';
import { esc, avatar, confirmBox, alertBox, showModal } from '../ui.js';
import { dealerIdx, scoreboard, finishGame, announceDealer, winnersOf } from './common.js';

export const TARGET = 200;
export const FLIP7_BONUS = 15;
export const FLIP7_CARDS = 7;
export const NUMBERS = Array.from({ length: 13 }, (_, i) => i); // 0 à 12
export const MODIFIERS = [2, 4, 6, 8, 10];
/** Nombre d'exemplaires de chaque carte nombre dans le paquet (12 « 12 », 11 « 11 »… un seul 1 et un seul 0) */
export const copies = (v) => Math.max(1, v);

export const blankHand = () => ({ nums: [], mods: [], x2: false, bust: false });

/** Détail du score d'une main pour la manche */
export function handDetail(h) {
  if (h.bust) return { base: 0, mult: 1, numbers: 0, mods: 0, bonus: 0, total: 0 };
  const base = h.nums.reduce((s, v) => s + v, 0);
  const mult = h.x2 ? 2 : 1;
  const numbers = base * mult; // le ×2 ne double que les cartes nombre
  const mods = h.mods.reduce((s, v) => s + v, 0);
  const bonus = h.nums.length >= FLIP7_CARDS ? FLIP7_BONUS : 0;
  return { base, mult, numbers, mods, bonus, total: numbers + mods + bonus };
}

export const handScore = (h) => handDetail(h).total;

export function totals(cur) {
  return cur.players.map((_, i) => cur.state.rounds.reduce((s, r) => s + r.scores[i], 0));
}

function table(cur) {
  return {
    rows: cur.state.rounds.map((r, k) => ({ label: `Manche ${k + 1}`, values: r.scores })),
    totals: totals(cur),
  };
}

/** Incohérences avec le contenu du paquet (cartes en trop) pour la manche en cours */
export function deckIssues(hands, names) {
  const issues = [];
  const live = hands.filter((h) => !h.bust);
  NUMBERS.forEach((v) => {
    const used = live.filter((h) => h.nums.includes(v)).length;
    if (used > copies(v)) issues.push(`la carte ${v} n'existe qu'en ${copies(v)} exemplaire${copies(v) > 1 ? 's' : ''} (${used} joueurs l'ont)`);
  });
  MODIFIERS.forEach((m) => {
    const used = live.filter((h) => h.mods.includes(m)).length;
    if (used > 1) issues.push(`le bonus +${m} est unique (${used} joueurs l'ont)`);
  });
  const x2 = live.filter((h) => h.x2).length;
  if (x2 > 1) issues.push(`la carte ×2 est unique (${x2} joueurs l'ont)`);
  hands.forEach((h, i) => {
    if (!h.bust && !h.nums.length && !h.mods.length && !h.x2) issues.push(`${names[i]} n'a aucune carte`);
  });
  return issues;
}

function announce(cur) {
  const r = cur.state.rounds.length + 1;
  return announceDealer(cur, r, `Manche ${r}`, `Premier à ${TARGET} points`, r === 1);
}

const btn = (act, v, pressed, label, extra = '', disabled = false) =>
  `<button type="button" class="f7-card ${extra}" aria-pressed="${pressed}" data-act="${act}" data-v="${v}" ${disabled ? 'disabled' : ''}>${label}</button>`;

function render(cur) {
  const st = cur.state;
  const n = cur.players.length;
  const r = st.rounds.length + 1;
  const sel = st.sel;
  const h = st.hands[sel];
  const d = handDetail(h);
  const names = cur.players.map((p) => p.name);
  const tot = totals(cur);
  const lead = Math.max(...tot);
  const dealer = dealerIdx(cur, r);

  const head = `<section class="panel game-head">
    <div class="game-title"><span class="emoji" aria-hidden="true">7️⃣</span>
      <div><h2>Flip 7 — Manche ${r}</h2><p class="muted">Premier à <strong>${TARGET}</strong> points · meneur : ${lead} pts</p></div>
    </div>
    <div class="f7-progress" role="progressbar" aria-label="Score du meneur" aria-valuemin="0" aria-valuemax="${TARGET}" aria-valuenow="${Math.min(lead, TARGET)}"><span style="width:${Math.min(100, (lead / TARGET) * 100)}%"></span></div>
    <p class="dealer">🃏 Donneur : <strong>${esc(names[dealer])}</strong></p>
  </section>`;

  const tabs = `<div class="ptabs" role="tablist" aria-label="Joueurs">${cur.players
    .map(
      (pl, i) => `<button type="button" role="tab" class="ptab" aria-selected="${i === sel}" data-act="f7-sel" data-i="${i}">
        ${esc(pl.name)}<small>${st.hands[i].bust ? '💥 0' : `+${handScore(st.hands[i])}`}</small></button>`,
    )
    .join('')}</div>`;

  const full = h.nums.length >= FLIP7_CARDS;
  const cards = h.bust
    ? '<p class="f7-bust-note">💥 Doublon : aucun point pour cette manche.</p>'
    : `<h4>🔢 Cartes nombre <span class="muted small">(${h.nums.length} / ${FLIP7_CARDS})</span></h4>
      <div class="f7-grid">${NUMBERS.map((v) => btn('f7-num', v, h.nums.includes(v), v, '', !h.nums.includes(v) && full)).join('')}</div>
      ${full ? `<p class="check ok">🎉 <strong>Flip 7 !</strong> 7 cartes différentes : +${FLIP7_BONUS} points (la manche s'arrête).</p>` : ''}
      <h4>➕ Modificateurs</h4>
      <div class="f7-grid mods">${MODIFIERS.map((m) => btn('f7-mod', m, h.mods.includes(m), `+${m}`, 'mod')).join('')}
        ${btn('f7-x2', 1, h.x2, '×2', 'mod x2')}</div>
      <p class="muted small">Le ×2 double uniquement la somme des cartes nombre, avant les bonus +2 à +10.</p>`;

  const calc = h.bust
    ? '0'
    : [
        `${d.base}${d.mult > 1 ? ' × 2' : ''}`,
        d.mods ? `+ ${d.mods}` : '',
        d.bonus ? `+ ${d.bonus} (Flip 7)` : '',
      ]
        .filter(Boolean)
        .join(' ');

  const card = `<section class="panel" id="f7-card">
    <h3 class="with-avatar">${avatar(names[sel])} ${esc(names[sel])}</h3>
    <button type="button" class="choice block f7-bust" aria-pressed="${h.bust}" data-act="f7-bust">💥 Éliminé (doublon) → 0 point</button>
    ${cards}
    <div class="total-line"><span>Manche : <span class="muted small">${calc}</span></span><strong>${d.total} pts</strong></div>
    ${sel < n - 1 ? `<button type="button" class="btn block" data-act="f7-sel" data-i="${sel + 1}">Joueur suivant : ${esc(names[sel + 1])} →</button>` : ''}
  </section>`;

  const recap = `<section class="panel">
    <h3>Manche ${r} — récapitulatif</h3>
    <ul class="rows">${cur.players
      .map((p, i) => {
        const s = handScore(st.hands[i]);
        return `<li class="row-item"><span>${esc(p.name)}</span><span>${st.hands[i].bust ? '💥 ' : ''}<strong>${s}</strong> pts <span class="muted small">→ ${tot[i] + s}</span></span></li>`;
      })
      .join('')}</ul>
    <button type="button" class="btn primary block" data-act="f7-validate">✅ Valider la manche ${r}</button>
    ${st.rounds.length ? `<button type="button" class="btn ghost block" data-act="f7-undo">↩︎ Corriger la manche ${r - 1}</button>` : ''}
  </section>`;

  return `${head}${tabs}${card}${recap}${scoreboard(cur, tot, 'max', table(cur))}
    ${st.rounds.length ? '<button type="button" class="btn block" data-act="f7-finish">🏁 Terminer la partie maintenant</button>' : ''}`;
}

const cur = () => data.current;
const hand = () => cur().state.hands[cur().state.sel];

function toggle(list, v) {
  const k = list.indexOf(v);
  if (k >= 0) list.splice(k, 1);
  else list.push(v);
  list.sort((a, b) => a - b);
}

const actions = {
  'f7-sel'(el, ctx) {
    cur().state.sel = Number(el.dataset.i);
    save();
    ctx.render();
    document.getElementById('f7-card')?.scrollIntoView({ block: 'start' });
    return false;
  },
  'f7-bust'() {
    const h = hand();
    h.bust = !h.bust;
    save();
  },
  'f7-num'(el) {
    const h = hand();
    const v = Number(el.dataset.v);
    if (!h.nums.includes(v) && h.nums.length >= FLIP7_CARDS) return;
    toggle(h.nums, v);
    save();
  },
  'f7-mod'(el) {
    toggle(hand().mods, Number(el.dataset.v));
    save();
  },
  'f7-x2'() {
    const h = hand();
    h.x2 = !h.x2;
    save();
  },
  async 'f7-validate'(el, ctx) {
    const c = cur();
    const st = c.state;
    const names = c.players.map((p) => p.name);
    const issues = deckIssues(st.hands, names);
    if (issues.length && !(await confirmBox(`À vérifier :<br>• ${issues.map(esc).join('<br>• ')}<br><br>Valider quand même ?`, { ok: 'Valider' }))) return;
    st.rounds.push({ scores: st.hands.map(handScore), hands: st.hands });
    st.hands = c.players.map(blankHand);
    st.sel = 0;
    save();
    ctx.render();
    window.scrollTo(0, 0);

    const tot = totals(c);
    const best = Math.max(...tot);
    if (best >= TARGET) {
      const win = winnersOf(tot, 'max');
      if (win.length === 1) {
        await showModal({
          title: `🎯 ${TARGET} points atteints !`,
          body: `<p class="big"><strong>${esc(names[win[0]])}</strong> mène avec ${best} points.</p>`,
          buttons: [{ label: 'Voir le résultat', value: true, primary: true }],
        });
        await finishGame(c, tot, table(c), 'max', ctx);
        return false;
      }
      await alertBox(`Égalité en tête à ${best} points entre ${win.map((i) => esc(names[i])).join(' et ')} : on joue une manche de plus !`, 'Égalité');
    }
    await announce(c);
    return false;
  },
  async 'f7-undo'() {
    const st = cur().state;
    if (!(await confirmBox(`Revenir à la manche ${st.rounds.length} pour la corriger ?`, { ok: 'Corriger' }))) return;
    st.hands = st.rounds.pop().hands;
    st.sel = 0;
    save();
  },
  async 'f7-finish'(el, ctx) {
    const c = cur();
    const k = c.state.rounds.length;
    if (!(await confirmBox(`Terminer la partie après ${k} manche${k > 1 ? 's' : ''} ? La manche en cours de saisie ne sera pas comptée.`, { ok: 'Terminer' }))) return;
    await finishGame(c, totals(c), table(c), 'max', ctx);
    return false;
  },
};

export default {
  id: 'flip7',
  name: 'Flip 7',
  emoji: '7️⃣',
  theme: 'flip7',
  color: '#e0503a',
  min: 3,
  max: 18,
  rule: 'max',
  blurb: `Premier à ${TARGET} points · bonus Flip 7`,
  init: (n) => ({ sel: 0, rounds: [], hands: Array.from({ length: n }, blankHand) }),
  announce,
  render,
  actions,
};
