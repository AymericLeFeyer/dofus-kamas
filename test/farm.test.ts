import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiplier, charRate, teamRate, ppFor100, projectionFactor, evaluate, zoneRates, COMMUNITY_MAX } from '../shared/farm.ts';
import type { Session } from '../shared/types.ts';

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('multiplicateur communautaire : au moins 1×, croissant, plafonné vers 2,5×', () => {
  assert.equal(multiplier(0), 1);
  near(multiplier(150), 0.74 + 1.755 / 2);
  assert.ok(multiplier(300) > multiplier(200));
  assert.ok(multiplier(5000) <= COMMUNITY_MAX);
});

test('multiplicateur linéaire : PP / 100', () => {
  assert.equal(multiplier(100, 'linear'), 1);
  assert.equal(multiplier(250, 'linear'), 2.5);
});

test('taux réel plafonné à 100 %', () => {
  assert.equal(charRate(90, 500), 1);
  near(charRate(10, 100, 'linear'), 0.1);
  near(teamRate(10, [100, 200], 'linear'), 0.15);
  assert.equal(teamRate(10, []), 0);
});

test('PP pour 100 % : inverse de la formule', () => {
  const pp = ppFor100(59)!;
  assert.ok(charRate(59, pp) >= 1);
  assert.ok(charRate(59, pp - 1) < 1);
  assert.equal(ppFor100(100), 0);
  assert.equal(ppFor100(10), null); // il faudrait 10× : impossible
  assert.equal(ppFor100(25, 'linear'), 400);
  assert.equal(ppFor100(0), null);
});

test('projection : plus de prospection, plus de drops ; taux inconnu → nombre de persos', () => {
  const f = projectionFactor([10], [100, 100], [200, 200]);
  near(f, multiplier(200) / multiplier(100));
  near(projectionFactor([10], [100], [100, 100]), 2);
  near(projectionFactor([], [100, 100, 100, 100], [100, 100]), 0.5);
  // un drop déjà à 100 % ne grimpe plus
  near(projectionFactor([100], [100], [300]), 1);
});

const session = (over: Partial<Session> = {}): Session => ({
  id: 1, subareaId: 1, startedAt: '2026-12-15', durationMin: 60, fights: 100, team: [100, 100], kamas: 1000, note: '',
  drops: { 1: 50, 2: 10 }, ...over,
});

test('évaluation : valeur, kamas par combat et par heure', () => {
  const prices = { 1: { itemId: 1, price: 100, sales30: 300, at: '2026-12-01' }, 2: { itemId: 2, price: 1000, sales30: null, at: '2026-12-10' } };
  const e = evaluate([session()], { 1: [10], 2: [5] }, prices, { formula: 'linear', sim: null, marketShare: 1 });
  assert.equal(e.value, 1000 + 50 * 100 + 10 * 1000);
  assert.equal(e.kpi, e.value / 100);
  assert.equal(e.kph, e.value);
  assert.equal(e.fightsPerHour, 100);
  assert.equal(e.oldestPrice, '2026-12-01');
  // 300 ventes / 30 j = 10 par jour : 50 par heure ne s'écoulent pas
  const it1 = e.items.find((i) => i.itemId === 1)!;
  assert.equal(it1.sellablePerHour, 10);
  assert.equal(it1.daysToSell, 5);
  assert.equal(e.kphSellable, 1000 + 10 * 100 + 10 * 1000);
});

test('évaluation simulée : la team simulée remplace celle de chaque session', () => {
  const prices = { 1: { itemId: 1, price: 10, sales30: null, at: 'x' } };
  const e = evaluate([session({ drops: { 1: 20 }, kamas: 0 })], { 1: [10] }, prices, { formula: 'linear', sim: [200, 200], marketShare: 1 });
  assert.equal(e.items[0]!.qtySim, 40);
  assert.equal(e.valueSim, 400);
  assert.equal(e.kpiSim, 4);
});

test('plusieurs sessions : totaux additionnés ; prix manquant compté', () => {
  const e = evaluate([session(), session({ id: 2, durationMin: 30, fights: 50 })], {}, {}, { formula: 'community', sim: null, marketShare: 1 });
  assert.equal(e.fights, 150);
  assert.equal(e.hours, 1.5);
  assert.equal(e.missingPrices, 2);
  assert.equal(e.kph, 2000 / 1.5);
});

test('taux de zone regroupés par objet', () => {
  assert.deepEqual(zoneRates([{ drops: [{ itemId: 1, rate: 5 }] }, { drops: [{ itemId: 1, rate: 7 }, { itemId: 2, rate: 1 }] }]), { 1: [5, 7], 2: [1] });
});

test('prospection totale : répartition gardée, total exact', async () => {
  const { withTotal, withSize, teamTotal } = await import('../shared/farm.ts');
  assert.deepEqual(withTotal([100, 300], 800), [200, 600]);
  assert.equal(teamTotal(withTotal([100, 100, 100], 1000)), 1000);
  assert.deepEqual(withTotal([0, 0], 300), [150, 150]);
  assert.deepEqual(withSize([100, 300], 3), [100, 300, 200]);
  assert.deepEqual(withSize([100, 300, 200], 2), [100, 300]);
  assert.equal(withSize([100], 12).length, 8);
});

test('estimation à la team actuelle : pas proportionnelle quand un drop est déjà presque à 100 %', async () => {
  const { evaluate, currentTeam } = await import('../shared/farm.ts');
  const team = currentTeam({ team: Array.from({ length: 8 }, () => ({ name: 'x', pp: 245 })), sim: { enabled: false, pps: [] } });
  assert.equal(team.length, 8);
  const old = Array(8).fill(153.5); // 1228 PP au total
  const s = { id: 1, subareaId: 1, startedAt: '', durationMin: 60, fights: 100, team: old, kamas: 0, note: '', drops: { 1: 700, 2: 50 } } as never;
  const e = evaluate([s], { 1: [40], 2: [2] }, { 1: { price: 10 } as never, 2: { price: 10 } as never }, { formula: 'community', sim: team, marketShare: 1 });
  const common = e.items.find((i) => i.itemId === 1)!; const rare = e.items.find((i) => i.itemId === 2)!;
  // le drop à 40 % de base est déjà à ~70 % : il plafonne ; le drop rare progresse bien plus
  assert.ok(common.qtySim / common.qty < rare.qtySim / rare.qty);
  assert.ok(common.qtySim / common.qty < 1.45); // 40 % × 1,79 ≈ 72 % → 100 % au plus
  assert.ok(rare.qtySim / rare.qty > 1.2);
});
