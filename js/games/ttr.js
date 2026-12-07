// Les Aventuriers du Rail – Europe. Comptage de fin de partie détaillé,
// avec pré-remplissage possible des routes et des gares à partir d'une photo du plateau (IA).
import { data, save } from '../store.js';
import { esc, stepper, bump, avatar, confirmBox, alertBox, showModal } from '../ui.js';
import { scoreboard, finishGame } from './common.js';
import { getKey } from '../ai.js';
import { MAP_ROUTES, ROUTE_BY_ID, CITIES, findRoute, normCity, longestPath, chainOrder } from './ttr-map.js';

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

/** Couleurs des joueurs dans la boîte Europe */
export const TTR_COLORS = [
  { id: 'rouge', label: 'Rouge', en: 'red', hex: '#d32f2f' },
  { id: 'bleu', label: 'Bleu', en: 'blue', hex: '#1e5bd8' },
  { id: 'vert', label: 'Vert', en: 'green', hex: '#2e7d32' },
  { id: 'jaune', label: 'Jaune', en: 'yellow', hex: '#f2c200' },
  { id: 'noir', label: 'Noir', en: 'black', hex: '#222222' },
];
const colorOf = (id) => TTR_COLORS.find((c) => c.id === id);

const blankPlayer = () => ({ r: { 1: 0, 2: 0, 3: 0, 4: 0, 6: 0, 8: 0 }, gares: 0, ok: '', ko: '', long: false, rest: '', list: null });

/** Comptage par longueur à partir d'une liste de routes (identifiants de la carte) */
export function countsOf(list) {
  const counts = Object.fromEntries(ROUTES.map(([len]) => [len, 0]));
  (list || []).forEach((id) => {
    const r = ROUTE_BY_ID.get(id);
    if (r) counts[r.len]++;
  });
  return counts;
}
const sortRoutes = (list) => [...list].sort((x, y) => x.localeCompare(y, 'fr'));

const num = (v) => Math.max(0, Math.trunc(Number(v)) || 0);

export function detail(p) {
  const routes = ROUTES.reduce((s, [len, pts]) => s + (p.r[len] || 0) * pts, 0);
  const wagons = ROUTES.reduce((s, [len]) => s + (p.r[len] || 0) * len, 0);
  const gares = (STATIONS - p.gares) * STATION_PTS;
  const missions = num(p.ok) - num(p.ko);
  const long = p.long ? LONGEST_PTS : 0;
  return { routes, wagons, gares, missions, long, total: routes + gares + missions + long };
}

// ---------- Analyse de photo ----------

/** Consigne envoyée à l'IA avec la photo */
export function buildPrompt(colorIds, photos = 1) {
  const cols = colorIds.map((id) => colorOf(id).en).join(', ');
  const intro =
    photos > 1
      ? `These ${photos} photos show the SAME board of the game "Ticket to Ride: Europe" at the end of a game. Each photo shows a part of the board or another angle, and they may overlap.
Combine them into ONE answer: report each claimed route only once and each station only once, even if it is visible in several photos.`
      : 'This photo shows the board game "Ticket to Ride: Europe" at the end of a game.';
  return `${intro}
Players' plastic train cars sit on routes between cities. Players in this game use these plastic colours: ${cols}.

For EACH of these colours:
- list every route fully covered by that colour's train cars, using ONLY route names from the official list below (format "City A – City B (length)"; the length is the number of spaces, i.e. of cars on the route);
- list the cities where a station of that colour stands (stations are small plastic houses placed on a city), using only city names from the map.

Official list of ALL routes of the Europe map (no other route exists; two cities that are not linked in this list are NOT connected):
${MAP_ROUTES.map((r) => `- ${r.id}${r.double ? ' [double route: two parallel tracks]' : ''}`).join('\n')}

Be careful:
- Check that the two cities are really the two ends of the cars you see, and that the number of cars matches the length.
- Do not confuse the colour printed on the empty route spaces of the map with the colour of the plastic cars placed on them.
- On a double route, each track can belong to a different player.
- Tunnels and ferries count like any other route.
- A player has at most ${WAGONS} cars and ${STATIONS} stations.
- Report a colour with an empty route list if you see none of its cars.
- If you are unsure about a route, if part of the board is missing from the photo(s), cut off, blurry, in shadow or hidden, or if two colours are hard to tell apart, say so in "warnings".
- Write the warnings in short French sentences.`;
}

/** Schéma JSON imposé à la réponse de l'IA */
export function buildSchema(colorIds) {
  const enums = colorIds.map((id) => colorOf(id).en);
  return {
    type: 'object',
    additionalProperties: false,
    required: ['board_visible', 'players', 'warnings'],
    properties: {
      board_visible: { type: 'boolean', description: 'true if the whole board is visible and readable in the photo(s)' },
      players: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['color', 'routes', 'stations'],
          properties: {
            color: { type: 'string', enum: enums },
            routes: { type: 'array', items: { type: 'string', enum: MAP_ROUTES.map((r) => r.id) }, description: 'routes covered by this colour' },
            stations: { type: 'array', items: { type: 'string', enum: CITIES }, description: 'cities where a station of this colour stands' },
          },
        },
      },
      warnings: { type: 'array', items: { type: 'string' } },
    },
  };
}

/** Retrouve la route de la carte correspondant à ce que l'IA a répondu (identifiant, ou ancien format {from, to}) */
function toRoute(x) {
  if (typeof x === 'string') return ROUTE_BY_ID.get(x) || null;
  if (x && typeof x === 'object') {
    const r = findRoute(x.from, x.to);
    return r && (!x.length || x.length === r.len) ? r : null;
  }
  return null;
}

/** Transforme la réponse de l'IA en listes de routes par joueur (colors[i] = couleur du joueur i).
 *  Toute route qui n'existe pas sur la carte Europe est écartée (et signalée). */
export function aggregateRoutes(result, colors) {
  const out = colors.map((id) => {
    const en = colorOf(id)?.en;
    const entries = (result.players || []).filter((x) => x.color === en);
    const all = entries.flatMap((x) => x.routes || []);
    const list = [];
    const unknown = [];
    let dupes = 0;
    all.forEach((x) => {
      const r = toRoute(x);
      if (!r) unknown.push(typeof x === 'string' ? x : `${x?.from} – ${x?.to}`);
      else if (list.includes(r.id)) dupes++; // vue sur plusieurs photos
      else list.push(r.id);
    });
    const counts = countsOf(list);
    const cityNames = new Set(CITIES.map(normCity));
    const stationList = entries.flatMap((x) => (Array.isArray(x.stations) ? x.stations : []));
    const stations =
      new Set(stationList.map(normCity).filter((c) => cityNames.has(c))).size +
      entries.reduce((s, x) => s + (Array.isArray(x.stations) ? 0 : Number(x.stations) || 0), 0);
    const wagons = ROUTES.reduce((s, [len]) => s + counts[len] * len, 0);
    return { found: entries.length > 0, list: sortRoutes(list), routes: list, unknown, dupes, counts, stations: Math.min(STATIONS, Math.max(0, stations)), rawStations: stations, wagons, conflicts: [] };
  });
  // Une route simple ne peut appartenir qu'à un seul joueur
  out.forEach((a, i) =>
    a.list.forEach((id) => {
      if (ROUTE_BY_ID.get(id).double) return;
      if (out.some((b, j) => j !== i && b.list.includes(id))) a.conflicts.push(id);
    }),
  );
  return out;
}

// ---------- Affichage ----------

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

const swatch = (c, cls = '') => `<span class="swatch ${cls}" style="--sw:${c.hex}" aria-hidden="true"></span>`;

const hasKeyHint = () => (getKey() ? ' (enregistrée)' : ' (à configurer)');

/** Photos en attente d'analyse (gardées en mémoire seulement, pas dans la sauvegarde) */
export const MAX_PHOTOS = 4;
let shots = [];

function shotsHtml() {
  if (!shots.length) return '';
  return `<ul class="shots">${shots
    .map(
      (sh, k) => `<li><img src="data:image/jpeg;base64,${sh.data}" alt="Photo ${k + 1}">
        <button type="button" class="shot-del" data-act="tt-shot-del" data-k="${k}" aria-label="Retirer la photo ${k + 1}">✕</button></li>`,
    )
    .join('')}</ul>`;
}

function photoPanel(cur) {
  const st = cur.state;
  const ready = cur.players.every((_, i) => st.colors[i]);
  const rows = cur.players
    .map((pl, i) => {
      const btns = TTR_COLORS.map((c) => {
        const taken = st.colors.some((x, j) => j !== i && x === c.id);
        return `<button type="button" class="color-btn" style="--sw:${c.hex}" aria-pressed="${st.colors[i] === c.id}" ${taken ? 'disabled' : ''}
          data-act="tt-color" data-i="${i}" data-c="${c.id}" aria-label="${esc(pl.name)} : ${c.label}${taken ? ' (déjà prise)' : ''}" title="${c.label}"></button>`;
      }).join('');
      return `<li class="row-item"><span>${esc(pl.name)}</span><span class="colors">${btns}</span></li>`;
    })
    .join('');
  const body = st.photoOpen
    ? `<p class="muted small">1. Choisis la couleur de chaque joueur. 2. Prends le plateau en photo (en une ou plusieurs fois), bien de face, sans reflet. 3. Vérifie les routes et gares pré-remplies, puis ajoute les missions.</p>
      <ul class="rows">${rows}</ul>
      ${
        ready
          ? `${shotsHtml()}
            ${
              shots.length < MAX_PHOTOS
                ? `<label class="btn ${shots.length ? '' : 'primary'} block file-btn">📸 ${shots.length ? 'Ajouter une autre photo' : 'Prendre / choisir une photo du plateau'}
                    <input type="file" accept="image/*" multiple data-change="tt-photo" hidden></label>`
                : ''
            }
            ${
              shots.length
                ? `<button type="button" class="btn primary block" data-act="tt-analyse">🤖 Analyser ${shots.length > 1 ? `les ${shots.length} photos` : 'la photo'}</button>`
                : ''
            }
            <p class="muted small">Grand plateau ou petite photo ? Prends jusqu'à ${MAX_PHOTOS} photos qui se chevauchent un peu (ex. moitié gauche puis moitié droite) : les routes vues deux fois ne sont comptées qu'une fois.</p>`
          : '<p class="check bad">Choisis d\'abord la couleur de chaque joueur.</p>'
      }
      <button type="button" class="link" data-act="tt-key">🔑 Clé IA${hasKeyHint()}</button>`
    : '';
  return `<section class="panel ai-panel">
    <button type="button" class="bonus-toggle" data-act="tt-photo-toggle" aria-expanded="${Boolean(st.photoOpen)}">
      <span>📸 Compter les routes avec une photo <span class="muted small">(IA)</span></span><span aria-hidden="true">${st.photoOpen ? '▲' : '▼'}</span>
    </button>
    ${body}
  </section>`;
}

function stepperHtml(p) {
  return `<ul class="rows">${ROUTES.map(
    ([len, pts]) => `<li class="row-item">
      <span>Routes de <strong>${len}</strong> wagon${len > 1 ? 's' : ''} <span class="muted small">(${pts} pt${pts > 1 ? 's' : ''})</span></span>
      ${stepper({ act: 'tt-route', value: p.r[len], max: Math.floor(WAGONS / len), label: `routes de ${len} wagons`, attrs: `data-len="${len}"` })}
    </li>`,
  ).join('')}</ul>
  <button type="button" class="link" data-act="tt-list-on">📝 Saisir route par route (liste)</button>`;
}

/** Routes qu'un joueur peut encore ajouter : pas déjà dans sa liste, et pas une route simple déjà prise par un autre */
export function availableRoutes(st, i) {
  const mine = st.p[i].list || [];
  const others = st.p.flatMap((q, j) => (j !== i && Array.isArray(q.list) ? q.list : []));
  return MAP_ROUTES.filter((r) => !mine.includes(r.id) && (r.double || !others.includes(r.id)));
}

/** Nombre de routes posées (liste ou compteurs) */
export const routeCount = (p) => (Array.isArray(p.list) ? p.list.length : ROUTES.reduce((s, [len]) => s + (Number(p.r[len]) || 0), 0));

/** Plus long chemin de chaque joueur (null si le joueur n'est pas en saisie par liste) */
export function longestAll(st) {
  return st.p.map((p) => (Array.isArray(p.list) ? longestPath(p.list) : null));
}

/**
 * Attribue automatiquement le bonus du plus long chemin quand tous les joueurs sont en saisie par liste :
 * le ou les joueurs (ex æquo) ayant le chemin le plus long le reçoivent.
 */
export function updateLongest(st) {
  const all = longestAll(st);
  if (all.some((x) => !x)) return;
  const max = Math.max(0, ...all.map((x) => x.len));
  st.p.forEach((p, i) => {
    p.long = max > 0 && all[i].len === max;
  });
}

const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

function longestHtml(st, i) {
  const all = longestAll(st);
  const mine = all[i];
  if (!mine || !mine.len) return '';
  const known = all.filter(Boolean);
  const max = Math.max(...known.map((x) => x.len));
  const complete = known.length === all.length;
  const holders = all.map((x, j) => (x && x.len === max ? j : -1)).filter((j) => j >= 0);
  const verdict =
    mine.len === max
      ? holders.length > 1
        ? `🏆 Ex æquo pour le plus long chemin${complete ? '' : ' (pour l\'instant)'}`
        : `🏆 C'est le plus long chemin${complete ? '' : ' (pour l\'instant)'}`
      : `Le plus long chemin fait ${plural(max, 'wagon')} (${max - mine.len} de plus)`;
  return `<p class="check ${mine.len === max ? 'ok' : ''} longest">🛤️ Plus long chemin : <strong>${plural(mine.len, 'wagon')}</strong><br>
    <span class="small">${mine.cities.map(esc).join(' → ')}</span><br><span class="small">${verdict}</span></p>`;
}

function routeListHtml(st, i) {
  const p = st.p[i];
  const free = availableRoutes(st, i);
  const options = CITIES.map((city) => {
    const opts = free
      .filter((r) => r.a === city || r.b === city)
      .map((r) => {
        const other = r.a === city ? r.b : r.a;
        return `<option value="${esc(r.id)}">${esc(city)} → ${esc(other)} · ${r.len} wagon${r.len > 1 ? 's' : ''} · ${r.pts} pt${r.pts > 1 ? 's' : ''}</option>`;
      })
      .join('');
    return opts ? `<optgroup label="${esc(city)}">${opts}</optgroup>` : '';
  }).join('');
  const blocks = chainOrder(p.list);
  const items = blocks
    .map((b, k) => {
      const head =
        blocks.length > 1
          ? `<li class="route-net muted small">Réseau ${k + 1} · ${plural(b.steps.length, 'route')} · ${plural(b.wagons, 'wagon')}</li>`
          : '';
      return (
        head +
        b.steps
          .map(
            (r, j) => `<li class="row-item route-item${j > 0 && b.steps[j - 1].to !== r.from ? ' route-jump' : ''}"><span>${esc(r.from)} → ${esc(r.to)} <span class="muted small">${plural(r.len, 'wagon')}</span></span>
        <span class="route-pts"><strong>${r.pts} pt${r.pts > 1 ? 's' : ''}</strong>
        <button type="button" class="icon-btn danger" data-act="tt-route-del" data-id="${esc(r.id)}" aria-label="Retirer ${esc(r.from)} – ${esc(r.to)}">✕</button></span></li>`,
          )
          .join('')
      );
    })
    .join('');
  return `${p.ai ? '<p class="muted small">🤖 Liste pré-remplie par l\'IA : compare-la au plateau, retire ✕ les routes en trop et ajoute celles qui manquent.</p>' : ''}
    ${longestHtml(st, i)}
    <ul class="rows route-list">${items || '<li class="row-item muted small">Aucune route pour l\'instant.</li>'}</ul>
    <label class="sr-only" for="tt-add">Ajouter une route</label>
    <select id="tt-add" class="route-add" data-change="tt-route-add">
      <option value="">➕ Ajouter une route… (choisis la ville de départ)</option>${options}
    </select>
    <button type="button" class="link" data-act="tt-list-off">🔢 Revenir à la saisie par longueur</button>`;
}

function render(cur) {
  const st = cur.state;
  if (!st.colors) st.colors = cur.players.map(() => null);
  const n = cur.players.length;
  const sel = st.sel;
  const p = st.p[sel];
  const d = detail(p);
  const name = cur.players[sel].name;
  const col = colorOf(st.colors[sel]);

  const tabs = `<div class="ptabs" role="tablist" aria-label="Joueurs">${cur.players
    .map((pl, i) => {
      const c = colorOf(st.colors[i]);
      return `<button type="button" role="tab" class="ptab" aria-selected="${i === sel}" data-act="tt-sel" data-i="${i}">
        <span>${c ? swatch(c, 'mini') : ''}${esc(pl.name)}</span><small data-out="tt-tot-${i}">${detail(st.p[i]).total} pts</small></button>`;
    })
    .join('')}</div>`;

  const rest = String(p.rest ?? '').trim();
  const expected = rest === '' ? null : WAGONS - num(rest);
  const wagonCheck =
    expected === null
      ? `<p class="check ${d.wagons > WAGONS ? 'bad' : 'ok'}">🚃 Wagons posés : ${d.wagons} / ${WAGONS} → <strong>${d.routes} pts</strong></p>`
      : d.wagons === expected
        ? `<p class="check ok">✅ ${d.wagons} wagons posés, cohérent avec les ${num(rest)} restants → <strong>${d.routes} pts</strong></p>`
        : `<p class="check bad">⚠️ Routes saisies : ${d.wagons} wagons, mais ${num(rest)} restants ⇒ ${expected} posés. Écart de ${Math.abs(d.wagons - expected)} : vérifie les routes.</p>`;


  return `<section class="panel game-head">
      <div class="game-title"><span class="emoji" aria-hidden="true">🚂</span>
        <div><h2>Les Aventuriers du Rail</h2><p class="muted">Europe · décompte de fin de partie</p></div>
      </div>
    </section>
    ${photoPanel(cur)}
    ${tabs}
    <section class="panel" id="tt-card">
      <h3 class="with-avatar">${avatar(name)} ${esc(name)} ${col ? `<span class="muted small">${swatch(col, 'mini')}${col.label}</span>` : ''} <span class="muted small route-count">· ${plural(routeCount(p), 'route')}</span></h3>

      <h4>🛤️ Routes posées</h4>
      ${Array.isArray(p.list) ? routeListHtml(st, sel) : stepperHtml(p)}
      <div class="row-item"><label for="tt-rest">Wagons qui lui restent <span class="muted small">(vérification)</span></label>
        <input id="tt-rest" class="num" type="number" inputmode="numeric" min="0" max="${WAGONS}" placeholder="?" data-input="tt-rest" value="${esc(p.rest ?? '')}">
      </div>
      <div data-out="tt-check">${wagonCheck}</div>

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
      ${st.p.every((q) => Array.isArray(q.list)) ? `<p class="muted small">Attribué automatiquement d'après les listes de routes (touche le bouton pour corriger).</p>` : ''}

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

/** Récapitulatif de l'analyse, avant pré-remplissage */
export function summaryHtml(players, colors, agg, result) {
  const rows = players
    .map((pl, i) => {
      const a = agg[i];
      const col = colorOf(colors[i]);
      const pts = ROUTES.reduce((s, [len, p]) => s + a.counts[len] * p, 0);
      const warn = [
        !a.found ? 'aucun wagon trouvé' : '',
        a.wagons > WAGONS ? `${a.wagons} wagons, c'est plus que ${WAGONS} !` : '',
        a.unknown.length ? `${a.unknown.length} route(s) inexistante(s) sur la carte ignorée(s) : ${a.unknown.join(', ')}` : '',
        a.conflicts.length ? `aussi attribuée(s) à un autre joueur : ${a.conflicts.join(', ')}` : '',
        a.dupes ? `${a.dupes} route(s) vue(s) sur plusieurs photos, comptée(s) une fois` : '',
        a.rawStations > STATIONS ? `${a.rawStations} gares vues, ramené à ${STATIONS}` : '',
      ].filter(Boolean);
      return `<li class="row-item ai-sum"><span>${swatch(col, 'mini')}<strong>${esc(pl.name)}</strong><br>
        <span class="muted small">${a.routes.length} routes · ${a.wagons} wagons · ${a.stations} gare${a.stations > 1 ? 's' : ''}</span>
        ${warn.length ? `<br><span class="bad-text small">⚠️ ${esc(warn.join(' · '))}</span>` : ''}</span>
        <strong>${pts} pts</strong></li>`;
    })
    .join('');
  const warnings = [...(result.board_visible ? [] : ["Le plateau n'est pas entièrement visible sur la ou les photos."]), ...(result.warnings || [])];
  return `<ul class="rows">${rows}</ul>
    ${warnings.length ? `<p class="check bad small">${warnings.map(esc).join('<br>')}</p>` : ''}
    <p class="muted small">Les routes et gares de chaque joueur seront remplacées. Vérifie ensuite la liste des routes de chaque joueur (✕ pour retirer, ➕ pour ajouter), puis saisis les missions.</p>`;
}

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
  async 'tt-list-on'() {
    const p = player();
    const has = ROUTES.some(([len]) => p.r[len]);
    if (has && !(await confirmBox('Passer à la saisie route par route ? Les compteurs actuels seront remis à zéro : tu ajouteras chaque route depuis la liste.', { ok: 'Oui' }))) return;
    p.list = [];
    p.r = countsOf(p.list);
    save();
  },
  'tt-list-off'() {
    const p = player();
    p.list = null; // on garde les compteurs tels quels
    save();
  },
  'tt-route-add'(el) {
    const p = player();
    const id = el.value;
    if (!id || !ROUTE_BY_ID.has(id) || !Array.isArray(p.list) || p.list.includes(id)) return;
    p.list = [...p.list, id];
    p.r = countsOf(p.list);
    updateLongest(cur().state);
    save();
  },
  'tt-route-del'(el) {
    const p = player();
    if (!Array.isArray(p.list)) return;
    p.list = p.list.filter((id) => id !== el.dataset.id);
    p.r = countsOf(p.list);
    updateLongest(cur().state);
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
  'tt-rest'(el) {
    player().rest = el.value;
    save();
  },
  'tt-long'() {
    const p = player();
    p.long = !p.long;
    save();
  },
  'tt-photo-toggle'() {
    const st = cur().state;
    st.photoOpen = !st.photoOpen;
    save();
  },
  'tt-color'(el) {
    const st = cur().state;
    const i = Number(el.dataset.i);
    st.colors[i] = st.colors[i] === el.dataset.c ? null : el.dataset.c;
    save();
  },
  async 'tt-key'() {
    const ai = await import('../ai.js');
    await ai.keyDialog();
  },
  async 'tt-photo'(el) {
    const files = [...(el.files || [])];
    el.value = '';
    if (!files.length) return false;
    const ai = await import('../ai.js');
    const room = MAX_PHOTOS - shots.length;
    const close = ai.busyOverlay('Préparation des photos…');
    try {
      for (const file of files.slice(0, room)) shots.push(await ai.photoToBase64(file));
    } catch {
      close();
      await alertBox("Impossible de lire cette image. Essaie avec une photo JPEG ou PNG.", 'Photo illisible');
      return;
    }
    close();
    if (files.length > room) await alertBox(`${MAX_PHOTOS} photos maximum : les photos en trop n'ont pas été ajoutées.`, 'Trop de photos');
  },
  'tt-shot-del'(el) {
    shots.splice(Number(el.dataset.k), 1);
  },
  async 'tt-analyse'(el, ctx) {
    if (!shots.length) return;
    const ai = await import('../ai.js');
    if (!ai.getKey() && !(await ai.keyDialog())) return;
    const c = cur();
    const colors = c.state.colors;
    const close = ai.busyOverlay(shots.length > 1 ? `L'IA compte les wagons sur ${shots.length} photos…` : "L'IA compte les wagons…");
    let result;
    try {
      result = await ai.analyseImage({ images: shots.map((sh) => sh.data), prompt: buildPrompt(colors, shots.length), schema: buildSchema(colors) });
    } catch (err) {
      close();
      await alertBox(esc(err.message), 'Analyse impossible');
      return;
    }
    close();
    const agg = aggregateRoutes(result, colors);
    const ok = await showModal({
      title: "🤖 Résultat de l'analyse",
      body: summaryHtml(c.players, colors, agg, result),
      buttons: [
        { label: 'Annuler', value: false },
        { label: 'Pré-remplir', value: true, primary: true },
      ],
      dismissValue: false,
    });
    if (!ok) return;
    agg.forEach((a, i) => {
      const p = c.state.p[i];
      p.list = [...a.list];
      p.r = countsOf(p.list);
      p.gares = a.stations;
      p.ai = { at: new Date().toISOString() };
    });
    updateLongest(c.state);
    shots = [];
    c.state.sel = 0;
    c.state.photoOpen = false;
    save();
    ctx.render();
    document.getElementById('tt-card')?.scrollIntoView({ block: 'start' });
    return false;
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
  blurb: 'Version Europe · décompte détaillé ou par photo',
  init: (n) => ({ sel: 0, p: Array.from({ length: n }, blankPlayer), colors: Array.from({ length: n }, () => null), photoOpen: false }),
  announce: null,
  render,
  actions,
};
