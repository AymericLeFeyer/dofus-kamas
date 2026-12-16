import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maxUnitPrice, unitsTo100, PET_XP_100, dofusRefs, sourceSummary } from '../shared/pets.ts';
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

test('candidats : gain de revente niveau 100', async () => {
  const { evalCandidate } = await import('../shared/pets.ts');
  const P = (price: number) => ({ itemId: 0, price, sales30: null, at: '' });
  const c = { itemId: 9, addedAt: '', price1: 100000, price100: 8000000, sales30: null, obtainItem: 5, obtainQty: 100, obtainManual: null, useObtain: false, note: '', obtainedBy: [], sources: null };
  const buy = evalCandidate(c, { 5: P(500) }, 0.02, 'achat', null);
  assert.equal(buy.obtainCost, 50000);
  assert.equal(buy.acquire, 100000);
  assert.equal(buy.gain100, 8000000 * 0.98 - 100000);
  const got = evalCandidate(c, { 5: P(500) }, 0.02, 'obtention', null);
  assert.equal(got.acquire, 50000);
  // budget nourriture compté : gain au pire et marge minimale sur acquisition + budget
  const fed = evalCandidate(c, { 5: P(500) }, 0.02, 'achat', 2000000);
  assert.equal(fed.gain100, 8000000 * 0.98 - 100000 - 2000000);
  assert.equal(fed.margin100, fed.gain100! / 2100000);
});

test('familiers : références DofusDB (identifiants seuls ou fiches) et résumé de l\'obtention', () => {
  assert.deepEqual(dofusRefs([12, { id: 7, name: { fr: 'Succès inventé' }, description: { fr: 'Faire un truc' } }, { name: 'sans id' }, 'x']),
    [{ id: 12 }, { id: 7, name: 'Succès inventé', description: 'Faire un truc' }]);
  assert.deepEqual(dofusRefs(undefined), []);
  assert.deepEqual(dofusRefs([{ id: 3, name: { fr: '' } }]), [{ id: 3 }]);
  assert.equal(sourceSummary(null), '');
  assert.equal(sourceSummary([]), '');
  assert.equal(sourceSummary([{ kind: 'succes', id: 1, name: 'A' }, { kind: 'monstre', id: 2, name: 'B' }]), 'Succès : A (+1)');
});

test('candidats : échange lu sur la fiche Huzounet et note de l\'obtention', async () => {
  const { parseExchange, exchangeNote } = await import('../server/huzounet.ts');
  const ex = parseExchange({ exchange: {
    npc: 'PNJ inventé', location: '[1,2] (Boutique)', requirements: 'Condition : niveau 10.', oncePerCharacter: true,
    ingredients: [{ id: 5, name: 'Ressource A', quantity: 50, tradable: false }, { id: 6, name: 'Ressource B', quantity: 3 }, { name: 'sans id', quantity: 1 }],
  } });
  assert.deepEqual(ex?.ingredients, [{ id: 5, name: 'Ressource A', quantity: 50, tradable: false }, { id: 6, name: 'Ressource B', quantity: 3, tradable: true }]);
  assert.equal(exchangeNote(ex!), 'PNJ inventé [1,2] (Boutique) · 50 × Ressource A (non échangeable) + 3 × Ressource B · Condition : niveau 10. · Une fois par personnage.');
  assert.equal(parseExchange({ exchange: null }), null);
  assert.equal(parseExchange({ exchange: { npc: 'x', ingredients: [] } }), null);
  assert.equal(parseExchange(null), null);
});
