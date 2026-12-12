// Tests des calculs de points. Lancer avec : node tests/scoring.test.mjs
import assert from 'node:assert/strict';
import { roundScore, bonusPoints } from '../js/games/skullking.js';
import { expected, excludedCards, points, ROUNDS } from '../js/games/barbu.js';
import { detail, aggregateRoutes, buildSchema, buildPrompt, countsOf, availableRoutes, updateLongest, routeCount, buildVerifyPrompt, buildVerifySchema, applyVerification, sameColorIds } from '../js/games/ttr.js';
import { MAP_ROUTES, CITIES, findRoute, longestPath, chainOrder } from '../js/games/ttr-map.js';
import { takerScore, donneScores, contractResult } from '../js/games/tarot.js';
import { handDetail, handScore, deckIssues, totals as f7Totals } from '../js/games/flip7.js';
import { ranking, winnersOf } from '../js/games/common.js';
import { turnScore, turnDeltas, setPoints } from '../js/games/millesabords.js';
import { detail as dfDetail, boxToRect, cardSum as dfCardSum, fromAi as dfFromAi, table as dfTable, roundsFor, buildSchema as dfSchema } from '../js/games/diceforge.js';
import { toGeminiSchema, readResponse, explain, withFallback, modelOrder } from '../js/ai.js';

let ok = 0;
const pending = [];
const test = (name, fn) => {
  const done = () => {
    ok++;
    console.log('✔', name);
  };
  const r = fn();
  if (r?.then) pending.push(r.then(done));
  else done();
};

// ---- Skull King (Rascal) ----
test('SK mise exacte = 10 x manche', () => assert.equal(roundScore(5, 2, 2, {}), 50));
test('SK mise 0 réussie = 10 x manche', () => assert.equal(roundScore(7, 0, 0, {}), 70));
test('SK à un pli près = moitié', () => assert.equal(roundScore(5, 2, 3, {}), 25));
test('SK raté de 2 = 0', () => assert.equal(roundScore(5, 2, 4, {}), 0));
test('SK bonus', () => assert.equal(bonusPoints({ c14: 2, b14: 1, mp: 1, ps: 2, sm: 1, loot: 1 }), 20 + 20 + 20 + 60 + 40 + 20));
test('SK bonus avec mise exacte', () => assert.equal(roundScore(3, 1, 1, { ps: 1, c14: 1 }), 30 + 40));
test('SK bonus divisés par 2 à un pli près', () => assert.equal(roundScore(3, 1, 2, { ps: 1, c14: 1 }), 35));
test('SK pas de bonus si raté de 2', () => assert.equal(roundScore(3, 0, 2, { ps: 1 }), 0));

// ---- Barbu ----
test('Barbu cartes écartées', () => {
  assert.equal(excludedCards(4), 0);
  assert.equal(excludedCards(5), 2);
  assert.equal(excludedCards(3), 1);
  assert.equal(excludedCards(6), 4);
});
test('Barbu plis attendus', () => {
  assert.equal(expected(0, 4), 13);
  assert.equal(expected(0, 5), 10);
  assert.equal(expected(0, 6), 8);
});
test('Barbu cœurs attendus avec cartes écartées', () => {
  assert.equal(expected(1, 4, 0), 13);
  assert.equal(expected(1, 5, 2), 11);
  assert.equal(expected(3, 5, 1), 3);
});
test('Barbu points par manche', () => {
  const st = { vals: [[3, 2, 4, 4], [5, 0, 8, 0], [2, 4, 3, 3], [1, 0, 2, 1]], king: 2, free: ['12', '-5', '', '0'] };
  assert.equal(points(st, 0, 0), 15);
  assert.equal(points(st, 1, 2), 40);
  assert.equal(points(st, 2, 1), 40);
  assert.equal(points(st, 3, 2), 40);
  assert.equal(points(st, 4, 2), 50);
  assert.equal(points(st, 4, 0), 0);
  assert.equal(points(st, 5, 0), 12);
  assert.equal(points(st, 5, 1), -5);
  assert.equal(points(st, 5, 2), 0);
  assert.equal(ROUNDS.length, 6);
});

// ---- Aventuriers du Rail Europe ----
test('TTR décompte', () => {
  const d = detail({ r: { 1: 1, 2: 3, 3: 2, 4: 1, 6: 1, 8: 0 }, gares: 1, ok: '42', ko: '8', long: true });
  assert.equal(d.routes, 1 + 6 + 8 + 7 + 15);
  assert.equal(d.wagons, 1 + 6 + 6 + 4 + 6);
  assert.equal(d.gares, 8);
  assert.equal(d.missions, 34);
  assert.equal(d.total, 37 + 8 + 34 + 10);
});

// ---- Tarot (FFT) ----
const base = { petit: 'none', poignee: 0, chelem: 'none', partner: null };
const sum = (a) => a.reduce((x, y) => x + y, 0);
test('Tarot garde réussie à 4', () => {
  const d = { ...base, taker: 0, contract: 'garde', bouts: 2, pts: '49' }; // 41 nécessaires, +8
  assert.equal(takerScore(d), 66);
  assert.deepEqual(donneScores(4, d), [198, -66, -66, -66]);
});
test('Tarot petite chutée à 4', () => {
  const d = { ...base, taker: 1, contract: 'petite', bouts: 1, pts: '48' }; // 51 nécessaires, -3
  assert.deepEqual(donneScores(4, d), [28, -84, 28, 28]);
});
test('Tarot demi-point : 40,5 avec 2 bouts = chuté de 1', () => {
  const d = { ...base, taker: 0, contract: 'petite', bouts: 2, pts: '40,5' };
  assert.equal(contractResult(d).won, false);
  assert.equal(takerScore(d), -26);
});
test('Tarot pile les points = réussi de 0', () => assert.equal(takerScore({ ...base, contract: 'petite', bouts: 3, pts: '36' }), 25));
test('Tarot petit au bout, poignée et chelem', () => {
  const d = { ...base, contract: 'garde', bouts: 2, pts: '41', petit: 'att', poignee: 20 };
  assert.equal(takerScore(d), 50 + 20 + 20);
  assert.equal(takerScore({ ...d, petit: 'def' }), 50 - 20 + 20);
  const lost = { ...base, contract: 'garde', bouts: 2, pts: '31', petit: 'att', poignee: 30 };
  assert.equal(takerScore(lost), -70 + 20 - 30);
  assert.equal(takerScore({ ...base, contract: 'petite', bouts: 3, pts: '91', chelem: 'ann' }), 25 + 55 + 400);
});
test('Tarot à 3 et à 5 joueurs', () => {
  const d = { ...base, taker: 0, contract: 'gsans', bouts: 3, pts: '40' }; // +4 → 29 × 4 = 116
  assert.deepEqual(donneScores(3, d), [232, -116, -116]);
  assert.deepEqual(donneScores(5, { ...d, partner: 2 }), [232, -116, 116, -116, -116]);
  assert.deepEqual(donneScores(5, { ...d, partner: 0 }), [464, -116, -116, -116, -116]);
  assert.equal(sum(donneScores(5, { ...d, partner: 3 })), 0);
  assert.deepEqual(donneScores(4, { passed: true }), [0, 0, 0, 0]);
});

// ---- Flip 7 ----
test('Flip 7 : nombres, ×2, modificateurs, bonus Flip 7, doublon', () => {
  const h = (o) => ({ nums: [], mods: [], x2: false, bust: false, ...o });
  assert.equal(handScore(h({ nums: [3, 7, 12] })), 22);
  assert.equal(handScore(h({ nums: [3, 7, 12], x2: true, mods: [4, 10] })), 22 * 2 + 14); // le ×2 ne double pas les bonus
  assert.equal(handScore(h({ nums: [0, 1, 2, 3, 4, 5, 6] })), 21 + 15); // Flip 7
  assert.equal(handDetail(h({ nums: [0, 1, 2, 3, 4, 5, 6], x2: true, mods: [2] })).total, 42 + 2 + 15);
  assert.equal(handScore(h({ nums: [12, 11], mods: [10], bust: true })), 0);
  assert.equal(handScore(h({ mods: [6] })), 6);
});
test('Flip 7 : cartes impossibles et totaux', () => {
  const h = (o) => ({ nums: [], mods: [], x2: false, bust: false, ...o });
  assert.deepEqual(deckIssues([h({ nums: [5] }), h({ nums: [6] })], ['A', 'B']), []);
  const issues = deckIssues([h({ nums: [1], mods: [10] }), h({ nums: [1], mods: [10] }), h({ bust: true, nums: [1] })], ['A', 'B', 'C']);
  assert.equal(issues.length, 2); // un seul « 1 », un seul +10 (le joueur éliminé ne compte pas)
  assert.match(deckIssues([h({}), h({ nums: [2] })], ['A', 'B'])[0], /A n'a aucune carte/);
  const cur = { players: [{}, {}], state: { rounds: [{ scores: [10, 30] }, { scores: [25, 0] }] } };
  assert.deepEqual(f7Totals(cur), [35, 30]);
});

test('Aventuriers : carte Europe', () => {
  assert.equal(CITIES.length, 47);
  assert.equal(MAP_ROUTES.length, 90);
  assert.equal(MAP_ROUTES.filter((r) => r.double).length, 11); // 101 voies en tout
  assert.ok(MAP_ROUTES.every((r) => [1, 2, 3, 4, 6, 8].includes(r.len) && r.pts === { 1: 1, 2: 2, 3: 4, 4: 7, 6: 15, 8: 21 }[r.len]));
  assert.equal(new Set(MAP_ROUTES.map((r) => [r.a, r.b].sort().join('|'))).size, 90); // pas de route en double
  assert.equal(findRoute('Brest', 'London'), null);
  assert.equal(findRoute('paris', 'brest').len, 3);
  assert.equal(findRoute('Zurich', 'Munchen').id, 'München – Zürich (2)');
  assert.equal(MAP_ROUTES.filter((r) => r.len === 8).length, 1);
});
test("Aventuriers : lecture de la photo par l'IA", () => {
  const result = {
    board_visible: true,
    warnings: [],
    players: [
      { color: 'red', stations: ['Paris'], routes: ['Brest – Paris (3)', 'Bruxelles – Paris (2)', 'Brest – London (2)'] },
      { color: 'blue', stations: ['Wien', 'Roma', 'Kyiv', 'Riga', 'Atlantis'], routes: ['Petrograd – Stockholm (8)', 'Pamplona – Paris (4)', 'Brest – Paris (3)'] },
      { color: 'yellow', stations: [], routes: [{ from: 'Paris', to: 'Dieppe', length: 1 }, { from: 'Kyiv', to: 'Smolensk', length: 5 }] },
    ],
  };
  const [rouge, bleu, jaune, vert] = aggregateRoutes(result, ['rouge', 'bleu', 'jaune', 'vert']);
  assert.deepEqual(rouge.list, ['Brest – Paris (3)', 'Bruxelles – Paris (2)']);
  assert.deepEqual(rouge.unknown, ['Brest – London (2)']); // route inventée : écartée
  assert.deepEqual(rouge.counts, { 1: 0, 2: 1, 3: 1, 4: 0, 6: 0, 8: 0 });
  assert.equal(rouge.wagons, 5);
  assert.deepEqual(rouge.conflicts, ['Brest – Paris (3)']); // route simple attribuée à 2 couleurs
  assert.equal(bleu.stations, 3); // 4 villes réelles vues, ramené à 3 (Atlantis ignorée)
  assert.equal(bleu.rawStations, 4);
  assert.equal(bleu.wagons, 15);
  assert.equal(detail({ r: bleu.counts, gares: bleu.stations, ok: '', ko: '', long: false }).routes, 21 + 7 + 4);
  assert.deepEqual(jaune.list, ['Dieppe – Paris (1)']); // ancien format accepté, longueur fausse écartée
  assert.equal(jaune.unknown.length, 1);
  assert.equal(vert.found, false);
  const schema = buildSchema(['jaune', 'noir']);
  const pl = schema.properties.players.items.properties;
  assert.deepEqual(pl.color.enum, ['yellow', 'black']);
  assert.equal(pl.routes.items.enum.length, 90);
  assert.equal(pl.stations.items.enum.length, 47);
  assert.match(buildPrompt(['vert', 'rouge']), /green, red/);
  assert.match(buildPrompt(['vert']), /Petrograd – Stockholm \(8\)/);
});
test('Aventuriers : liste modifiable', () => {
  assert.deepEqual(countsOf(['Brest – Paris (3)', 'Dieppe – Paris (1)', 'inconnue']), { 1: 1, 2: 0, 3: 1, 4: 0, 6: 0, 8: 0 });
  const st = { p: [{ list: ['Brest – Paris (3)'] }, { list: ['Bruxelles – Paris (2)'] }, { list: null }] };
  const ids = (i) => availableRoutes(st, i).map((r) => r.id);
  assert.ok(!ids(0).includes('Brest – Paris (3)')); // déjà dans sa liste
  assert.ok(!ids(2).includes('Brest – Paris (3)')); // route simple prise par un autre
  assert.ok(ids(0).includes('Bruxelles – Paris (2)')); // route double : l'autre voie reste libre
  assert.equal(ids(2).length, 89);
});
test('Gemini : schéma et lecture de la réponse', () => {
  const g = toGeminiSchema(buildSchema(['rouge', 'vert']));
  assert.equal(g.type, 'OBJECT');
  assert.equal(g.additionalProperties, undefined);
  assert.deepEqual(g.propertyOrdering, ['board_visible', 'players', 'warnings']);
  const pl = g.properties.players.items;
  assert.equal(pl.properties.routes.items.type, 'STRING');
  assert.equal(pl.properties.routes.items.enum.length, 90);
  assert.deepEqual(pl.properties.color.enum, ['red', 'green']);
  assert.deepEqual(pl.required, ['color', 'routes', 'stations']);
  const json = { board_visible: true, players: [], warnings: [] };
  const body = (parts, finishReason = 'STOP') => ({ candidates: [{ finishReason, content: { parts } }] });
  assert.deepEqual(readResponse(body([{ text: 'réflexion', thought: true }, { text: JSON.stringify(json) }])), json);
  assert.deepEqual(readResponse(body([{ text: '```json' + String.fromCharCode(10) + JSON.stringify(json) + '```' }])), json);
  assert.throws(() => readResponse(body([{ text: '{' }])), /illisible/);
  assert.throws(() => readResponse(body([], 'MAX_TOKENS')), /trop longue/);
  assert.throws(() => readResponse({ promptFeedback: { blockReason: 'SAFETY' } }), /refusé/);
  assert.match(explain(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }), /Clé API refusée/);
  assert.match(explain(429, {}), /Quota/);
});

test('Aventuriers : plusieurs photos, doublons retirés', () => {
  const result = {
    board_visible: true,
    warnings: [],
    players: [
      { color: 'green', stations: ['Wien', 'Zürich'], routes: ['München – Wien (3)', 'München – Zürich (2)'] },
      { color: 'green', stations: ['wien'], routes: ['München – Wien (3)', 'Roma – Venezia (2)'] },
    ],
  };
  const [vert] = aggregateRoutes(result, ['vert']);
  assert.equal(vert.list.length, 3); // München–Wien vue sur 2 photos
  assert.equal(vert.dupes, 1);
  assert.deepEqual(vert.counts, { 1: 0, 2: 2, 3: 1, 4: 0, 6: 0, 8: 0 });
  assert.equal(vert.stations, 2); // Wien compté une fois
  assert.match(buildPrompt(['vert'], 3), /These 3 photos show the SAME board/);
  assert.doesNotMatch(buildPrompt(['vert']), /SAME board/);
});

test('Aventuriers : vérification neutre et wagons posés', () => {
  const result = { board_visible: true, warnings: [], players: [
    { color: 'blue', stations: [], routes: ['Brest – Paris (3)', 'Dieppe – London (2)', 'Paris – Zürich (3)', 'Marseille – Paris (4)'] },
    { color: 'green', stations: [], routes: ['Roma – Venezia (2)'] },
  ] };
  const agg = aggregateRoutes(result, ['bleu', 'vert']);
  const prompt = buildVerifyPrompt(agg, ['bleu', 'vert']);
  assert.match(prompt, /- Dieppe – London \(2\)/);
  assert.doesNotMatch(prompt, /blue: /); // la couleur attendue n'est pas soufflée
  assert.deepEqual(buildVerifySchema(['bleu', 'vert']).properties.checks.items.properties.seen.enum, ['blue', 'green', 'empty', 'unclear']);
  applyVerification(agg, ['bleu', 'vert'], { checks: [
    { route: 'Brest – Paris (3)', seen: 'blue' },
    { route: 'Dieppe – London (2)', seen: 'empty' }, // cases imprimées en bleu, sans wagon
    { route: 'Marseille – Paris (4)', seen: 'green' }, // wagons d'une autre couleur
    { route: 'Paris – Zürich (3)', seen: 'unclear' },
    { route: 'Roma – Venezia (2)', seen: 'green' },
  ] });
  assert.deepEqual(agg[0].removed.sort(), ['Dieppe – London (2)', 'Marseille – Paris (4)']);
  assert.deepEqual(agg[0].list, ['Brest – Paris (3)', 'Paris – Zürich (3)']);
  assert.deepEqual(agg[0].doubt, ['Paris – Zürich (3)']);
  assert.equal(agg[0].wagons, 6);
  assert.deepEqual(agg[1].list, ['Roma – Venezia (2)']); // la vérification n'ajoute jamais rien
  assert.deepEqual(agg[1].removed, []);
  assert.match(buildPrompt(['bleu', 'vert'], 1, [6, null]), /- blue: exactly 6 cars placed/);
  // route double : la voie imprimée voisine trompe la vérification, on marque à vérifier au lieu de retirer
  const dbl = aggregateRoutes({ players: [{ color: 'blue', stations: [], routes: ['Berlin – Warszawa (4)'] }] }, ['bleu']);
  applyVerification(dbl, ['bleu'], { checks: [{ route: 'Berlin – Warszawa (4)', seen: 'green' }] });
  assert.deepEqual(dbl[0].list, ['Berlin – Warszawa (4)']);
  assert.deepEqual(dbl[0].doubt, ['Berlin – Warszawa (4)']);
  assert.doesNotMatch(buildPrompt(['bleu', 'vert']), /exactly/);
});

// ---- Plus long chemin et ordre des routes ----
const R = (a, b) => findRoute(a, b).id;
test('Aventuriers : plus long chemin avec embranchement', () => {
  // Brest–Paris(3) Paris–Frankfurt(3) Frankfurt–Berlin(3) + branche Frankfurt–München(2)
  const ids = [R('Frankfurt', 'München'), R('Brest', 'Paris'), R('Berlin', 'Frankfurt'), R('Paris', 'Frankfurt')];
  const lp = longestPath(ids);
  assert.equal(lp.len, 9);
  const c = lp.cities.join('>');
  assert.ok(c === 'Brest>Paris>Frankfurt>Berlin' || c === 'Berlin>Frankfurt>Paris>Brest', c);
});
test('Aventuriers : une ville peut être revisitée, pas une route', () => {
  // boucle Paris–Dieppe–Brest–Paris + Paris–Marseille
  const ids = [R('Paris', 'Dieppe'), R('Dieppe', 'Brest'), R('Brest', 'Paris'), R('Paris', 'Marseille')];
  assert.equal(longestPath(ids).len, 1 + 2 + 3 + 4);
  assert.equal(longestPath([]).len, 0);
});
test('Aventuriers : routes rangées dans l\'ordre où elles se suivent', () => {
  const ids = [R('Roma', 'Venezia'), R('Frankfurt', 'München'), R('Brest', 'Paris'), R('Berlin', 'Frankfurt'), R('Paris', 'Frankfurt')];
  const blocks = chainOrder(ids);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].wagons, 11);
  assert.equal(blocks[1].wagons, 2);
  const steps = blocks[0].steps;
  assert.equal(steps.length, 4);
  // les 3 premières étapes forment le plus long chemin, bout à bout
  for (let k = 1; k < 3; k++) assert.equal(steps[k].from, steps[k - 1].to);
  assert.equal(steps.slice(0, 3).reduce((s, x) => s + x.len, 0), 9);
  assert.equal(blocks.flatMap((b) => b.steps).length, ids.length);
});
test('Aventuriers : bonus du plus long chemin attribué (ex æquo compris)', () => {
  const st = { p: [
    { list: [R('Brest', 'Paris'), R('Paris', 'Frankfurt')], long: false },
    { list: [R('Roma', 'Venezia')], long: true },
    { list: [R('Lisboa', 'Madrid'), R('Madrid', 'Barcelona')], long: false },
  ] };
  updateLongest(st);
  assert.deepEqual(st.p.map((p) => p.long), [true, false, false]);
  st.p[2].list.push(R('Barcelona', 'Marseille'));
  updateLongest(st);
  assert.deepEqual(st.p.map((p) => p.long), [false, false, true]);
  st.p[0].list.push(R('Frankfurt', 'München'), R('München', 'Wien'));
  updateLongest(st); // 3+3+2+3 = 11 contre 3+2+4 = 9
  assert.deepEqual(st.p.map((p) => p.long), [true, false, false]);
  // un joueur en saisie par compteurs : rien n'est touché
  st.p[1] = { list: null, long: true, r: { 1: 2, 2: 1, 3: 0, 4: 0, 6: 0, 8: 0 } };
  updateLongest(st);
  assert.equal(st.p[1].long, true);
  assert.equal(routeCount(st.p[1]), 3);
  assert.equal(routeCount(st.p[0]), 4);
});

test('Aventuriers : routes imprimées dans la couleur du joueur signalées', () => {
  const R = (a, b) => findRoute(a, b).id;
  assert.equal(MAP_ROUTES.filter((r) => r.colors.length !== (r.double ? 2 : 1)).length, 0);
  assert.deepEqual(findRoute('Bruxelles', 'Paris').colors, ['red', 'yellow']);
  const p = { list: [R('Bruxelles', 'Paris'), R('Brest', 'Paris'), R('Amsterdam', 'Essen'), R('Sarajevo', 'Zagrab')] };
  assert.deepEqual(sameColorIds(p, 'rouge'), [R('Bruxelles', 'Paris'), R('Sarajevo', 'Zagrab')]);
  assert.deepEqual(sameColorIds(p, 'jaune'), [R('Bruxelles', 'Paris'), R('Amsterdam', 'Essen')]);
  assert.deepEqual(sameColorIds(p, 'noir'), [R('Brest', 'Paris')]);
  p.sameOk = [R('Brest', 'Paris')];
  assert.deepEqual(sameColorIds(p, 'noir'), []);
  assert.deepEqual(sameColorIds(p, null), []);
});

// ---- Mille Sabords ----
const MS = (card, dice, outcome = 'normal', island = 4) => ({ card, dice: { skull: 0, monkey: 0, parrot: 0, sword: 0, coin: 0, diamond: 0, ...dice }, outcome, island });
test('Mille Sabords : séries, pièces et diamants', () => {
  assert.deepEqual([3, 4, 5, 6, 7, 8, 9].map(setPoints), [100, 200, 500, 1000, 2000, 4000, 4000]);
  // 3 singes (100) + 2 pièces avec la carte pièce = 3 pièces (100 + 300) ; 1 perroquet, 2 têtes de mort
  assert.equal(turnScore(MS('coin', { monkey: 3, coin: 2, parrot: 1, skull: 2 })).mine, 500);
  // carte diamant : 1 diamant + 1 = 2 diamants → 200
  assert.equal(turnScore(MS('diamond', { diamond: 1, sword: 2, skull: 2, monkey: 1, parrot: 2 })).mine, 200);
});
test('Mille Sabords : coffre plein, capitaine, animaux', () => {
  // 4 sabres (200) + 4 singes (200) : les 8 dés marquent → +500
  assert.equal(turnScore(MS('witch', { sword: 4, monkey: 4 })).mine, 900);
  // un dé isolé : pas de coffre plein
  assert.equal(turnScore(MS('witch', { sword: 4, monkey: 3, parrot: 1 })).mine, 300);
  // pièces/diamants isolés comptent comme utilisés : 5 sabres (500) + 1 pièce + 2 diamants (300) + coffre 500
  assert.equal(turnScore(MS('witch', { sword: 5, coin: 1, diamond: 2 })).mine, 1300);
  // capitaine : double
  assert.equal(turnScore(MS('captain', { sword: 3, skull: 2, monkey: 1, parrot: 1, coin: 1 })).mine, 400);
  // animaux : 2 singes + 2 perroquets = 4 identiques (200), + sabres 4 (200), coffre plein
  assert.equal(turnScore(MS('animals', { monkey: 2, parrot: 2, sword: 4 })).mine, 900);
});
test('Mille Sabords : têtes de mort, bateau, coffre, île', () => {
  assert.equal(turnScore(MS('coin', { skull: 3, sword: 5 })).mine, 0);
  // carte 2 têtes de mort + 1 dé tête de mort = mort
  assert.equal(turnScore(MS('skull2', { skull: 1, sword: 7 })).mine, 0);
  // bateau : réussi / raté / mort
  assert.equal(turnScore(MS('ship3', { sword: 3, skull: 2, monkey: 2, parrot: 1 })).mine, 600);
  assert.equal(turnScore(MS('ship3', { sword: 2, skull: 1, monkey: 5 })).mine, -500);
  assert.equal(turnScore(MS('ship2', { skull: 3, sword: 5 })).mine, -300);
  // coffre : on garde les dés du coffre (3 singes + 1 diamant = 200), pas de coffre plein
  assert.equal(turnScore(MS('chest', { monkey: 3, diamond: 1 }, 'dead')).mine, 200);
  // île : 5 têtes de mort → −500 aux autres, −1000 avec le capitaine
  assert.equal(turnScore(MS('skull1', {}, 'island', 5)).others, 500);
  assert.equal(turnScore(MS('captain', {}, 'island', 5)).others, 1000);
  // un score ne descend pas sous 0
  assert.deepEqual(turnDeltas(MS('skull1', {}, 'island', 5), 0, [0, 300, 900]), [0, -300, -500]);
  assert.deepEqual(turnDeltas(MS('ship4', { sword: 1, monkey: 7 }), 1, [0, 300, 900]), [0, -300, 0]);
});

// ---- Dice Forge ----
test('DF piste + jetons + cartes', () => assert.equal(dfDetail({ track: '45', tokens: '1', cards: '38' }).total, 183));
test('DF Titans compté seulement en mode titans', () => {
  assert.equal(dfDetail({ track: '10', titan: '-6' }, 'titans').total, 4);
  assert.equal(dfDetail({ track: '10', titan: '-6' }, 'base').total, 10);
});
test('DF total direct prioritaire', () => {
  const d = dfDetail({ track: '45', cards: '10', direct: '150' });
  assert.equal(d.total, 150);
  assert.equal(d.computed, 55);
});
test('DF champs vides = 0', () => assert.equal(dfDetail({}).total, 0));
test('DF manches', () => assert.deepEqual([2, 3, 4].map(roundsFor), [9, 10, 9]));
test('DF réponse IA', () => {
  const v = dfFromAi({ track_points: 72, tokens_100: 1, cards: [{ name: 'Hydre', points: 26 }, { name: 'Coffre', points: 2 }], warnings: [] }, 'base');
  assert.deepEqual([v.track, v.tokens, v.cards], ['72', '1', '28']);
  assert.equal(v.warnings.length, 0);
  const w = dfFromAi({ track_points: null, tokens_100: 0, cards: [], warnings: [] }, 'titans');
  assert.equal(w.track, '');
  assert.equal(w.warnings.length, 2);
  assert.ok(toGeminiSchema(dfSchema('titans')).properties.titan_points);
});
test('DF découpe des cartes', () => {
  assert.deepEqual(boxToRect([200, 100, 600, 300], 1000, 500, 0), { x: 100, y: 100, w: 200, h: 200 });
  assert.deepEqual(boxToRect([600, 300, 200, 100], 1000, 500, 0), { x: 100, y: 100, w: 200, h: 200 });
  assert.equal(boxToRect([0, 0, 1, 1], 1000, 500), null);
  assert.equal(boxToRect(null, 1000, 500), null);
  const v = dfFromAi({ tokens_100: 0, cards: [{ name: 'A', points: 5, photo: 2, box_2d: [1, 2, 300, 400] }], warnings: [] }, 'base');
  assert.deepEqual([v.cardList[0].photo, v.cardList[0].box], [1, [1, 2, 300, 400]]);
});
test('DF exemplaires regroupés et score par carte', () => {
  const v = dfFromAi({ tokens_100: 0, cards: [{ name: 'Coffre', points: 2, count: 2 }, { name: 'coffre ', points: 2, count: 1 }, { name: 'Hydre', points: 26, count: 1 }], warnings: [] }, 'base');
  assert.deepEqual(v.cardList.map((c) => [c.name, c.qty]), [['Coffre', 3], ['Hydre', 1]]);
  assert.equal(v.cards, '32');
  assert.equal(dfCardSum([{ points: 5 }, { points: 4, qty: 3 }]), 17);
});
test('DF tableau', () => {
  const t = dfTable({ state: { mode: 'titans', p: [{ track: '50', tokens: '1', cards: '20', titan: '3', direct: '' }, { track: '90', direct: '100' }] } });
  assert.deepEqual(t.totals, [173, 100]);
  assert.equal(t.rows.length, 5);
  assert.equal(t.head, 'Rébellion – Titans');
});

// ---- Classement ----
test('Classement ex æquo et règle min', () => {
  const players = [{ name: 'A' }, { name: 'B' }, { name: 'C' }];
  const r = ranking(players, [50, 80, 50], 'min');
  assert.deepEqual(r.map((x) => [x.name, x.rank]), [['A', 1], ['C', 1], ['B', 3]]);
  assert.deepEqual(winnersOf([50, 80, 50], 'min'), [0, 2]);
  assert.deepEqual(winnersOf([50, 80, 50], 'max'), [1]);
});

await Promise.all(pending);
console.log(`\n${ok} tests réussis`);
