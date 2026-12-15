import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, dropsForZone, eklameFor } from '../shared/drops.ts';

test('viande : niveau de Chasseur → drop de métier', () => {
  assert.deepEqual(classify('Pj>41,9&CU>0'), { kind: 'job', jobId: 41 });
  assert.deepEqual(classify('PZ=1&PJ=28'), { kind: 'job', jobId: 28 });
});

test('anomalie temporelle, drop global', () => {
  assert.equal(classify('(HA=50|HS=3383)&Az=1&Pm!28049666', true).kind, 'anomaly');
  assert.equal(classify('PL<50&PB!536', true).kind, 'global');
  assert.equal(classify('', false).kind, 'base');
});

test('conditions neutres : niveau du perso, arène', () => {
  assert.deepEqual(classify('Sc!629&Ms=0&PL>0&PL<91'), { kind: 'base' });
});

test('donjon / hors donjon et sous-zone imposée', () => {
  assert.deepEqual(classify('Mt=0&Ms=0&PB=61'), { kind: 'base', dungeon: false, subarea: 61 });
  assert.deepEqual(classify('Ms=0&Mt=1'), { kind: 'base', dungeon: true });
});

test('quête, événement, objets possédés, code inconnu : écartés', () => {
  for (const c of ['Qa=385&PO<2269,10', 'PL>9&PL<31&DD<30,21172&Sc=944', 'Sv=946,5', 'Qa=1198', 'Zz=3']) assert.equal(classify(c).kind, 'skip', c);
});

test('drops filtrés selon la zone', () => {
  const drops = [{ itemId: 1, rate: 5 }, { itemId: 2, rate: 1, dungeon: true }, { itemId: 3, rate: 1, dungeon: false, subarea: 61 }];
  assert.deepEqual(dropsForZone(drops, { id: 61, dungeon: false }).map((d) => d.itemId), [1, 3]);
  assert.deepEqual(dropsForZone(drops, { id: 5, dungeon: false }).map((d) => d.itemId), [1]);
  assert.deepEqual(dropsForZone(drops, { id: 5, dungeon: true }).map((d) => d.itemId), [1, 2]);
});

test('palier d’Éklâme selon le niveau des monstres', () => {
  assert.equal(eklameFor(5), 31518);
  assert.equal(eklameFor(50), 31519);
  assert.equal(eklameFor(149), 31520);
  assert.equal(eklameFor(200), 31522);
});
