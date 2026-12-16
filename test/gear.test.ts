import { test } from 'node:test';
import assert from 'node:assert/strict';
import { craftCost, evalGear } from '../shared/gear.ts';
import type { Gear } from '../shared/types.ts';

const P = (price: number | null, sales30: number | null = null) => ({ itemId: 0, price, sales30, at: '2026-12-01' });
const gear: Gear = { itemId: 1, addedAt: '', ingredients: [{ itemId: 10, qty: 3 }, { itemId: 11, qty: 2 }], job: null, craftManual: null, fmCost: 5000, fmPrice: 60000, note: '' };

test('craft : somme des ressources, null si un prix manque, coût saisi prioritaire', () => {
  assert.deepEqual(craftCost(gear, { 10: P(1000), 11: P(500) }), { cost: 4000, partial: 4000, missing: 0, manual: false });
  assert.equal(craftCost(gear, { 10: P(1000) }).cost, null);
  assert.equal(craftCost({ ...gear, craftManual: 9000 }, { 10: P(1000) }).cost, 9000);
});

test('brisage : valeur à 100 %, seuil de rentabilité et verdict', () => {
  const prices = { 1: P(20000, 90), 10: P(1000), 11: P(500) };
  const breaks = [
    { id: 1, itemId: 1, at: '2026-12-01', coef: 200, runes: 10000, qty: 1, cost: 4000, note: '' },
    { id: 2, itemId: 1, at: '2026-12-08', coef: 100, runes: 5000, qty: 1, cost: 4000, note: '' },
  ];
  const e = evalGear(gear, prices, breaks, { tax: 0.02, marketShare: 1 });
  assert.equal(e.cost, 4000); assert.equal(e.costSource, 'craft');
  assert.equal(e.runesAt100, 5000);
  assert.equal(e.breakeven, 80); // rentable au-dessus de 80 %
  assert.equal(e.last!.id, 2); assert.equal(e.breakGain, 1000);
  assert.equal(e.sellGain, 20000 * 0.98 - 4000); // revendre le craft rapporte plus
  assert.equal(e.verdict, 'vendre');
  assert.equal(e.fmGain, 60000 * 0.98 - 4000 - 5000);
  assert.equal(e.fmPerDay, e.fmGain! * 3);
});

test('brisage rentable quand les runes dépassent la revente', () => {
  const e = evalGear({ ...gear, ingredients: null }, { 1: P(3000) }, [{ id: 1, itemId: 1, at: '2026-12-01', coef: 300, runes: 9000, qty: 2, cost: null, note: '' }], { tax: 0.02, marketShare: 1 });
  assert.equal(e.costSource, 'achat'); assert.equal(e.breakGain, 6000); assert.equal(e.verdict, 'briser');
  assert.equal(e.breakeven, 100);
});
