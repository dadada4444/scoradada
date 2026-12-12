// Dice Forge (+ extension Rébellion : module Déesse ou module Titans) – décompte de fin de partie.
// Points de gloire = piste de gloire (0 à 99) + 100 par jeton « 100 » + points des cartes exploit
// (+ allégeance du module Titans : bonus côté loyauté, malus côté rébellion).
// Chaque joueur peut prendre 1 à 4 photos : l'IA lit la piste, les jetons et les cartes, puis on corrige.
import { data, save } from '../store.js';
import { esc, avatar, stepper, bump, confirmBox, alertBox, showModal } from '../ui.js';
import { scoreboard, finishGame } from './common.js';
import { getKey } from '../ai.js';

export const MODES = [
  { id: 'base', label: 'Jeu de base', short: 'Base' },
  { id: 'deesse', label: 'Rébellion – Déesse', short: 'Déesse' },
  { id: 'titans', label: 'Rébellion – Titans', short: 'Titans' },
];
const modeOf = (id) => MODES.find((m) => m.id === id) || MODES[0];

/** Nombre de manches selon le nombre de joueurs */
export const roundsFor = (n) => (n === 3 ? 10 : 9);

export const FIELDS = [
  { k: 'track', label: 'Piste de gloire', hint: '0 à 99' },
  { k: 'tokens', label: 'Jetons 100', hint: 'nombre de jetons', mult: 100 },
  { k: 'cards', label: 'Cartes exploit', hint: 'somme des points' },
  { k: 'titan', label: 'Allégeance Titans', hint: '+ loyal / − rebelle', titans: true, signed: true },
  { k: 'direct', label: 'Total direct', hint: 'facultatif : remplace le calcul' },
];
export const fieldsFor = (mode) => FIELDS.filter((f) => !f.titans || mode === 'titans');

export const blankPlayer = () => ({ track: '', tokens: '', cards: '', titan: '', direct: '', cardList: null, warnings: [] });

const toNum = (v) => {
  const n = Number(String(v ?? '').replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? Math.round(n) : 0;
};
const isSet = (v) => String(v ?? '').trim() !== '';

/** Détail des points d'un joueur */
export function detail(p, mode = 'base') {
  const track = toNum(p.track);
  const tokens = toNum(p.tokens) * 100;
  const cards = toNum(p.cards);
  const titan = mode === 'titans' ? toNum(p.titan) : 0;
  const computed = track + tokens + cards + titan;
  const direct = isSet(p.direct) ? toNum(p.direct) : null;
  return { track, tokens, cards, titan, computed, direct, total: direct ?? computed };
}

export const totals = (c) => c.state.p.map((p) => detail(p, c.state.mode).total);

export function table(c) {
  const mode = c.state.mode;
  const ds = c.state.p.map((p) => detail(p, mode));
  const rows = [
    { label: 'Piste de gloire', values: ds.map((d) => d.track) },
    { label: 'Jetons 100', values: ds.map((d) => d.tokens) },
    { label: 'Cartes exploit', values: ds.map((d) => d.cards) },
  ];
  if (mode === 'titans') rows.push({ label: 'Allégeance Titans', values: ds.map((d) => (d.titan > 0 ? `+${d.titan}` : d.titan)) });
  if (ds.some((d) => d.direct !== null)) rows.push({ label: 'Total saisi à la main', values: ds.map((d) => (d.direct === null ? '–' : d.direct)) });
  return { head: modeOf(mode).label, rows, totals: ds.map((d) => d.total) };
}

// ---------- Analyse des photos (IA) ----------

export function buildPrompt(mode, photos = 1) {
  return `${photos > 1 ? `These ${photos} photos all show the end-of-game material of ONE player` : 'This photo shows the end-of-game material of ONE player'} of the board game "Dice Forge"${mode === 'titans' ? ' (Rebellion expansion, Titans module)' : mode === 'deesse' ? ' (Rebellion expansion, Goddess module)' : ''}.
Read the player's Glory Points:
1. "track_points": the position of the player's marker on the Glory Point track of their Hero Inventory (0 to 99). If the track is split into a tens track and a units track, the value is tens × 10 + units. null if not visible.
2. "tokens_100": how many "100" Glory Point tokens the player has (each is worth 100 points). 0 if none is visible.
3. "cards": every Heroic Feat card (exploit card) the player owns, with the Glory Points printed on it (the number in the laurel / glory symbol, NOT the cost in Sun or Moon shards). List each DIFFERENT card once, with "count" = how many copies of it the player owns (a card visible on several photos is still one copy). "points" is the Glory Points of ONE copy. Use 0 for a card that shows no Glory Points.
   For each card also give "photo" (the number of the photo where the card is best visible, starting at 1) and "box_2d": the box of the whole card in that photo as [ymin, xmin, ymax, xmax], normalized from 0 to 1000.
${mode === 'titans' ? '4. "titan_points": if the Titans board is visible, the points given by this player\'s Allegiance token: positive if it is in the loyalty zone, negative in the rebellion zone. null if you cannot tell.\n' : ''}If something is blurry, hidden, cut off or uncertain, say so in "warnings" (in French).`;
}

export function buildSchema(mode) {
  const props = {
    track_points: { type: 'integer', nullable: true, description: 'Glory track position, 0-99, or null' },
    tokens_100: { type: 'integer', description: 'Number of 100-point tokens' },
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Card name or short description (French if possible)' },
          points: { type: 'integer', description: 'Glory Points of one copy' },
          count: { type: 'integer', description: 'Number of copies owned' },
          photo: { type: 'integer', description: 'Photo number (1-based) where the card is best visible' },
          box_2d: { type: 'array', items: { type: 'integer' }, description: '[ymin, xmin, ymax, xmax] normalized 0-1000' },
        },
        required: ['name', 'points', 'count', 'photo', 'box_2d'],
      },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  };
  if (mode === 'titans') props.titan_points = { type: 'integer', nullable: true, description: 'Allegiance points, signed, or null' };
  return { type: 'object', properties: props, required: ['tokens_100', 'cards', 'warnings'] };
}

/** Transforme la réponse de l'IA en valeurs pour les champs du joueur */
export function fromAi(result, mode) {
  // une tuile par carte différente (les exemplaires identiques sont regroupés)
  const cards = [];
  for (const c of Array.isArray(result.cards) ? result.cards : []) {
    const card = {
      name: String(c.name || 'Carte').slice(0, 60),
      points: Math.max(0, Math.round(Number(c.points) || 0)),
      qty: Math.max(1, Math.min(20, Math.round(Number(c.count) || 1))),
      photo: Math.round(Number(c.photo) || 1) - 1,
      box: Array.isArray(c.box_2d) && c.box_2d.length === 4 && c.box_2d.every((v) => Number.isFinite(Number(v))) ? c.box_2d.map(Number) : null,
    };
    const same = cards.find((x) => x.points === card.points && x.name.trim().toLowerCase() === card.name.trim().toLowerCase());
    if (same) same.qty += card.qty;
    else cards.push(card);
  }
  const warnings = [...(Array.isArray(result.warnings) ? result.warnings.map(String) : [])];
  let track = Number.isFinite(result.track_points) ? Math.round(result.track_points) : null;
  if (track !== null && (track < 0 || track > 99)) {
    warnings.push(`Position sur la piste lue : ${track}, hors de 0 à 99 : vérifie-la.`);
    track = Math.max(0, Math.min(99, track));
  }
  if (track === null) warnings.push("La piste de gloire n'a pas été lue : saisis sa valeur.");
  const tokens = Math.max(0, Math.round(Number(result.tokens_100) || 0));
  const titan = mode === 'titans' && Number.isFinite(result.titan_points) ? Math.round(result.titan_points) : null;
  if (mode === 'titans' && titan === null) warnings.push("L'allégeance Titans n'a pas été lue : saisis-la.");
  return {
    track: track === null ? '' : String(track),
    tokens: String(tokens),
    cards: String(cardSum(cards)),
    titan: titan === null ? '' : String(titan),
    cardList: cards,
    warnings,
  };
}

/** Rectangle en pixels d'une boîte Gemini [ymin, xmin, ymax, xmax] (0-1000), avec une petite marge */
export function boxToRect(box, w, h, pad = 0.02) {
  if (!Array.isArray(box) || box.length !== 4) return null;
  let [y0, x0, y1, x1] = box.map((v) => Math.max(0, Math.min(1000, Number(v))) / 1000);
  if (y1 < y0) [y0, y1] = [y1, y0];
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 - y0 < 0.01 || x1 - x0 < 0.01) return null;
  y0 = Math.max(0, y0 - pad);
  x0 = Math.max(0, x0 - pad);
  y1 = Math.min(1, y1 + pad);
  x1 = Math.min(1, x1 + pad);
  return { x: Math.round(x0 * w), y: Math.round(y0 * h), w: Math.round((x1 - x0) * w), h: Math.round((y1 - y0) * h) };
}

/** Découpe la miniature de chaque carte dans les photos (petit JPEG gardé avec la partie) */
async function cropCards(cards, list) {
  const imgs = await Promise.all(
    list.map(
      (sh) =>
        new Promise((res) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => res(null);
          im.src = `data:image/jpeg;base64,${sh.data}`;
        }),
    ),
  );
  for (const c of cards) {
    const im = imgs[c.photo] || (list.length === 1 ? imgs[0] : null);
    const r = im && boxToRect(c.box, im.naturalWidth, im.naturalHeight);
    delete c.box;
    delete c.photo;
    if (!r) continue;
    const scale = Math.min(1, 160 / r.h, 120 / r.w);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(r.w * scale));
    cv.height = Math.max(1, Math.round(r.h * scale));
    cv.getContext('2d').drawImage(im, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
    c.img = cv.toDataURL('image/jpeg', 0.72);
  }
  return cards;
}

/** Nombre d'exemplaires d'une carte (1 par défaut) */
export const qtyOf = (c) => (Number.isFinite(Number(c.qty)) ? Math.max(0, Math.round(Number(c.qty))) : 1);
export const cardSum = (list) => list.reduce((s, c) => s + qtyOf(c) * (Number(c.points) || 0), 0);
const cardCount = (list) => list.reduce((s, c) => s + qtyOf(c), 0);

/** Une miniature par carte différente : nombre d'exemplaires et score (nombre × points), modifiables si `edit` */
function cardGrid(list, i, edit) {
  return `<div class="df-cards">${list
    .map((c, k) => {
      const q = qtyOf(c);
      const pts = Number(c.points) || 0;
      const at = `data-i="${i}" data-k="${k}"`;
      return `<figure class="df-cardtile">
        ${c.img ? `<img src="${c.img}" alt="${esc(c.name)}">` : `<span class="df-noimg" aria-hidden="true">🃏</span>`}
        ${edit ? `<button type="button" class="df-carddel" data-act="df-card-del" ${at} aria-label="Retirer ${esc(c.name)}">✕</button>` : ''}
        <figcaption>
          <span class="df-cardname">${esc(c.name)}</span>
          ${
            edit
              ? `<div class="df-qty" role="group" aria-label="${esc(c.name)} : nombre de cartes">
                  <button type="button" data-act="df-card-qty" data-delta="-1" ${at} ${q <= 1 ? 'disabled' : ''} aria-label="Une carte de moins">−</button>
                  <output>${q}</output>
                  <button type="button" data-act="df-card-qty" data-delta="1" ${at} ${q >= 20 ? 'disabled' : ''} aria-label="Une carte de plus">+</button>
                </div>
                <label class="df-unit">× <input class="df-cardpts" type="text" inputmode="numeric" value="${esc(c.points)}" data-input="df-cardpts" ${at} aria-label="${esc(c.name)} : points par carte"> pts</label>`
              : `<span class="df-qtyro">${q} × ${pts}</span>`
          }
          <strong class="df-tilesum" data-out="df-tile-${i}-${k}">${q * pts} pts</strong>
        </figcaption>
      </figure>`;
    })
    .join('')}${edit ? `<button type="button" class="df-cardadd" data-act="df-card-add" data-i="${i}">➕<br>Carte</button>` : ''}</div>`;
}

/** Photos en attente, par joueur (en mémoire seulement, pas dans la sauvegarde) */
export const MAX_PHOTOS = 4;
let shots = {};
const shotsOf = (i) => (shots[i] ||= []);

const cur = () => data.current;
const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

function photoBlock(c, i) {
  const list = shotsOf(i);
  const name = c.players[i].name;
  return `<div class="ai-panel df-photos">
    <h4>📸 Compter avec des photos <span class="muted small">(IA)</span></h4>
    <p class="muted small">1 à ${MAX_PHOTOS} photos du matériel de ${esc(name)} : son <strong>inventaire</strong> (piste de gloire + jetons 100) et ses <strong>cartes exploit étalées face visible</strong>${c.state.mode === 'titans' ? ', et le plateau des Titans' : ''}. Bonne lumière, sans reflet.</p>
    ${list.length ? `<ul class="shots">${list
      .map((sh, k) => `<li><img src="data:image/jpeg;base64,${sh.data}" alt="Photo ${k + 1}">
        <button type="button" class="shot-del" data-act="df-shot-del" data-i="${i}" data-k="${k}" aria-label="Retirer la photo ${k + 1}">✕</button></li>`)
      .join('')}</ul>` : ''}
    ${list.length < MAX_PHOTOS ? `<div class="photo-btns">
      <label class="btn ${list.length ? '' : 'primary'} file-btn">📷 ${list.length ? 'Autre photo' : 'Prendre une photo'}
        <input type="file" accept="image/*" capture="environment" data-change="df-photo" data-i="${i}" hidden></label>
      <label class="btn file-btn">🖼️ Galerie
        <input type="file" accept="image/*" multiple data-change="df-photo" data-i="${i}" hidden></label>
    </div>` : ''}
    ${list.length ? `<button type="button" class="btn primary block" data-act="df-analyse" data-i="${i}">🤖 Compter les points (${plural(list.length, 'photo')})</button>` : ''}
    <button type="button" class="link" data-act="df-key">🔑 Clé IA${getKey() ? ' (enregistrée)' : ' (à configurer)'}</button>
  </div>`;
}

function inputCell(i, f, p, name) {
  return `<input class="num df-cell" type="text" inputmode="${f.signed ? 'text' : 'numeric'}" placeholder="${f.k === 'direct' ? '–' : '0'}"
    data-input="df-cell" data-i="${i}" data-f="${f.k}" value="${esc(p[f.k])}" aria-label="${esc(name)} : ${esc(f.label)}">`;
}

/** Tableau récapitulatif modifiable (lignes = postes, colonnes = joueurs) */
function recapTable(c) {
  const mode = c.state.mode;
  const fs = fieldsFor(mode);
  return `<section class="panel">
    <h3>📋 Tableau récapitulatif</h3>
    <p class="muted small">Toutes les cases se modifient. « Total direct » : pour donner directement les points de victoire d'un joueur (le calcul est alors ignoré).</p>
    <div class="table-wrap"><table class="scores df-table">
      <thead><tr><th scope="col">${esc(modeOf(mode).short)}</th>${c.players.map((p) => `<th scope="col">${esc(p.name)}</th>`).join('')}</tr></thead>
      <tbody>${fs
        .map((f) => `<tr><th scope="row">${esc(f.label)}${f.mult ? ' <span class="muted small">×100</span>' : ''}<br><span class="muted small">${esc(f.hint)}</span></th>${c.state.p
          .map((p, i) => `<td>${inputCell(i, f, p, c.players[i].name)}</td>`)
          .join('')}</tr>`)
        .join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th>${c.state.p.map((p, i) => `<td data-out="df-tot-${i}">${detail(p, mode).total}</td>`).join('')}</tr></tfoot>
    </table></div>
  </section>`;
}

function playerCard(c) {
  const st = c.state;
  const i = st.sel;
  const p = st.p[i];
  const name = c.players[i].name;
  const d = detail(p, st.mode);
  const list = Array.isArray(p.cardList) ? p.cardList : null;
  const sum = list ? cardSum(list) : 0;
  const cards = list
    ? `<h4>🃏 Cartes exploit <span class="muted small">(− / + pour le nombre de cartes)</span></h4>
      ${cardGrid(list, i, true)}
      <p class="df-cardtotal" data-out="df-cardsum">${plural(cardCount(list), 'carte')} · score des cartes : <strong>${sum} pts</strong>${toNum(p.cards) !== sum ? ` <span class="bad-text">(le tableau indique ${toNum(p.cards)})</span>` : ''}</p>`
    : `<button type="button" class="link" data-act="df-card-add" data-i="${i}">🃏 Saisir les cartes une par une</button>`;
  const warn = (p.warnings || []).length ? `<div class="check bad">⚠️ ${p.warnings.map(esc).join('<br>')}</div>` : '';
  return `<section class="panel" id="df-card">
    <h3 class="with-avatar">${avatar(name)} ${esc(name)}</h3>
    ${photoBlock(c, i)}
    ${cards}${warn}
    <div class="row-item"><span>Jetons 100</span>${stepper({ act: 'df-tokens', value: toNum(p.tokens), max: 9, label: 'jetons 100' })}</div>
    <div class="total-line" data-out="df-sum"><span>Total de ${esc(name)}</span><strong>${d.total} pts</strong></div>
    ${d.direct !== null ? `<p class="muted small">Total saisi à la main (le calcul donnerait ${d.computed}).</p>` : ''}
    ${i < c.players.length - 1 ? `<button type="button" class="btn block" data-act="df-sel" data-i="${i + 1}">Joueur suivant : ${esc(c.players[i + 1].name)} →</button>` : ''}
  </section>`;
}

function render(c) {
  const st = c.state;
  const n = c.players.length;
  const tabs = `<div class="ptabs" role="tablist" aria-label="Joueurs">${c.players
    .map((pl, i) => `<button type="button" role="tab" class="ptab" aria-selected="${i === st.sel}" data-act="df-sel" data-i="${i}">
      <span>${esc(pl.name)}</span><small data-out="df-tab-${i}">${detail(st.p[i], st.mode).total} pts</small></button>`)
    .join('')}</div>`;
  return `<section class="panel game-head">
      <div class="game-title"><span class="emoji" aria-hidden="true">🎲</span>
        <div><h2>Dice Forge</h2><p class="muted">${esc(modeOf(st.mode).label)} · ${roundsFor(n)} manches à ${n} joueurs</p></div>
      </div>
      <div class="df-modes" role="group" aria-label="Version jouée">${MODES
        .map((m) => `<button type="button" class="choice" aria-pressed="${st.mode === m.id}" data-act="df-mode" data-m="${m.id}">${esc(m.label)}</button>`)
        .join('')}</div>
      ${st.mode === 'deesse' ? '<p class="muted small">Module Déesse : les points gagnés pendant la partie (labyrinthe, trésors, Déesse) sont déjà sur la piste de gloire.</p>' : ''}
      ${st.mode === 'titans' ? '<p class="muted small">Module Titans : ajoute les points de la case de ton jeton Allégeance côté loyauté, retire-les côté rébellion.</p>' : ''}
    </section>
    ${tabs}
    ${playerCard(c)}
    ${recapTable(c)}
    ${scoreboard(c, totals(c), 'max', table(c))}
    <button type="button" class="btn primary block" data-act="df-finish">🏁 Terminer la partie</button>`;
}

const actions = {
  'df-mode'(el) {
    cur().state.mode = el.dataset.m;
    save();
  },
  'df-sel'(el) {
    cur().state.sel = Number(el.dataset.i);
    save();
    setTimeout(() => document.getElementById('df-card')?.scrollIntoView({ block: 'start' }), 0);
  },
  'df-cell'(el) {
    const p = cur().state.p[Number(el.dataset.i)];
    if (!p) return;
    p[el.dataset.f] = el.value.slice(0, 8);
    save();
  },
  'df-cardpts'(el) {
    const i = Number(el.dataset.i);
    const p = cur().state.p[i];
    const card = p?.cardList?.[Number(el.dataset.k)];
    if (!card) return;
    card.points = toNum(el.value);
    p.cards = String(cardSum(p.cardList));
    save();
    const cell = document.querySelector(`[data-input="df-cell"][data-f="cards"][data-i="${i}"]`);
    if (cell) cell.value = p.cards;
  },
  'df-card-qty'(el) {
    const p = cur().state.p[Number(el.dataset.i)];
    const card = p?.cardList?.[Number(el.dataset.k)];
    if (!card) return;
    card.qty = Math.max(1, Math.min(20, qtyOf(card) + Number(el.dataset.delta)));
    p.cards = String(cardSum(p.cardList));
    save();
  },
  'df-card-del'(el) {
    const p = cur().state.p[Number(el.dataset.i)];
    p.cardList.splice(Number(el.dataset.k), 1);
    p.cards = String(cardSum(p.cardList));
    save();
  },
  'df-card-add'(el) {
    const p = cur().state.p[Number(el.dataset.i)];
    (p.cardList ||= []).push({ name: 'Carte ajoutée', points: 0, qty: 1 });
    p.cards = String(cardSum(p.cardList));
    save();
    setTimeout(() => {
      const inputs = document.querySelectorAll(`.df-cardpts[data-i="${el.dataset.i}"]`);
      inputs[inputs.length - 1]?.select();
    }, 0);
  },
  'df-tokens'(el) {
    const p = cur().state.p[cur().state.sel];
    p.tokens = String(bump(el, toNum(p.tokens), 0, 9));
    save();
  },
  async 'df-key'() {
    const ai = await import('../ai.js');
    await ai.keyDialog();
  },
  async 'df-photo'(el) {
    const i = Number(el.dataset.i);
    const files = [...(el.files || [])];
    el.value = '';
    if (!files.length) return false;
    const ai = await import('../ai.js');
    const list = shotsOf(i);
    const room = MAX_PHOTOS - list.length;
    const close = ai.busyOverlay('Préparation des photos…');
    try {
      for (const file of files.slice(0, room)) list.push(await ai.photoToBase64(file));
    } catch {
      close();
      await alertBox('Impossible de lire cette image. Essaie avec une photo JPEG ou PNG.', 'Photo illisible');
      return;
    }
    close();
    if (files.length > room) await alertBox(`${MAX_PHOTOS} photos maximum par joueur : les photos en trop n'ont pas été ajoutées.`, 'Trop de photos');
  },
  'df-shot-del'(el) {
    shotsOf(Number(el.dataset.i)).splice(Number(el.dataset.k), 1);
  },
  async 'df-analyse'(el) {
    const i = Number(el.dataset.i);
    const list = shotsOf(i);
    if (!list.length) return;
    const ai = await import('../ai.js');
    if (!ai.getKey() && !(await ai.keyDialog())) return;
    const c = cur();
    const mode = c.state.mode;
    const name = c.players[i].name;
    const close = ai.busyOverlay(`L'IA compte les points de ${name}…`);
    let result;
    try {
      result = await ai.analyseImage({ images: list.map((sh) => sh.data), prompt: buildPrompt(mode, list.length), schema: buildSchema(mode) });
    } catch (err) {
      close();
      await alertBox(esc(err.message), 'Analyse impossible');
      return;
    }
    close();
    const v = fromAi(result, mode);
    try {
      await cropCards(v.cardList, list);
    } catch {
      /* pas de miniatures : les nombres restent affichés */
    }
    const d = detail({ ...v, direct: '' }, mode);
    const ok = await showModal({
      title: `🤖 Points de ${esc(name)}`,
      body: `<div class="ai-sum">
        <p>Piste de gloire : <strong>${v.track === '' ? '?' : v.track}</strong></p>
        <p>Jetons 100 : <strong>${v.tokens}</strong> → ${d.tokens} pts</p>
        <p>Cartes exploit : <strong>${d.cards} pts</strong> (${plural(cardCount(v.cardList), 'carte')})</p>
        ${v.cardList.length ? cardGrid(v.cardList, i, false) : ''}
        ${mode === 'titans' ? `<p>Allégeance Titans : <strong>${v.titan === '' ? '?' : v.titan}</strong></p>` : ''}
        <p class="big">Total : <strong>${d.total} pts</strong></p>
        ${v.warnings.length ? `<p class="check bad">⚠️ ${v.warnings.map(esc).join('<br>')}</p>` : ''}
      </div>`,
      buttons: [
        { label: 'Annuler', value: false },
        { label: 'Remplir', value: true, primary: true },
      ],
      dismissValue: false,
    });
    if (!ok) return;
    const p = c.state.p[i];
    p.track = v.track;
    p.tokens = v.tokens;
    p.cards = v.cards;
    if (mode === 'titans') p.titan = v.titan;
    p.cardList = v.cardList;
    p.warnings = v.warnings;
    shots[i] = [];
    save();
  },
  async 'df-finish'(el, ctx) {
    const c = cur();
    const empty = c.state.p.map((p, i) => (detail(p, c.state.mode).total === 0 ? c.players[i].name : null)).filter(Boolean);
    const msg = empty.length
      ? `${esc(empty.join(', '))} ${empty.length > 1 ? 'ont' : 'a'} 0 point. Terminer quand même ? La partie va être enregistrée.`
      : 'Le tableau est vérifié ? La partie va être enregistrée.';
    if (!(await confirmBox(msg, { ok: 'Terminer' }))) return;
    shots = {};
    c.state.p.forEach((p) => (p.cardList = null)); // les miniatures ne sont pas gardées dans l'historique
    await finishGame(c, totals(c), table(c), 'max', ctx);
    return false;
  },
};

export default {
  id: 'diceforge',
  name: 'Dice Forge',
  emoji: '🎲',
  theme: 'forge',
  color: '#2f5fa8',
  min: 2,
  max: 4,
  rule: 'max',
  blurb: 'Base, Déesse ou Titans · comptage par photo',
  init: (n) => ({ mode: 'base', sel: 0, p: Array.from({ length: n }, blankPlayer) }),
  announce: null,
  render,
  actions,
};
