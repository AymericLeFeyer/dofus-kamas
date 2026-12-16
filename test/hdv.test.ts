import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoriesFromTypes, categoryOf, median, salesByDay, sellStats, daysToSell } from '../shared/hdv.ts';
import type { Listing } from '../shared/types.ts';

test('HDV : familles Huzounet rangées dans nos quatre HDV, animaux à part', () => {
  const map = categoriesFromTypes({ categories: [
    { key: 'resources', types: [{ name: 'Plume' }] }, { key: 'runes', types: [{ name: 'Rune de forgemagie' }] },
    { key: 'equipment', types: [{ name: 'Amulette' }, { name: 'Familier' }] }, { key: 'consumables', types: [{ name: 'Potion' }, { name: 'Monture domptée' }] },
    { key: 'inconnue', types: [{ name: 'Truc' }] },
  ] });
  assert.equal(categoryOf('Plume', map), 'ressources');
  assert.equal(categoryOf('Rune de forgemagie', map), 'ressources');
  assert.equal(categoryOf('Amulette', map), 'equipements');
  assert.equal(categoryOf('Familier', map), 'animaux');
  assert.equal(categoryOf('Monture domptée', map), 'animaux');
  assert.equal(categoryOf('Potion', map), 'consommables');
  assert.equal(categoryOf('Truc', map), 'ressources');
  assert.equal(categoryOf('Familier', {}), 'animaux');
  assert.deepEqual(categoriesFromTypes(null), {});
});

const L = (id: number, itemId: number, count: number, price: number, listedAt: string, soldAt: string | null): Listing =>
  ({ id, itemId, lot: 100, count, price, listedAt, soldAt, note: '' });

test('HDV : ventes par jour et délai de vente par objet (pondéré par lot)', () => {
  const sold = [
    L(1, 7, 2, 1000, '2026-12-10T10:00:00Z', '2026-12-11T10:00:00Z'),
    L(2, 7, 1, 1200, '2026-12-10T10:00:00Z', '2026-12-14T10:00:00Z'),
    L(3, 8, 1, 500, '2026-12-11T10:00:00Z', '2026-12-11T20:00:00Z'),
  ];
  assert.equal(daysToSell(sold[0]!), 1);
  const days = salesByDay(sold);
  assert.equal(days.get('2026-12-11')?.kamas, 2500);
  assert.equal(days.get('2026-12-11')?.lots, 3);
  assert.equal(days.get('2026-12-14')?.kamas, 1200);
  const s = sellStats(sold).get(7)!;
  assert.equal(s.lots, 3); assert.equal(s.kamas, 3200);
  assert.equal(s.avgDays, 2); assert.equal(s.medianDays, 1);
  assert.equal(median([]), null); assert.equal(median([1, 3]), 2);
});
