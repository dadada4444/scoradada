// Tests des calculs de points. Lancer avec : node tests/scoring.test.mjs
import assert from 'node:assert/strict';
import { roundScore, bonusPoints } from '../js/games/skullking.js';
import { expected, excludedCards, points, ROUNDS } from '../js/games/barbu.js';
import { detail } from '../js/games/ttr.js';
import { takerScore, donneScores, contractResult } from '../js/games/tarot.js';
import { ranking, winnersOf } from '../js/games/common.js';

let ok = 0;
const test = (name, fn) => {
  fn();
  ok++;
  console.log('✔', name);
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

// ---- Classement ----
test('Classement ex æquo et règle min', () => {
  const players = [{ name: 'A' }, { name: 'B' }, { name: 'C' }];
  const r = ranking(players, [50, 80, 50], 'min');
  assert.deepEqual(r.map((x) => [x.name, x.rank]), [['A', 1], ['C', 1], ['B', 3]]);
  assert.deepEqual(winnersOf([50, 80, 50], 'min'), [0, 2]);
  assert.deepEqual(winnersOf([50, 80, 50], 'max'), [1]);
});

console.log(`\n${ok} tests réussis`);
