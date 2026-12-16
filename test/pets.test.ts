import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maxUnitPrice, unitsTo100, PET_XP_100 } from '../shared/pets.ts';
import { parsePetTable } from '../server/pets.ts';

test('familiers : prix max par unité, limité par la croquette ou par le budget', () => {
  // 2 XP par unité, croquette à 20 000 pour 500 XP → 40 kamas l'XP → 80 l'unité
  const a = maxUnitPrice(2, 20000, null);
  assert.equal(a.max, 80); assert.equal(a.limit, 'croquette');
  // budget de 1 961 590 pour le niveau 100 → 10 kamas l'XP → 20 l'unité, plus bas : c'est lui qui limite
  const b = maxUnitPrice(2, 20000, 1961590);
  assert.equal(b.max, 20); assert.equal(b.limit, 'budget'); assert.equal(b.byCroquette, 80);
  assert.equal(unitsTo100(500), Math.ceil(PET_XP_100 / 500));
});

test('familiers : lecture du tableau Jeuxonline', () => {
  const html = `<table><tr><th>Ressource</th><th>Type</th><th>1</th><th>10</th><th>100</th><th>1000</th></tr>
    <tr><td>Estomac de Gliglidoudur</td><td>Droppable</td><td>25</td><td>259</td><td>2597</td><td>25 971</td></tr>
    <tr><td>Langue d&#039;Abra</td><td>Droppable</td><td>0</td><td>1</td><td>13</td><td>138</td></tr>
    <tr><td>Croquette enrichie</td><td>Achat</td><td>500</td><td>5000</td><td>50000</td><td>500000</td></tr></table>`;
  assert.deepEqual(parsePetTable(html), [{ name: 'Estomac de Gliglidoudur', xp: 25.971 }, { name: "Langue d'Abra", xp: 0.138 }]);
});

test('candidats : nourriture la moins chère et gain de revente niveau 100', async () => {
  const { cheapestXp, evalCandidate } = await import('../shared/pets.ts');
  const P = (price: number) => ({ itemId: 0, price, sales30: null, at: '' });
  const foods = [{ name: 'A', xp: 10, item: { id: 1, name: 'A', img: '', level: 1, typeName: '' } }, { name: 'B', xp: 2, item: { id: 2, name: 'B', img: '', level: 1, typeName: '' } }];
  // croquette 40 kamas/XP ; A à 300 pour 10 XP = 30/XP ; B à 100 pour 2 XP = 50/XP
  const x = cheapestXp(foods, { 1: P(300), 2: P(100) }, 20000);
  assert.equal(x.name, 'A'); assert.equal(x.perXp, 30);
  const c = { itemId: 9, addedAt: '', price1: 100000, price100: 8000000, obtainItem: 5, obtainQty: 100, obtainManual: null, useObtain: false, note: '' };
  const feed = 30 * 196159;
  const buy = evalCandidate(c, { 5: P(500) }, feed, 0.02);
  assert.equal(buy.obtainCost, 50000);
  assert.equal(buy.acquire, 100000);
  assert.equal(buy.gain100, 8000000 * 0.98 - 100000 - feed);
  assert.equal(buy.gainObtain1, 100000 * 0.98 - 50000);
  const got = evalCandidate({ ...c, useObtain: true }, { 5: P(500) }, feed, 0.02);
  assert.equal(got.acquire, 50000);
});
