import { test } from 'node:test';
import assert from 'node:assert/strict';
import { match, parsePage } from '../server/doob.ts';

const page = `<html><script type="application/json" id="farm-data">{"measured":[
  {"n":"Forêt d'Astrub","r":"Astrub","k":25574.33,"h":4186793.45,"d":"21/10/2026","u":"/farm/astrub/foret-d-astrub/"},
  {"n":"Pins perdus","r":"Île de Frigost","k":54998.3,"h":2880749.01,"d":"—","u":"/farm/x/"},
  {"n":"Champs","r":"Incarnam","k":9742,"h":2421169,"d":"11/10/2026","u":"/farm/y/"},
  {"n":"Inconnue","r":"Nulle part","k":1,"h":1,"d":"—","u":"/z/"}
], "wip": [], "regions": []}</script></html>`;

const subs = [
  { id: 1, name: "Forêt d'Astrub", areaName: 'Astrub' },
  { id: 2, name: 'Forêt des pins perdus', areaName: 'Île de Frigost' },
  { id: 3, name: 'Champs', areaName: 'Incarnam' },
  { id: 4, name: 'Champs', areaName: 'Amakna' },
];

test('Doob : lecture de la page et rapprochement des zones', () => {
  const { zones, unmatched } = match(parsePage(page) as never, subs);
  assert.equal(zones[1]!.kph, 4186793);
  assert.equal(zones[1]!.date, '21/10/2026');
  assert.equal(zones[2]!.kph, 2880749); // nom contenu dans la région
  assert.equal(zones[2]!.date, null);
  assert.equal(zones[3]!.kph, 2421169); // homonyme départagé par la région
  assert.equal(zones[4], undefined);
  assert.deepEqual(unmatched, ['Inconnue (Nulle part)']);
});

test('Doob : page sans données → erreur lisible', () => {
  assert.throws(() => parsePage('<html></html>'), /introuvables/);
});
