// Les Aventuriers du Rail – Europe. Comptage de fin de partie détaillé.
import { data, save } from '../store.js';
import { esc, stepper, bump, avatar, confirmBox } from '../ui.js';
import { scoreboard, finishGame } from './common.js';

/** [longueur de la route, points] */
export const ROUTES = [
  [1, 1],
  [2, 2],
  [3, 4],
  [4, 7],
  [6, 15],
  [8, 21],
];
export const WAGONS = 45;
export const STATIONS = 3;
export const STATION_PTS = 4;
export const LONGEST_PTS = 10;

const blankPlayer = () => ({ r: { 1: 0, 2: 0, 3: 0, 4: 0, 6: 0, 8: 0 }, gares: 0, ok: '', ko: '', long: false });

const num = (v) => Math.max(0, Math.trunc(Number(v)) || 0);

export function detail(p) {
  const routes = ROUTES.reduce((s, [len, pts]) => s + (p.r[len] || 0) * pts, 0);
  const wagons = ROUTES.reduce((s, [len]) => s + (p.r[len] || 0) * len, 0);
  const gares = (STATIONS - p.gares) * STATION_PTS;
  const missions = num(p.ok) - num(p.ko);
  const long = p.long ? LONGEST_PTS : 0;
  return { routes, wagons, gares, missions, long, total: routes + gares + missions + long };
}

const totals = (cur) => cur.state.p.map((p) => detail(p).total);

function table(cur) {
  const d = cur.state.p.map(detail);
  return {
    rows: [
      { label: 'Routes', values: d.map((x) => x.routes) },
      { label: 'Gares', values: d.map((x) => x.gares) },
      { label: 'Missions', values: d.map((x) => x.missions) },
      { label: 'Plus long chemin', values: d.map((x) => x.long) },
    ],
    totals: d.map((x) => x.total),
  };
}

function render(cur) {
  const st = cur.state;
  const n = cur.players.length;
  const sel = st.sel;
  const p = st.p[sel];
  const d = detail(p);
  const name = cur.players[sel].name;

  const tabs = `<div class="ptabs" role="tablist" aria-label="Joueurs">${cur.players
    .map(
      (pl, i) => `<button type="button" role="tab" class="ptab" aria-selected="${i === sel}" data-act="tt-sel" data-i="${i}">
        ${esc(pl.name)}<small data-out="tt-tot-${i}">${detail(st.p[i]).total} pts</small></button>`,
    )
    .join('')}</div>`;

  return `<section class="panel game-head">
      <div class="game-title"><span class="emoji" aria-hidden="true">🚂</span>
        <div><h2>Les Aventuriers du Rail</h2><p class="muted">Europe · décompte de fin de partie</p></div>
      </div>
    </section>
    ${tabs}
    <section class="panel" id="tt-card">
      <h3 class="with-avatar">${avatar(name)} ${esc(name)}</h3>

      <h4>🛤️ Routes posées</h4>
      <ul class="rows">${ROUTES.map(
        ([len, pts]) => `<li class="row-item">
          <span>Routes de <strong>${len}</strong> wagon${len > 1 ? 's' : ''} <span class="muted small">(${pts} pt${pts > 1 ? 's' : ''})</span></span>
          ${stepper({ act: 'tt-route', value: p.r[len], max: Math.floor(WAGONS / len), label: `routes de ${len} wagons`, attrs: `data-len="${len}"` })}
        </li>`,
      ).join('')}</ul>
      <p class="check ${d.wagons > WAGONS ? 'bad' : 'ok'}">🚃 Wagons posés : ${d.wagons} / ${WAGONS} → <strong>${d.routes} pts</strong></p>

      <h4>🏠 Gares</h4>
      <div class="row-item"><span>Gares utilisées</span>
        ${stepper({ act: 'tt-gares', value: p.gares, max: STATIONS, label: 'gares utilisées' })}
      </div>
      <p class="muted small">${STATIONS - p.gares} gare${STATIONS - p.gares > 1 ? 's' : ''} conservée${STATIONS - p.gares > 1 ? 's' : ''} × ${STATION_PTS} = <strong>${d.gares} pts</strong></p>

      <h4>🎫 Missions</h4>
      <div class="row-item"><label for="tt-ok">Points des missions réussies</label>
        <input id="tt-ok" class="num" type="number" inputmode="numeric" min="0" placeholder="0" data-input="tt-ok" value="${esc(p.ok)}">
      </div>
      <div class="row-item"><label for="tt-ko">Points des missions ratées <span class="muted small">(retirés)</span></label>
        <input id="tt-ko" class="num" type="number" inputmode="numeric" min="0" placeholder="0" data-input="tt-ko" value="${esc(p.ko)}">
      </div>

      <h4>🏆 Bonus</h4>
      <button type="button" class="choice block" aria-pressed="${p.long}" data-act="tt-long">Plus long chemin continu (+${LONGEST_PTS})</button>

      <div class="total-line" data-out="tt-sum">
        <span>Total de ${esc(name)}</span><strong>${d.total} pts</strong>
      </div>
      ${sel < n - 1 ? `<button type="button" class="btn block" data-act="tt-sel" data-i="${sel + 1}">Joueur suivant : ${esc(cur.players[sel + 1].name)} →</button>` : ''}
    </section>
    ${scoreboard(cur, totals(cur), 'max', table(cur))}
    <button type="button" class="btn primary block" data-act="tt-finish">🏁 Terminer la partie</button>`;
}

const cur = () => data.current;
const player = () => cur().state.p[cur().state.sel];

const actions = {
  'tt-sel'(el, ctx) {
    cur().state.sel = Number(el.dataset.i);
    save();
    ctx.render();
    document.getElementById('tt-card')?.scrollIntoView({ block: 'start' });
    return false;
  },
  'tt-route'(el) {
    const p = player();
    const len = Number(el.dataset.len);
    p.r[len] = bump(el, p.r[len], 0, Math.floor(WAGONS / len));
    save();
  },
  'tt-gares'(el) {
    const p = player();
    p.gares = bump(el, p.gares, 0, STATIONS);
    save();
  },
  'tt-ok'(el) {
    player().ok = el.value;
    save();
  },
  'tt-ko'(el) {
    player().ko = el.value;
    save();
  },
  'tt-long'() {
    const p = player();
    p.long = !p.long;
    save();
  },
  async 'tt-finish'(el, ctx) {
    if (!(await confirmBox('Tous les scores sont saisis ? La partie va être enregistrée.', { ok: 'Terminer' }))) return;
    const c = cur();
    await finishGame(c, totals(c), table(c), 'max', ctx);
    return false;
  },
};

export default {
  id: 'ttr',
  name: 'Les Aventuriers du Rail',
  emoji: '🚂',
  theme: 'trains',
  color: '#a4161a',
  min: 2,
  max: 5,
  rule: 'max',
  blurb: 'Version Europe · décompte détaillé',
  init: (n) => ({ sel: 0, p: Array.from({ length: n }, blankPlayer) }),
  announce: null,
  render,
  actions,
};
