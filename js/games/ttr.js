// Les Aventuriers du Rail – Europe. Comptage de fin de partie détaillé,
// avec pré-remplissage possible des routes et des gares à partir d'une photo du plateau (IA).
import { data, save } from '../store.js';
import { esc, stepper, bump, avatar, confirmBox, alertBox, showModal } from '../ui.js';
import { scoreboard, finishGame } from './common.js';
import { getKey } from '../ai.js';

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

const blankPlayer = () => ({ r: { 1: 0, 2: 0, 3: 0, 4: 0, 6: 0, 8: 0 }, gares: 0, ok: '', ko: '', long: false, rest: '' });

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
Players' plastic train cars sit on routes between cities. Each route is a row of 1, 2, 3, 4, 6 or 8 rectangular spaces (no other lengths exist on this map).

Players in this game use these plastic colours: ${cols}.

For EACH of these colours:
- list every route covered by that colour's train cars: the two city names as printed on the map, and the route length (number of spaces = number of cars on it);
- list the cities where a station of that colour stands (stations are small plastic houses placed on a city).

Be careful:
- Do not confuse the colour printed on the empty route spaces of the map with the colour of the plastic cars placed on them.
- Double routes (two parallel routes between the same cities) are separate routes; report each one claimed.
- Tunnels and ferries count like any other route.
- A player has at most ${WAGONS} cars and ${STATIONS} stations.
- Report a colour with an empty route list if you see none of its cars.
- If part of the board is missing from the photo(s), cut off, blurry, in shadow or hidden, or if two colours are hard to tell apart, say so in "warnings".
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
            routes: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['from', 'to', 'length'],
                properties: { from: { type: 'string' }, to: { type: 'string' }, length: { type: 'integer' } },
              },
            },
            stations: { type: 'array', items: { type: 'string' }, description: 'names of the cities where a station of this colour stands' },
          },
        },
      },
      warnings: { type: 'array', items: { type: 'string' } },
    },
  };
}

/** Nom de ville normalisé (minuscules, sans accents ni espaces superflus) pour repérer les doublons */
const norm = (v) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Transforme la réponse de l'IA en comptages par joueur (colors[i] = couleur du joueur i) */
export function aggregateRoutes(result, colors) {
  const lengths = ROUTES.map(([len]) => len);
  return colors.map((id) => {
    const en = colorOf(id)?.en;
    const entries = (result.players || []).filter((x) => x.color === en);
    // Une même route peut apparaître sur plusieurs photos : on ne la compte qu'une fois
    // (un joueur ne peut pas prendre les deux voies d'une route double, donc pas de faux doublon).
    const seen = new Set();
    const all = entries.flatMap((x) => x.routes || []);
    const routes = all.filter((rt) => {
      const k = `${[norm(rt.from), norm(rt.to)].sort().join('|')}|${rt.length}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const dupes = all.length - routes.length;
    const counts = Object.fromEntries(lengths.map((len) => [len, 0]));
    const odd = [];
    routes.forEach((rt) => {
      if (lengths.includes(rt.length)) counts[rt.length]++;
      else odd.push(rt);
    });
    const stationList = entries.flatMap((x) => (Array.isArray(x.stations) ? x.stations : []));
    const stations =
      new Set(stationList.map(norm)).size + entries.reduce((s, x) => s + (Array.isArray(x.stations) ? 0 : Number(x.stations) || 0), 0);
    const wagons = lengths.reduce((s, len) => s + counts[len] * len, 0);
    return { found: entries.length > 0, routes, dupes, counts, odd, stations: Math.min(STATIONS, Math.max(0, stations)), rawStations: stations, wagons };
  });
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

  const aiInfo = p.ai
    ? `<details class="ai-found"><summary>🤖 ${p.ai.routes.length} route${p.ai.routes.length > 1 ? 's' : ''} détectée${p.ai.routes.length > 1 ? 's' : ''} sur la photo — à vérifier</summary>
        <ul class="small">${p.ai.routes.map((rt) => `<li>${esc(rt.from)} – ${esc(rt.to)} : <strong>${esc(rt.length)}</strong></li>`).join('') || '<li>Aucune</li>'}</ul></details>`
    : '';

  return `<section class="panel game-head">
      <div class="game-title"><span class="emoji" aria-hidden="true">🚂</span>
        <div><h2>Les Aventuriers du Rail</h2><p class="muted">Europe · décompte de fin de partie</p></div>
      </div>
    </section>
    ${photoPanel(cur)}
    ${tabs}
    <section class="panel" id="tt-card">
      <h3 class="with-avatar">${avatar(name)} ${esc(name)} ${col ? `<span class="muted small">${swatch(col, 'mini')}${col.label}</span>` : ''}</h3>
      ${aiInfo}

      <h4>🛤️ Routes posées</h4>
      <ul class="rows">${ROUTES.map(
        ([len, pts]) => `<li class="row-item">
          <span>Routes de <strong>${len}</strong> wagon${len > 1 ? 's' : ''} <span class="muted small">(${pts} pt${pts > 1 ? 's' : ''})</span></span>
          ${stepper({ act: 'tt-route', value: p.r[len], max: Math.floor(WAGONS / len), label: `routes de ${len} wagons`, attrs: `data-len="${len}"` })}
        </li>`,
      ).join('')}</ul>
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
        a.odd.length ? `${a.odd.length} route(s) de longueur impossible ignorée(s)` : '',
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
    <p class="muted small">Les routes et gares de chaque joueur seront remplacées. Vérifie ensuite chaque joueur (la liste des routes détectées est affichée), puis saisis les missions.</p>`;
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
      p.r = { ...a.counts };
      p.gares = a.stations;
      p.ai = { routes: a.routes, at: new Date().toISOString() };
    });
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
