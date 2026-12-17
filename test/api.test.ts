// Routes de l'API appelées directement, sur une base temporaire (sans réseau : les objets sont déjà en base).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dofus-kamas-'));
process.env.DATA_DIR = dir;
process.env.DB_FILE = path.join(dir, 'test.db');

const { routes } = await import('../server/http.ts');
await import('../server/routes.ts');
const { run } = await import('../server/db.ts');

run(`INSERT INTO subareas(id,area_id,name,level,monster_ids,dungeon,detail_at) VALUES(444,45,'Champs',5,'[]',0,'2026-01-01')`);
for (const i of [519, 16512]) run(`INSERT INTO items(id,name,img,level,type_name) VALUES(?,?,'',1,'Plume')`, i, `Objet ${i}`);
// types d'objets Huzounet déjà lus aujourd'hui : aucune route n'appelle le réseau
const { setSetting } = await import('../server/db.ts');
setSetting('huzTypes', { at: new Date().toISOString(), map: { Plume: 'ressources', Familier: 'animaux' } });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(method: string, url: string, body: Record<string, unknown> = {}): Promise<any> {
  const u = new URL(url, 'http://x');
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.re.exec(u.pathname);
    if (m) return r.handler({ params: { ...m.groups }, body, query: u.searchParams });
  }
  throw new Error(`route absente : ${method} ${url}`);
}

test('une modification partielle de session garde les autres champs et les drops', async () => {
  const { id } = await call('POST', '/api/sessions', { subareaId: 444, startedAt: '2026-12-15T10:00:00Z', durationMin: 60, fights: 100, team: [100, 200], kamas: 5000, drops: { 519: 10 } });
  await call('PUT', `/api/sessions/${id}`, { fights: 248 });
  await call('PUT', `/api/sessions/${id}/drops/16512`, { qty: 7 });
  const z = await call('GET', '/api/zones/444');
  const s = z.sessions.find((x: { id: number }) => x.id === id);
  assert.equal(s.fights, 248);
  assert.equal(s.kamas, 5000);
  assert.deepEqual(s.team, [100, 200]);
  assert.deepEqual(s.drops, { 519: 10, 16512: 7 });
  await call('PUT', `/api/sessions/${id}/drops/519`, { qty: 0 });
  const z2 = await call('GET', '/api/zones/444');
  assert.deepEqual(z2.sessions.find((x: { id: number }) => x.id === id).drops, { 16512: 7 });
});

test('prix : un relevé par jour, prix et ventes mis à jour séparément', async () => {
  await call('PUT', '/api/prices/519', { price: 120 });
  await call('PUT', '/api/prices/519', { sales30: 3000 });
  const rows = await call('GET', '/api/prices');
  const p = rows.find((r: { id: number }) => r.id === 519);
  assert.equal(p.price, 120);
  assert.equal(p.sales30, 3000);
  assert.equal(p.history.length, 1);
});

test('session en direct : compter, corriger, terminer', async () => {
  await call('POST', '/api/live/start', { subareaId: 444 });
  await assert.rejects(call('POST', '/api/live/start', { subareaId: 444 }), /déjà en cours/);
  await call('POST', '/api/live/fight');
  await call('POST', '/api/live/fight');
  await call('POST', '/api/live/fight', { delta: -1 });
  await call('POST', '/api/live/pause');
  const l = await call('GET', '/api/live');
  assert.equal(l.fights, 1);
  assert.equal(l.runningSince, null);
  await call('POST', '/api/live/fight'); // compter relance le chrono
  assert.ok((await call('GET', '/api/live')).runningSince);
  const r = await call('POST', '/api/live/stop');
  assert.equal(r.subareaId, 444);
  assert.equal(await call('GET', '/api/live'), null);
  const z = await call('GET', '/api/zones/444');
  assert.equal(z.sessions.find((x: { id: number }) => x.id === r.id).fights, 2);
});

test('réglages : validation et fusion', async () => {
  const s = await call('PUT', '/api/settings', { sim: { enabled: true, pps: [300, 300] } });
  assert.equal(s.sim.pps.length, 2);
  assert.equal(s.team.length, 8);
  await assert.rejects(call('PUT', '/api/settings', { formula: 'magie' }));
});

test('équipements : suivi, modification partielle, brisages', async () => {
  // recette déjà en base : pas d'appel à DofusDB
  run(`INSERT INTO items(id,name,img,level,type_name) VALUES(2469,'Gelano','',60,'Anneau')`);
  run(`INSERT INTO recipes(item_id,ingredients,job,fetched_at) VALUES(2469,'[{"itemId":519,"qty":5}]','Bijoutier','2026-01-01')`);
  await call('POST', '/api/gear', { itemId: 2469 });
  await call('PUT', '/api/gear/2469', { fmPrice: 120000 });
  await call('PUT', '/api/gear/2469', { fmCost: 15000 });
  const { id } = await call('POST', '/api/breaks', { itemId: 2469, coef: 850, runes: 42000 });
  await call('PUT', `/api/breaks/${id}`, { qty: 3 });
  const d = await call('GET', '/api/gear');
  assert.equal(d.gear.length, 1);
  assert.deepEqual(d.gear[0].ingredients, [{ itemId: 519, qty: 5 }]);
  assert.equal(d.gear[0].fmPrice, 120000);
  assert.equal(d.gear[0].fmCost, 15000);
  assert.equal(d.items[519].name, 'Objet 519');
  assert.equal(d.breaks[0].qty, 3);
  assert.equal(d.breaks[0].runes, 42000);
  await call('DELETE', '/api/gear/2469');
  assert.equal((await call('GET', '/api/gear')).breaks.length, 0);
});

test('candidats : l\'obtention lue sur DofusDB est rendue avec le candidat', async () => {
  const sources = [{ kind: 'succes', id: 1, name: 'Succès inventé' }];
  run(`INSERT INTO pet_candidates(item_id, added_at, sources) VALUES(519, '2026-01-01', ?)`, JSON.stringify(sources));
  run(`INSERT INTO pet_candidates(item_id, added_at, sources) VALUES(16512, '2026-01-02', '[]')`);
  const d = await call('GET', '/api/pets/candidates');
  assert.deepEqual(d.candidates.find((c: { itemId: number }) => c.itemId === 519).sources, sources);
  assert.deepEqual(d.candidates.find((c: { itemId: number }) => c.itemId === 16512).sources, []);
});

test('candidats : ventes 30 j saisies sans toucher aux autres champs', async () => {
  await call('PUT', '/api/pets/candidates/519', { price100: 900000 });
  await call('PUT', '/api/pets/candidates/519', { sales30: 12 });
  const c = (await call('GET', '/api/pets/candidates')).candidates.find((x: { itemId: number }) => x.itemId === 519);
  assert.equal(c.sales30, 12);
  assert.equal(c.price100, 900000);
  await assert.rejects(call('PUT', '/api/pets/candidates/424242', { sales30: 1 }), /Introuvable/);
});

test('prix : un prix Huzounet ne remplace que s\'il est observé après le dernier relevé', async () => {
  const { isNewer } = await import('../server/routes.ts');
  const mine = { at: '2026-12-16T10:00:00Z', observed_at: null };
  assert.equal(isNewer('2026-12-16T09:00:00Z', mine), false);
  assert.equal(isNewer('2026-12-16T11:00:00Z', mine), true);
  assert.equal(isNewer(null, mine), false);
  assert.equal(isNewer(null, undefined), true);
  assert.equal(isNewer('2026-12-15T00:00:00Z', { at: '2026-12-16T10:00:00Z', observed_at: '2026-12-14T00:00:00Z' }), true);
});

test('hôtel des ventes : mise en vente par lots, vente partielle, vendu groupé, retrait', async () => {
  await call('POST', '/api/listings', { itemId: 519, listedAt: '2026-12-10T10:00:00Z', lines: [{ lot: 100, count: 14, price: 5000 }, { lot: 1000, count: 3, price: 48000 }] });
  let open = await call('GET', '/api/listings?status=open');
  assert.equal(open.listings.length, 2);
  assert.equal(open.items[519].category, 'ressources');
  const hundred = open.listings.find((l: { lot: number }) => l.lot === 100);
  const thousand = open.listings.find((l: { lot: number }) => l.lot === 1000);
  await call('PUT', '/api/listings', { ids: [hundred.id], cost: 1500 });
  await call('POST', `/api/listings/${hundred.id}/sell`, { count: 4, soldAt: '2026-12-12T10:00:00Z' });
  await assert.rejects(call('POST', `/api/listings/${hundred.id}/sell`, { count: 50 }), /Seulement 10 lots/);
  await call('PUT', '/api/listings', { ids: [thousand.id], price: 45000 });
  await call('PUT', '/api/listings', { ids: [hundred.id], cost: 1200 });
  await call('PUT', '/api/listings', { ids: [thousand.id], soldAt: '2026-12-13T10:00:00Z' });
  open = await call('GET', '/api/listings?status=open');
  assert.deepEqual(open.listings.map((l: { count: number }) => l.count), [10]);
  const sold = await call('GET', '/api/listings?status=sold');
  assert.deepEqual(sold.listings.map((l: { count: number; price: number; cost: number | null }) => [l.count, l.price, l.cost]), [[3, 45000, null], [4, 5000, 1500]]);
  assert.equal(open.listings[0].cost, 1200);
  await call('POST', '/api/listings/delete', { ids: [hundred.id] });
  assert.equal((await call('GET', '/api/listings?status=open')).listings.length, 0);
  await assert.rejects(call('POST', '/api/listings', { itemId: 519, lines: [{ lot: 50, count: 1, price: 1 }] }));
});

test('personnages : la team des Réglages est reprise, la team farm pilote les calculs', async () => {
  const { getSettings } = await import('../server/db.ts');
  let d = await call('GET', '/api/characters');
  assert.equal(d.characters.length, getSettings().team.length);
  assert.deepEqual(d.farmTeam, d.characters.map((c: { id: number }) => c.id));
  const { id: cra } = await call('POST', '/api/characters', { name: 'Cra test', breed: 'Crâ', level: 180, pp: 300 });
  await call('PUT', '/api/characters', { farmTeam: [cra, d.characters[0].id] });
  assert.deepEqual(getSettings().team, [{ name: 'Cra test', pp: 300 }, { name: d.characters[0].name, pp: d.characters[0].pp }]);
  await call('PUT', `/api/characters/${cra}`, { pp: 350, skin: 'data:image/webp;base64,AAAA' });
  assert.equal(getSettings().team[0]!.pp, 350);
  await assert.rejects(call('PUT', `/api/characters/${cra}`, { skin: 'javascript:alert(1)' }), /Image invalide/);
  await assert.rejects(call('PUT', '/api/characters', { farmTeam: [] }));
  await assert.rejects(call('PUT', '/api/characters', { farmTeam: [cra, cra] }), /double/);
  await call('PUT', '/api/characters', { farmTeam: [cra] });
  await assert.rejects(call('DELETE', `/api/characters/${cra}`), /seul personnage/);
  await call('DELETE', `/api/characters/${d.characters[1].id}`);
  d = await call('GET', '/api/characters');
  assert.equal(d.characters.find((c: { id: number }) => c.id === cra).skin, 'data:image/webp;base64,AAAA');
});

test('candidats : personnages qui ont obtenu le familier', async () => {
  await call('PUT', '/api/pets/candidates/519', { obtainedBy: [3, 5] });
  const c = (await call('GET', '/api/pets/candidates')).candidates.find((x: { itemId: number }) => x.itemId === 519);
  assert.deepEqual(c.obtainedBy, [3, 5]);
});
