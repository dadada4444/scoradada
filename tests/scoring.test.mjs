// Tests des calculs de points. Lancer avec : node tests/scoring.test.mjs
import assert from 'node:assert/strict';
import { roundScore, bonusPoints } from '../js/games/skullking.js';
import { expected, excludedCards, points, ROUNDS } from '../js/games/barbu.js';
import { detail, aggregateRoutes, buildSchema, buildPrompt, countsOf, availableRoutes, updateLongest, routeCount, buildVerifyPrompt, buildVerifySchema, applyVerification, buildTilePrompt, mergeTileResults } from '../js/games/ttr.js';
import { MAP_ROUTES, CITIES, findRoute, longestPath, chainOrder } from '../js/games/ttr-map.js';
import { takerScore, donneScores, contractResult } from '../js/games/tarot.js';
import { handDetail, handScore, deckIssues, totals as f7Totals } from '../js/games/flip7.js';
import { ranking, winnersOf } from '../js/games/common.js';
import { toGeminiSchema, readResponse, explain, withFallback, modelOrder, tileGrid, tileRects, mapLimit } from '../js/ai.js';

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

test('Aventuriers : découpage en zones (zoom)', () => {
  assert.deepEqual(tileGrid(3000, 2000, 1), [3, 2]);
  assert.deepEqual(tileGrid(2000, 3000, 1), [2, 3]);
  assert.deepEqual(tileGrid(3000, 2000, 2), [2, 2]);
  assert.deepEqual(tileGrid(3000, 2000, 4), [2, 1]);
  const rects = tileRects(3000, 2000, 3, 2);
  assert.equal(rects.length, 6);
  // toute la photo est couverte, et les zones voisines se chevauchent
  assert.equal(rects[0].x, 0);
  const last = rects[5];
  assert.ok(Math.abs(last.x + last.w - 3000) <= 1 && Math.abs(last.y + last.h - 2000) <= 1, JSON.stringify(last));
  assert.ok(rects[1].x < rects[0].x + rects[0].w);
  assert.ok(rects[3].y < rects[0].y + rects[0].h);
  rects.forEach((r) => assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 3000 && r.y + r.h <= 2000));
  assert.match(buildTilePrompt(['vert'], 2, 6), /part 2 of 6/);
  assert.match(buildTilePrompt(['vert'], 2, 6), /Image 2 only/);
  const merged = mergeTileResults([
    { players: [{ color: 'green', routes: ['Roma – Venezia (2)'], stations: [] }], warnings: ['a'] },
    null,
    { players: [{ color: 'green', routes: ['Roma – Venezia (2)', 'Palermo – Roma (4)'], stations: [] }], warnings: ['a', 'b'] },
  ]);
  const [vert] = aggregateRoutes(merged, ['vert']);
  assert.deepEqual(vert.list, ['Palermo – Roma (4)', 'Roma – Venezia (2)']);
  assert.deepEqual(merged.warnings, ['a', 'b']);
});
pending.push(
  (async () => {
    let running = 0;
    let peak = 0;
    const outs = await mapLimit([1, 2, 3, 4, 5], 2, async (x) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (x === 3) throw new Error('boom');
      return x * 10;
    });
    assert.equal(peak, 2);
    assert.deepEqual(outs.map((o) => (o.ok ? o.value : 'err')), [10, 20, 'err', 40, 50]);
    ok++;
    console.log('✔ mapLimit : 2 appels à la fois, une erreur n\'arrête pas les autres');
  })(),
);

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
