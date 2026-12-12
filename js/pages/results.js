// Page « Résultats » : historique des parties, vainqueurs et statistiques, avec filtres.
import { data, save } from '../store.js';
import { GAMES, gameInfo } from '../games/index.js';
import { esc, confirmBox } from '../ui.js';
import { ranking, medal, detailTable } from '../games/common.js';

const filter = { player: '', game: '' };
const open = new Set();

function knownPlayers() {
  const m = new Map();
  data.players.forEach((p) => m.set(p.id, p.name));
  data.games.forEach((g) => g.players.forEach((p) => !m.has(p.id) && m.set(p.id, p.name)));
  return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export function render() {
  const games = data.games.filter(
    (g) => (!filter.game || g.type === filter.game) && (!filter.player || g.players.some((p) => p.id === filter.player)),
  );

  const stats = new Map();
  games.forEach((g) =>
    g.players.forEach((p) => {
      const s = stats.get(p.id) || { name: p.name, played: 0, wins: 0 };
      s.played += 1;
      if (g.winners.includes(p.id)) s.wins += 1;
      stats.set(p.id, s);
    }),
  );
  let rows = [...stats.entries()];
  if (filter.player) rows = rows.filter(([id]) => id === filter.player);
  rows.sort((a, b) => b[1].wins - a[1].wins || b[1].wins / b[1].played - a[1].wins / a[1].played || a[1].name.localeCompare(b[1].name, 'fr'));

  const filters = `<section class="panel">
    <h2>Résultats</h2>
    <div class="filters">
      <label>Joueur
        <select data-change="res-filter" data-key="player">
          <option value="">Tous</option>
          ${knownPlayers().map((p) => `<option value="${p.id}" ${filter.player === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
        </select>
      </label>
      <label>Jeu
        <select data-change="res-filter" data-key="game">
          <option value="">Tous</option>
          ${Object.values(GAMES).map((g) => `<option value="${g.id}" ${filter.game === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
        </select>
      </label>
    </div>
  </section>`;

  if (!games.length) {
    return `${filters}<section class="panel"><p class="empty">${data.games.length ? 'Aucune partie pour ce filtre.' : 'Aucune partie terminée pour l’instant. À vos cartes !'}</p></section>`;
  }

  const statsHtml = `<section class="panel">
    <h3>🏆 Victoires</h3>
    <table class="stats">
      <thead><tr><th scope="col">Joueur</th><th scope="col">Victoires</th><th scope="col">Parties</th><th scope="col">%</th></tr></thead>
      <tbody>${rows
        .map(
          ([, s], k) => `<tr><td>${k === 0 && s.wins > 0 ? '👑 ' : ''}${esc(s.name)}</td><td><strong>${s.wins}</strong></td><td>${s.played}</td><td>${Math.round((100 * s.wins) / s.played)}%</td></tr>`,
        )
        .join('')}</tbody>
    </table>
  </section>`;

  const list = `<h3 class="on-bg">Dernières parties (${games.length})</h3>
  <ul class="games">${games.map(gameItem).join('')}</ul>`;

  return filters + statsHtml + list;
}

function gameItem(g) {
  const info = gameInfo(g.type);
  const rule = g.rule || info.rule;
  const isOpen = open.has(g.id);
  const winners = g.players.filter((p) => g.winners.includes(p.id)).map((p) => esc(p.name)).join(' & ');
  const rk = ranking(g.players, g.totals, rule);
  return `<li class="game-item" style="--stripe:${info.color}">
    <button type="button" class="game-item-head" data-act="res-open" data-id="${g.id}" aria-expanded="${isOpen}">
      <span class="gi-top"><span>${info.emoji} ${esc(info.name)}</span><span class="gi-date">${fmtDate(g.date)}</span></span>
      <span class="gi-win">👑 <strong>${winners}</strong></span>
      <span class="gi-scores">${rk.map((x) => `<span class="chip">${medal(x.rank)} ${esc(x.name)} ${x.total}</span>`).join('')}</span>
    </button>
    ${
      isOpen
        ? `<div class="game-item-body">
            ${g.table ? detailTable(g.players, g.table, g.table.head || (info.id === 'ttr' ? 'Points' : 'Manche')) : ''}
            <button type="button" class="btn ghost danger block" data-act="res-del" data-id="${g.id}">🗑 Supprimer cette partie</button>
          </div>`
        : ''
    }
  </li>`;
}

export const actions = {
  'res-filter'(el) {
    filter[el.dataset.key] = el.value;
  },
  'res-open'(el) {
    const id = el.dataset.id;
    if (open.has(id)) open.delete(id);
    else open.add(id);
  },
  async 'res-del'(el) {
    if (!(await confirmBox('Supprimer définitivement cette partie de l’historique ?', { ok: 'Supprimer', danger: true }))) return;
    data.games = data.games.filter((g) => g.id !== el.dataset.id);
    save();
  },
};
