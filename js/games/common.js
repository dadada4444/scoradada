// Fonctions communes à tous les jeux : donneur, classement, fin de partie.
import { data, save } from '../store.js';
import { esc, showModal } from '../ui.js';

/** Index du joueur qui distribue la manche `round` (1, 2, 3…) */
export const dealerIdx = (cur, round) => (cur.firstDealer + round - 1) % cur.players.length;

/** Ordre des joueurs autour de la table en commençant par `start` */
export const seatOrder = (n, start) => Array.from({ length: n }, (_, k) => (start + k) % n);

/** Classement avec gestion des ex æquo. rule = 'max' (plus haut gagne) ou 'min' */
export function ranking(players, totals, rule) {
  const arr = players.map((p, i) => ({ ...p, i, total: totals[i] }));
  arr.sort((a, b) => (rule === 'min' ? a.total - b.total : b.total - a.total));
  arr.forEach((x, k) => {
    x.rank = k > 0 && x.total === arr[k - 1].total ? arr[k - 1].rank : k + 1;
  });
  return arr;
}

export const medal = (rank) => ['🥇', '🥈', '🥉'][rank - 1] || `${rank}<sup>e</sup>`;

export function winnersOf(totals, rule) {
  const best = rule === 'min' ? Math.min(...totals) : Math.max(...totals);
  return totals.map((t, i) => (t === best ? i : -1)).filter((i) => i >= 0);
}

export function boardList(players, totals, rule) {
  return ranking(players, totals, rule)
    .map(
      (x) => `<li class="${x.rank === 1 ? 'lead' : ''}">
        <span class="rank">${medal(x.rank)}</span>
        <span class="grow">${esc(x.name)}</span>
        <strong>${x.total}</strong>
      </li>`,
    )
    .join('');
}

/** Tableau détaillé : tbl = { rows: [{ label, values }], totals } */
export function detailTable(players, tbl, firstCol = 'Manche') {
  return `<div class="table-wrap"><table class="scores">
    <thead><tr><th scope="col">${firstCol}</th>${players.map((p) => `<th scope="col">${esc(p.name)}</th>`).join('')}</tr></thead>
    <tbody>${tbl.rows
      .map((r) => `<tr><th scope="row">${esc(r.label)}</th>${r.values.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`)
      .join('')}</tbody>
    <tfoot><tr><th scope="row">Total</th>${tbl.totals.map((v) => `<td>${esc(v)}</td>`).join('')}</tr></tfoot>
  </table></div>`;
}

let showDetail = false;

/** Bloc « Classement » affiché sous chaque jeu en cours */
export function scoreboard(cur, totals, rule, tbl) {
  const hasDetail = tbl && tbl.rows.length > 0;
  return `<section class="panel">
    <h3>Classement</h3>
    <ol class="board" data-out="board">${boardList(cur.players, totals, rule)}</ol>
    ${rule === 'min' ? '<p class="muted small">Le plus petit score gagne.</p>' : ''}
    ${hasDetail ? `<button type="button" class="link" data-act="ui-detail" aria-expanded="${showDetail}">${showDetail ? '▲ Masquer' : '▼ Voir'} le détail des manches</button>` : ''}
    ${hasDetail && showDetail ? `<div data-out="detail">${detailTable(cur.players, tbl, tbl.head || 'Manche')}</div>` : ''}
  </section>`;
}

export const commonActions = {
  'ui-detail'() {
    showDetail = !showDetail;
  },
};

/** Popup « qui distribue ». Avec `roulette`, on fait défiler les noms avant le tirage au sort. */
export function announceDealer(cur, round, title, sub, roulette = false) {
  const dealer = cur.players[dealerIdx(cur, round)].name;
  const names = cur.players.map((p) => p.name);
  return showModal({
    title,
    body: `<p class="dealer-pop" aria-hidden="true">🃏</p>
      ${roulette ? '<p class="muted">Tirage au sort du premier donneur…</p>' : ''}
      <p class="big"><strong class="roulette">${esc(roulette ? names[0] : dealer)}</strong></p>
      <p class="big">distribue</p>
      ${sub ? `<p class="muted">${esc(sub)}</p>` : ''}`,
    buttons: [{ label: "C'est parti !", value: true, primary: true }],
    onOpen: roulette
      ? (wrap) => {
          const el = wrap.querySelector('.roulette');
          if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            el.textContent = dealer;
            return;
          }
          let k = 0;
          const iv = setInterval(() => {
            el.textContent = names[k++ % names.length];
            if (k >= 18) {
              clearInterval(iv);
              el.textContent = dealer;
              el.classList.add('picked');
            }
          }, 85);
        }
      : null,
  });
}

/** Enregistre la partie terminée dans l'historique et affiche le podium */
export async function finishGame(cur, totals, tbl, rule, ctx) {
  const win = winnersOf(totals, rule);
  const record = {
    id: cur.id,
    type: cur.type,
    date: new Date().toISOString(),
    players: cur.players,
    totals,
    rule,
    winners: win.map((i) => cur.players[i].id),
    table: tbl,
  };
  data.games.unshift(record);
  data.current = null;
  save();
  const names = win.map((i) => esc(cur.players[i].name)).join(' & ');
  if (location.hash !== '#/resultats') location.hash = '#/resultats';
  ctx.render();
  await showModal({
    title: '🏆 Fin de la partie !',
    body: `<p class="big">Victoire de <strong>${names}</strong></p>
      <ol class="board">${boardList(cur.players, totals, rule)}</ol>`,
    buttons: [{ label: 'Bravo !', value: true, primary: true }],
  });
}
