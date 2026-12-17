// Routes de l'API : zones, sessions, prix HDV, réglages, session en direct (compteur de combats).
import { z } from 'zod';
import { route, parse, bad, notFound } from './http.ts';
import { all, get, run, tx, getSetting, setSetting, getSettings } from './db.ts';
import { syncZones, syncState, loadZone, loadItems, searchItems, searchGear, loadRecipe, searchPets, loadPetSources } from './dofusdb.ts';
import { doobData, refreshDoob } from './doob.ts';
import { petRows, petState, petSourceChanged, refreshPets } from './pets.ts';
import { huzPrices, huzExchange, exchangeNote, huzCategories } from './huzounet.ts';
import { categoryOf } from '../shared/hdv.ts';
import type { Break, Gear, GearData, PetData, PetCandidate, PetCandidates, PetSource, DropInfo, Item, Live, Meta, Monster, MonsterDrop, Overview, Price, PriceRow, Session, Settings, HuzResult, Character, Characters, Listing, Listings, ListingItem, ZoneDetail, ZoneSummary } from '../shared/types.ts';
import { zoneRates } from '../shared/farm.ts';
import { dropsForZone, eklameFor } from '../shared/drops.ts';

// --- lecture ---

const ZONE_SQL = `SELECT s.id, s.name, s.area_id AS areaId, COALESCE(a.name,'') AS areaName, s.level, s.monster_ids, s.dungeon,
  (SELECT COUNT(*) FROM sessions x WHERE x.subarea_id=s.id) AS sessions,
  (SELECT MAX(started_at) FROM sessions x WHERE x.subarea_id=s.id) AS lastSession
  FROM subareas s LEFT JOIN areas a ON a.id=s.area_id`;

const toZone = (r: Record<string, unknown>): ZoneSummary => ({
  id: r.id as number, name: r.name as string, areaId: r.areaId as number, areaName: r.areaName as string, level: r.level as number,
  monsterCount: (JSON.parse(r.monster_ids as string) as number[]).length, dungeon: !!r.dungeon,
  sessions: r.sessions as number, lastSession: (r.lastSession as string | null) ?? null,
});

const toItem = (r: Record<string, unknown>): Item => ({ id: r.id as number, name: r.name as string, img: r.img as string, level: r.level as number, typeName: r.type_name as string });

/** Monstres d'une zone, avec seulement les drops possibles dans cette zone. */
function monstersOf(zone: { id: number; dungeon: boolean; monster_ids: string }): Monster[] {
  const ids: number[] = JSON.parse(zone.monster_ids);
  if (!ids.length) return [];
  const excluded = new Set(all<{ id: number }>('SELECT id FROM items WHERE excluded=1').map((r) => r.id));
  return all(`SELECT * FROM monsters WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map((m) => ({
    id: m.id, name: m.name, img: m.img, levelMin: m.level_min, levelMax: m.level_max, boss: !!m.boss,
    drops: dropsForZone(JSON.parse(m.drops) as MonsterDrop[], { id: zone.id, dungeon: !!zone.dungeon }).filter((d) => !excluded.has(d.itemId)),
  }));
}

/** Type de drop de chaque objet d'une zone, plus l'Éklâme du palier de ses monstres. */
function dropInfo(monsters: Monster[]): { info: Record<number, DropInfo>; eklame: number | null } {
  const jobs = getSetting<Record<string, string>>('jobs', {});
  const info: Record<number, DropInfo> = {};
  for (const m of monsters) for (const d of m.drops) {
    if (!d.kind || d.kind === 'base' || info[d.itemId]) continue;
    info[d.itemId] = { kind: d.kind, label: d.kind === 'job' ? jobs[d.jobId ?? -1] ?? 'Métier' : d.kind === 'anomaly' ? 'Anomalie' : 'Global' };
  }
  const fighters = monsters.filter((m) => m.drops.length);
  if (!fighters.length) return { info, eklame: null };
  const eklame = eklameFor(Math.max(...fighters.map((m) => m.levelMax)));
  info[eklame] = { kind: 'global', label: 'Global · 1 à 4 %' };
  return { info, eklame };
}

function itemsOf(ids: number[]): Item[] {
  if (!ids.length) return [];
  return all(`SELECT * FROM items WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map(toItem);
}

/** Dernier prix connu de chaque objet. */
function latestPrices(): Record<number, Price> {
  const out: Record<number, Price> = {};
  for (const p of all(`SELECT p.item_id, p.price, p.sales30, p.at, p.source, p.observed_at FROM prices p
      JOIN (SELECT item_id, MAX(id) AS id FROM prices GROUP BY item_id) l ON l.id=p.id`)) {
    out[p.item_id] = { itemId: p.item_id, price: p.price, sales30: p.sales30, at: p.at, source: p.source ?? null, observedAt: p.observed_at ?? null };
  }
  return out;
}

function sessions(where = '', ...p: (number | string)[]): Session[] {
  const rows = all(`SELECT * FROM sessions ${where} ORDER BY started_at DESC, id DESC`, ...p);
  const drops = new Map<number, Record<number, number>>();
  if (rows.length) {
    for (const d of all(`SELECT * FROM session_drops WHERE session_id IN (${rows.map(() => '?').join(',')})`, ...rows.map((r) => r.id))) {
      const m = drops.get(d.session_id) ?? {};
      m[d.item_id] = d.qty;
      drops.set(d.session_id, m);
    }
  }
  return rows.map((r) => ({
    id: r.id, subareaId: r.subarea_id, startedAt: r.started_at, durationMin: r.duration_min, fights: r.fights,
    team: JSON.parse(r.team), kamas: r.kamas, note: r.note, drops: drops.get(r.id) ?? {},
  }));
}

const live = (): Live | null => getSetting<Live | null>('live', null);

route('GET', '/api/meta', (): Meta => {
  const zones = get<{ n: number }>('SELECT COUNT(*) AS n FROM subareas')!.n;
  if (!zones && !syncState().running && !syncState().error) syncZones().catch(() => {});
  return { settings: getSettings(), sync: { ...syncState(), zones }, live: live() };
});

route('POST', '/api/sync', async () => { await syncZones(); return { ok: true }; });

route('GET', '/api/zones', () => all(`${ZONE_SQL} ORDER BY s.level, a.name, s.name`).map(toZone));

/** Kamas/h de Doob par zone (relus au plus une fois par jour, en arrière-plan). */
route('GET', '/api/doob', () => { refreshDoob().catch(() => {}); return doobData(); });
route('POST', '/api/doob/refresh', async () => { await refreshDoob(true); return doobData(); });

const id = (v: unknown) => parse(z.coerce.number().int().positive(), v, 'id');

route('GET', '/api/zones/:id', async ({ params, query }): Promise<ZoneDetail> => {
  const zid = id(params.id);
  await loadZone(zid, query.get('refresh') === '1');
  const row = get(`${ZONE_SQL} WHERE s.id=?`, zid);
  if (!row) throw notFound();
  const monsters = monstersOf(row as { id: number; dungeon: boolean; monster_ids: string });
  const list = sessions('WHERE subarea_id=?', zid);
  const { info, eklame } = dropInfo(monsters);
  const itemIds = new Set<number>(monsters.flatMap((m) => m.drops.map((d) => d.itemId)));
  if (eklame) itemIds.add(eklame);
  for (const s of list) for (const k of Object.keys(s.drops)) itemIds.add(Number(k));
  return { zone: toZone(row), monsters, items: itemsOf([...itemIds]), prices: latestPrices(), sessions: list, info };
});

route('GET', '/api/overview', (): Overview => {
  const list = sessions();
  const zoneIds = [...new Set(list.map((s) => s.subareaId))];
  const zones = zoneIds.length ? all(`${ZONE_SQL} WHERE s.id IN (${zoneIds.map(() => '?').join(',')})`, ...zoneIds) : [];
  const rates: Overview['rates'] = {};
  const itemIds = new Set<number>();
  for (const z of zones) {
    rates[z.id] = zoneRates(monstersOf(z as { id: number; dungeon: boolean; monster_ids: string }));
    for (const k of Object.keys(rates[z.id]!)) itemIds.add(Number(k));
  }
  for (const s of list) for (const k of Object.keys(s.drops)) itemIds.add(Number(k));
  return { zones: zones.map(toZone), rates, items: itemsOf([...itemIds]), prices: latestPrices(), sessions: list };
});

route('GET', '/api/items/search', async ({ query }) => {
  const q = (query.get('q') ?? '').trim();
  if (q.length < 2) return [];
  return itemsOf(await searchItems(q));
});

// --- sessions ---

const SessionShape = {
  subareaId: z.number().int().positive(),
  startedAt: z.string().min(10),
  durationMin: z.number().positive('La durée doit être positive').max(24 * 60),
  fights: z.number().int().min(0),
  team: z.array(z.number().min(0).max(1000)).min(1, 'Au moins un personnage').max(8),
  kamas: z.number().int().min(0),
  note: z.string().max(2000),
  drops: z.record(z.string(), z.number().int().min(0)),
};
const SessionInput = z.object({
  ...SessionShape,
  kamas: SessionShape.kamas.default(0),
  note: SessionShape.note.default(''),
  drops: SessionShape.drops.default({}),
});
// en modification, un champ absent reste tel quel (aucune valeur par défaut)
const SessionPatch = z.object(SessionShape).omit({ subareaId: true }).partial();

function saveDrops(sessionId: number, drops: Record<string, number>) {
  run('DELETE FROM session_drops WHERE session_id=?', sessionId);
  for (const [k, qty] of Object.entries(drops)) if (qty > 0) run('INSERT INTO session_drops(session_id,item_id,qty) VALUES(?,?,?)', sessionId, Number(k), qty);
}

function createSession(s: z.output<typeof SessionInput>): number {
  return tx(() => {
    const r = run('INSERT INTO sessions(subarea_id,started_at,duration_min,fights,team,kamas,note,created_at) VALUES(?,?,?,?,?,?,?,?)',
      s.subareaId, s.startedAt, s.durationMin, s.fights, JSON.stringify(s.team), s.kamas, s.note, new Date().toISOString());
    const sid = Number(r.lastInsertRowid);
    saveDrops(sid, s.drops);
    return sid;
  });
}

route('POST', '/api/sessions', async ({ body }) => {
  const s = parse(SessionInput, body);
  if (!get('SELECT 1 FROM subareas WHERE id=?', s.subareaId)) throw bad('Zone inconnue');
  await loadItems(Object.keys(s.drops).map(Number));
  return { id: createSession(s) };
});

route('PUT', '/api/sessions/:id', async ({ params, body }) => {
  const sid = id(params.id);
  const s = parse(SessionPatch, body);
  if (!get('SELECT 1 FROM sessions WHERE id=?', sid)) throw notFound();
  if (s.drops) await loadItems(Object.keys(s.drops).map(Number));
  tx(() => {
    const cols: [string, unknown][] = [['started_at', s.startedAt], ['duration_min', s.durationMin], ['fights', s.fights],
      ['team', s.team && JSON.stringify(s.team)], ['kamas', s.kamas], ['note', s.note]];
    for (const [c, v] of cols) if (v !== undefined) run(`UPDATE sessions SET ${c}=? WHERE id=?`, v as string | number, sid);
    if (s.drops) saveDrops(sid, s.drops);
  });
  return { ok: true };
});

/** Un seul drop : deux saisies rapprochées ne s'écrasent pas l'une l'autre. */
route('PUT', '/api/sessions/:id/drops/:item', async ({ params, body }) => {
  const sid = id(params.id);
  const itemId = id(params.item);
  const qty = parse(z.number().int().min(0), body.qty, 'qty');
  if (!get('SELECT 1 FROM sessions WHERE id=?', sid)) throw notFound();
  await loadItems([itemId]);
  if (qty > 0) run('INSERT INTO session_drops(session_id,item_id,qty) VALUES(?,?,?) ON CONFLICT(session_id,item_id) DO UPDATE SET qty=excluded.qty', sid, itemId, qty);
  else run('DELETE FROM session_drops WHERE session_id=? AND item_id=?', sid, itemId);
  return { ok: true };
});

route('DELETE', '/api/sessions/:id',({ params }) => { run('DELETE FROM sessions WHERE id=?', id(params.id)); return { ok: true }; });

// --- prix HDV ---

const PriceInput = z.object({
  price: z.number().min(0).nullable().optional(),
  sales30: z.number().int().min(0).nullable().optional(),
});

/**
 * Un relevé par objet, par jour et par source : une correction le même jour remplace le relevé de la même source ;
 * un prix Huzounet n'écrase jamais un prix saisi du jour (il s'ajoute après lui).
 */
function savePrice(itemId: number, p: { price?: number | null; sales30?: number | null }, source: string | null = null, observedAt: string | null = null) {
  const today = new Date().toISOString().slice(0, 10);
  const last = get('SELECT * FROM prices WHERE item_id=? ORDER BY id DESC LIMIT 1', itemId);
  const price = p.price !== undefined ? p.price : (last?.price ?? null);
  const sales30 = p.sales30 !== undefined ? p.sales30 : (last?.sales30 ?? null);
  // une saisie des seules ventes 30 j garde la source du prix
  if (p.price === undefined && last) { source = last.source ?? null; observedAt = last.observed_at ?? null; }
  if (last && String(last.at).slice(0, 10) === today && (last.source ?? null) === source) run('UPDATE prices SET price=?, sales30=?, at=?, source=?, observed_at=? WHERE id=?', price, sales30, new Date().toISOString(), source, observedAt, last.id);
  else run('INSERT INTO prices(item_id,price,sales30,at,source,observed_at) VALUES(?,?,?,?,?,?)', itemId, price, sales30, new Date().toISOString(), source, observedAt);
}

route('PUT', '/api/prices/:id', async ({ params, body }) => {
  const itemId = id(params.id);
  const p = parse(PriceInput, body);
  await loadItems([itemId]);
  savePrice(itemId, p);
  return { ok: true };
});

/**
 * Prix lus sur l'HDV communautaire Huzounet (usage perso, au clic) : un relevé du jour par objet trouvé,
 * seulement si l'observation Huzounet est plus récente que le dernier prix connu (saisi ou lu).
 */
route('POST', '/api/prices/huzounet', async ({ body }): Promise<HuzResult> => {
  const { itemIds } = parse(z.object({ itemIds: z.array(z.number().int().positive()).min(1).max(5000) }), body);
  const ids = [...new Set(itemIds)];
  const found = await huzPrices(getSettings().huzServer, ids);
  await loadItems([...found.keys()]);
  let stale = 0, kept = 0, updated = 0;
  for (const [itemId, h] of found) {
    if (!isNewer(h.at, get('SELECT price, at, observed_at FROM prices WHERE item_id=? AND price IS NOT NULL ORDER BY id DESC LIMIT 1', itemId))) { kept++; continue; }
    savePrice(itemId, { price: h.price }, 'huzounet', h.at); updated++;
    if (h.stale) stale++;
  }
  return { updated, missing: ids.length - found.size, stale, kept };
});

/** Une observation Huzounet remplace le dernier prix seulement si elle est plus récente que lui (date d'observation, sinon de saisie). */
export function isNewer(observedAt: string | null, last: { at: string; observed_at: string | null } | undefined): boolean {
  if (!last) return true;
  if (!observedAt) return false;
  return new Date(observedAt).getTime() > new Date(last.observed_at ?? last.at).getTime();
}

route('GET', '/api/prices', async (): Promise<PriceRow[]> => {
  const cats = await huzCategories();
  const ids = all<{ id: number }>(`SELECT DISTINCT item_id AS id FROM session_drops UNION SELECT DISTINCT item_id FROM prices UNION SELECT item_id FROM gear`).map((r) => r.id);
  const latest = latestPrices();
  const history = new Map<number, PriceRow['history']>();
  for (const p of all('SELECT item_id, price, sales30, at FROM prices ORDER BY at DESC')) {
    const h = history.get(p.item_id) ?? [];
    h.push({ price: p.price, sales30: p.sales30, at: p.at });
    history.set(p.item_id, h);
  }
  const zones = new Map<number, Set<string>>();
  for (const r of all(`SELECT DISTINCT d.item_id, s2.name FROM session_drops d JOIN sessions s ON s.id=d.session_id JOIN subareas s2 ON s2.id=s.subarea_id`)) {
    const set = zones.get(r.item_id) ?? new Set();
    set.add(r.name);
    zones.set(r.item_id, set);
  }
  return itemsOf(ids).map((i) => ({
    ...i, category: categoryOf(i.typeName, cats), price: latest[i.id]?.price ?? null, sales30: latest[i.id]?.sales30 ?? null, at: latest[i.id]?.at ?? null,
    source: latest[i.id]?.source ?? null, observedAt: latest[i.id]?.observedAt ?? null,
    history: history.get(i.id) ?? [], zones: [...(zones.get(i.id) ?? [])].sort(),
  })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
});

// --- réglages ---

const SettingsInput = z.object({
  team: z.array(z.object({ name: z.string().max(40), pp: z.number().min(0).max(1000) })).min(1).max(8),
  sim: z.object({ enabled: z.boolean(), pps: z.array(z.number().min(0).max(1000)).min(1).max(8) }),
  formula: z.enum(['community', 'linear']),
  marketShare: z.number().min(0.01).max(10),
  server: z.string().max(40),
  hidden: z.array(z.number().int().positive()).max(5000),
  hdvTax: z.number().min(0).max(0.5),
  huzServer: z.number().int().positive(),
  petCroquette: z.number().min(0).max(1e9),
  petBudget: z.number().min(0).max(1e12).nullable(),
  petHidden: z.array(z.string().max(200)).max(5000),
  petFavorites: z.array(z.string().max(200)).max(5000),
}).partial();

route('PUT', '/api/settings', ({ body }): Settings => {
  const next = { ...getSettings(), ...parse(SettingsInput, body) };
  setSetting('settings', next);
  return next;
});

// --- session en direct : chrono et compteur de combats (le raccourci clavier appelle /api/live/fight) ---

const elapsed = (l: Live, now = Date.now()) => l.elapsedMs + (l.runningSince ? now - l.runningSince : 0);

route('GET', '/api/live', () => live());

route('POST', '/api/live/start', ({ body }) => {
  const subareaId = id(body.subareaId);
  if (!get('SELECT 1 FROM subareas WHERE id=?', subareaId)) throw bad('Zone inconnue');
  if (live()) throw bad('Une session est déjà en cours');
  const now = Date.now();
  const l: Live = { subareaId, startedAt: now, elapsedMs: 0, runningSince: now, fights: 0 };
  setSetting('live', l);
  return l;
});

function updateLive(fn: (l: Live) => void): Live {
  const l = live();
  if (!l) throw bad('Aucune session en cours : démarre-la depuis la page de la zone');
  fn(l);
  setSetting('live', l);
  return l;
}

route('POST', '/api/live/fight', ({ body }) => updateLive((l) => {
  const n = body.delta === undefined ? 1 : parse(z.number().int().min(-10).max(10), body.delta, 'delta');
  l.fights = Math.max(0, l.fights + n);
  // un combat compté pendant une pause relance le chrono
  if (!l.runningSince && n > 0) l.runningSince = Date.now();
}));
route('POST', '/api/live/pause', () => updateLive((l) => { if (l.runningSince) { l.elapsedMs = elapsed(l); l.runningSince = null; } }));
route('POST', '/api/live/resume', () => updateLive((l) => { if (!l.runningSince) l.runningSince = Date.now(); }));
route('POST', '/api/live/cancel', () => { setSetting('live', null); return { ok: true }; });

/** Termine la session : elle est enregistrée avec la team actuelle, il reste à saisir les drops. */
route('POST', '/api/live/stop', () => {
  const l = live();
  if (!l) throw bad('Aucune session en cours');
  const durationMin = Math.max(1, Math.round(elapsed(l) / 60000));
  const sid = createSession({
    subareaId: l.subareaId, startedAt: new Date(l.startedAt).toISOString(), durationMin, fights: l.fights,
    team: getSettings().team.map((m) => m.pp), kamas: 0, note: '', drops: {},
  });
  setSetting('live', null);
  return { id: sid, subareaId: l.subareaId };
});

// --- équipements : brisage, craft + FM + revente ---

const toGear = (r: Record<string, unknown>): Gear => ({
  itemId: r.item_id as number, addedAt: r.added_at as string,
  ingredients: r.ingredients ? JSON.parse(r.ingredients as string) : null, job: (r.job as string | null) ?? null,
  craftManual: (r.craft_manual as number | null) ?? null, fmCost: (r.fm_cost as number | null) ?? null, fmPrice: (r.fm_price as number | null) ?? null,
  note: r.note as string,
});
const toBreak = (r: Record<string, unknown>): Break => ({
  id: r.id as number, itemId: r.item_id as number, at: r.at as string, coef: r.coef as number, runes: r.runes as number,
  qty: r.qty as number, cost: (r.cost as number | null) ?? null, note: r.note as string,
});

route('GET', '/api/gear', (): GearData => {
  const gear = all('SELECT g.*, r.ingredients, r.job FROM gear g LEFT JOIN recipes r ON r.item_id=g.item_id ORDER BY g.added_at DESC').map(toGear);
  const ids = new Set<number>();
  for (const g of gear) { ids.add(g.itemId); for (const i of g.ingredients ?? []) ids.add(i.itemId); }
  const items: Record<number, Item> = {};
  for (const i of itemsOf([...ids])) items[i.id] = i;
  return { gear, items, prices: latestPrices(), breaks: all('SELECT * FROM breaks ORDER BY at DESC, id DESC').map(toBreak) };
});

route('GET', '/api/gear/search', async ({ query }) => {
  const q = (query.get('q') ?? '').trim();
  if (q.length < 2) return [];
  return itemsOf(await searchGear(q));
});

route('POST', '/api/gear', async ({ body }) => {
  const itemId = id(body.itemId);
  await loadRecipe(itemId);
  run('INSERT INTO gear(item_id, added_at) VALUES(?,?) ON CONFLICT(item_id) DO NOTHING', itemId, new Date().toISOString());
  return { ok: true };
});

const GearPatch = z.object({
  craftManual: z.number().int().min(0).nullable(),
  fmCost: z.number().int().min(0).nullable(),
  fmPrice: z.number().int().min(0).nullable(),
  note: z.string().max(500),
}).partial();

route('PUT', '/api/gear/:id', ({ params, body }) => {
  const itemId = id(params.id);
  if (!get('SELECT 1 FROM gear WHERE item_id=?', itemId)) throw notFound();
  const p = parse(GearPatch, body);
  const cols = { craftManual: 'craft_manual', fmCost: 'fm_cost', fmPrice: 'fm_price', note: 'note' } as const;
  for (const [k, col] of Object.entries(cols)) {
    const v = p[k as keyof typeof p];
    if (v !== undefined) run(`UPDATE gear SET ${col}=? WHERE item_id=?`, v, itemId);
  }
  return { ok: true };
});

/** Recharge la recette depuis DofusDB (après une mise à jour du jeu). */
route('POST', '/api/gear/:id/recipe', async ({ params }) => { await loadRecipe(id(params.id), true); return { ok: true }; });

route('DELETE', '/api/gear/:id', ({ params }) => {
  const itemId = id(params.id);
  tx(() => { run('DELETE FROM gear WHERE item_id=?', itemId); run('DELETE FROM breaks WHERE item_id=?', itemId); });
  return { ok: true };
});

const BreakShape = {
  itemId: z.number().int().positive(),
  at: z.string().datetime(),
  coef: z.number().positive().max(100000),
  runes: z.number().int().min(0),
  qty: z.number().int().min(1).max(10000),
  cost: z.number().int().min(0).nullable(),
  note: z.string().max(500),
};

route('POST', '/api/breaks', ({ body }) => {
  const b = parse(z.object(BreakShape).partial({ at: true, qty: true, cost: true, note: true }), body);
  if (!get('SELECT 1 FROM gear WHERE item_id=?', b.itemId)) throw bad('Équipement non suivi');
  const r = run('INSERT INTO breaks(item_id, at, coef, runes, qty, cost, note) VALUES(?,?,?,?,?,?,?)',
    b.itemId, b.at ?? new Date().toISOString(), b.coef, b.runes, b.qty ?? 1, b.cost ?? null, b.note ?? '');
  return { id: Number(r.lastInsertRowid) };
});

route('PUT', '/api/breaks/:id', ({ params, body }) => {
  const bid = id(params.id);
  if (!get('SELECT 1 FROM breaks WHERE id=?', bid)) throw notFound();
  const p = parse(z.object(BreakShape).omit({ itemId: true }).partial(), body);
  for (const [k, v] of Object.entries(p)) if (v !== undefined) run(`UPDATE breaks SET ${k}=? WHERE id=?`, v, bid);
  return { ok: true };
});

route('DELETE', '/api/breaks/:id', ({ params }) => { run('DELETE FROM breaks WHERE id=?', id(params.id)); return { ok: true }; });

// --- familiers ---

let petTried = false;
/** XP des ressources pour les familiers ; le tableau est lu à la première ouverture (puis à la demande). */
route('GET', '/api/pets', (): PetData => {
  const rows = petRows();
  // premier chargement, ou tableau d'une ancienne source : relu en arrière-plan (une fois par démarrage si ça échoue)
  if ((!rows.length || petSourceChanged()) && !petState().running && !petTried) { petTried = true; refreshPets().catch(() => {}); }
  const items: Record<number, Item> = {};
  for (const i of itemsOf(rows.map((r) => r.item_id).filter((x): x is number => x != null))) items[i.id] = i;
  return {
    // seulement les ressources retrouvées dans le jeu (DofusDB) ; les essences de gardien de donjon ont disparu du jeu
    foods: rows.flatMap((r) => { const item = r.item_id != null ? items[r.item_id] : undefined; return item ? [{ name: r.name, xp: r.xp, item }] : []; })
      .filter((f) => !/^Essence de gardien/i.test(f.item.typeName)),
    prices: latestPrices(), state: petState(),
  };
});

route('POST', '/api/pets/refresh', async () => { await refreshPets(); return petState(); });

// --- familiers candidats ---

const toCandidate = (r: Record<string, unknown>): PetCandidate => ({
  itemId: r.item_id as number, addedAt: r.added_at as string, price1: (r.price1 as number | null) ?? null, price100: (r.price100 as number | null) ?? null, sales30: (r.sales30 as number | null) ?? null,
  obtainItem: (r.obtain_item as number | null) ?? null, obtainQty: r.obtain_qty as number, obtainManual: (r.obtain_manual as number | null) ?? null,
  useObtain: !!r.use_obtain, note: r.note as string, obtainedBy: JSON.parse((r.obtained_by as string) || '[]') as number[], sources: r.sources ? JSON.parse(r.sources as string) as PetSource[] : null,
});

/** Lecture de l'obtention en cours ou ratée récemment (10 min entre deux tentatives), par familier. */
const sourceTries = new Map<number, number>();
async function fetchSources(itemId: number): Promise<void> {
  const last = sourceTries.get(itemId);
  if (last && Date.now() - last < 10 * 60_000) return;
  sourceTries.set(itemId, Date.now());
  const sources = await loadPetSources(itemId);
  run('UPDATE pet_candidates SET sources=? WHERE item_id=?', JSON.stringify(sources), itemId);
  sourceTries.delete(itemId);
}

route('GET', '/api/pets/candidates', (): PetCandidates => {
  const candidates = all('SELECT * FROM pet_candidates ORDER BY added_at DESC').map(toCandidate);
  for (const c of candidates) if (!c.sources) fetchSources(c.itemId).catch(() => {});
  const ids = new Set<number>();
  for (const c of candidates) { ids.add(c.itemId); if (c.obtainItem != null) ids.add(c.obtainItem); }
  const items: Record<number, Item> = {};
  for (const i of itemsOf([...ids])) items[i.id] = i;
  return { candidates, items, prices: latestPrices() };
});

route('GET', '/api/pets/search', async ({ query }) => {
  const q = (query.get('q') ?? '').trim();
  return q.length < 2 ? [] : itemsOf(await searchPets(q));
});

route('POST', '/api/pets/candidates', async ({ body }) => {
  const itemId = id(body.itemId);
  await loadItems([itemId]);
  run('INSERT INTO pet_candidates(item_id, added_at) VALUES(?,?) ON CONFLICT(item_id) DO NOTHING', itemId, new Date().toISOString());
  await fetchSources(itemId).catch(() => {});
  return { ok: true };
});

const CandidatePatch = z.object({
  price1: z.number().int().min(0).nullable(),
  price100: z.number().int().min(0).nullable(),
  sales30: z.number().int().min(0).nullable(),
  obtainItem: z.number().int().positive().nullable(),
  obtainQty: z.number().int().min(1).max(100000),
  obtainManual: z.number().int().min(0).nullable(),
  useObtain: z.boolean(),
  note: z.string().max(500),
  obtainedBy: z.array(z.number().int().positive()).max(100),
}).partial();

route('PUT', '/api/pets/candidates/:id', async ({ params, body }) => {
  const itemId = id(params.id);
  if (!get('SELECT 1 FROM pet_candidates WHERE item_id=?', itemId)) throw notFound();
  const p = parse(CandidatePatch, body);
  if (p.obtainItem) await loadItems([p.obtainItem]);
  const cols = { price1: 'price1', price100: 'price100', sales30: 'sales30', obtainItem: 'obtain_item', obtainQty: 'obtain_qty', obtainManual: 'obtain_manual', useObtain: 'use_obtain', note: 'note', obtainedBy: 'obtained_by' } as const;
  for (const [k, col] of Object.entries(cols)) {
    const v = p[k as keyof typeof p];
    if (v !== undefined) run(`UPDATE pet_candidates SET ${col}=? WHERE item_id=?`, typeof v === 'boolean' ? Number(v) : Array.isArray(v) ? JSON.stringify(v) : v, itemId);
  }
  return { ok: true };
});

/**
 * Obtention depuis la fiche catalogue Huzounet (au clic) : la première ressource de l'échange et sa quantité,
 * et le détail (PNJ, position, conditions) dans la note. Une note déjà saisie est gardée, le détail lui est ajouté.
 */
route('POST', '/api/pets/candidates/:id/huzounet', async ({ params }) => {
  const itemId = id(params.id);
  const row = get<{ note: string }>('SELECT note FROM pet_candidates WHERE item_id=?', itemId);
  if (!row) throw notFound();
  const ex = await huzExchange(getSettings().huzServer, itemId);
  if (!ex) return { found: false };
  const first = ex.ingredients[0]!;
  await loadItems(ex.ingredients.map((i) => i.id));
  const detail = exchangeNote(ex);
  const note = !row.note.trim() || row.note.includes(detail) ? detail : `${row.note.trim()} · ${detail}`;
  run('UPDATE pet_candidates SET obtain_item=?, obtain_qty=?, note=? WHERE item_id=?', first.id, first.quantity, note.slice(0, 500), itemId);
  return { found: true, ingredients: ex.ingredients.length };
});

route('DELETE', '/api/pets/candidates/:id', ({ params }) => { run('DELETE FROM pet_candidates WHERE item_id=?', id(params.id)); return { ok: true }; });

// --- hôtel des ventes : objets mis en vente, puis vendus ---

const toListing = (r: Record<string, unknown>): Listing => ({
  id: r.id as number, itemId: r.item_id as number, lot: r.lot as number, count: r.count as number, price: r.price as number,
  listedAt: r.listed_at as string, soldAt: (r.sold_at as string | null) ?? null, note: r.note as string,
  cost: (r.cost as number | null) ?? null,
});

route('GET', '/api/listings', async ({ query }): Promise<Listings> => {
  const sold = query.get('status') === 'sold';
  const listings = all(`SELECT * FROM listings WHERE sold_at IS ${sold ? 'NOT NULL ORDER BY sold_at DESC' : 'NULL ORDER BY listed_at DESC'}, id DESC`).map(toListing);
  const cats = await huzCategories();
  const items: Record<number, ListingItem> = {};
  for (const i of itemsOf([...new Set(listings.map((l) => l.itemId))])) items[i.id] = { ...i, category: categoryOf(i.typeName, cats) };
  return { listings, items, prices: latestPrices() };
});

const Lot = z.union([z.literal(1), z.literal(10), z.literal(100), z.literal(1000)]);
const Iso = z.string().datetime({ offset: true });

/** Mise en vente : une ligne par (lot, nombre de lots, prix du lot), ex. 14 lots de 100 + 3 lots de 1000. */
route('POST', '/api/listings', async ({ body }) => {
  const b = parse(z.object({
    itemId: z.number().int().positive(),
    lines: z.array(z.object({ lot: Lot, count: z.number().int().min(1).max(10000), price: z.number().int().min(1).max(1e12) })).min(1).max(20),
    listedAt: Iso.optional(),
  }), body);
  await loadItems([b.itemId]);
  const at = b.listedAt ?? new Date().toISOString();
  tx(() => { for (const l of b.lines) run('INSERT INTO listings(item_id,lot,count,price,listed_at) VALUES(?,?,?,?,?)', b.itemId, l.lot, l.count, l.price, at); });
  return { ok: true };
});

/** Modification groupée : prix du lot, coût d'un lot (null = effacé), vendu (date) ou remis en vente (null), date de mise en vente. */
route('PUT', '/api/listings', ({ body }) => {
  const b = parse(z.object({
    ids: z.array(z.number().int().positive()).min(1).max(5000),
    price: z.number().int().min(1).max(1e12).optional(),
    soldAt: Iso.nullable().optional(),
    listedAt: Iso.optional(),
    note: z.string().max(500).optional(),
    cost: z.number().int().min(0).max(1e12).nullable().optional(),
  }), body);
  const marks = b.ids.map(() => '?').join(',');
  tx(() => {
    if (b.price !== undefined) run(`UPDATE listings SET price=? WHERE id IN (${marks})`, b.price, ...b.ids);
    if (b.soldAt !== undefined) run(`UPDATE listings SET sold_at=? WHERE id IN (${marks})`, b.soldAt, ...b.ids);
    if (b.listedAt !== undefined) run(`UPDATE listings SET listed_at=? WHERE id IN (${marks})`, b.listedAt, ...b.ids);
    if (b.note !== undefined) run(`UPDATE listings SET note=? WHERE id IN (${marks})`, b.note, ...b.ids);
    if (b.cost !== undefined) run(`UPDATE listings SET cost=? WHERE id IN (${marks})`, b.cost, ...b.ids);
  });
  return { ok: true };
});

/** Vente d'une partie des lots d'une ligne : la ligne garde le reste, une ligne vendue est créée pour la partie. */
route('POST', '/api/listings/:id/sell', ({ params, body }) => {
  const lid = id(params.id);
  const b = parse(z.object({ count: z.number().int().min(1), soldAt: Iso.optional() }), body);
  const l = get('SELECT * FROM listings WHERE id=? AND sold_at IS NULL', lid);
  if (!l) throw notFound();
  if (b.count > l.count) throw bad(`Seulement ${l.count} lots en vente`);
  const at = b.soldAt ?? new Date().toISOString();
  tx(() => {
    if (b.count === l.count) run('UPDATE listings SET sold_at=? WHERE id=?', at, lid);
    else {
      run('UPDATE listings SET count=count-? WHERE id=?', b.count, lid);
      run('INSERT INTO listings(item_id,lot,count,price,listed_at,sold_at,note,cost) VALUES(?,?,?,?,?,?,?,?)', l.item_id, l.lot, b.count, l.price, l.listed_at, at, l.note, l.cost);
    }
  });
  return { ok: true };
});

route('POST', '/api/listings/delete', ({ body }) => {
  const { ids } = parse(z.object({ ids: z.array(z.number().int().positive()).min(1).max(5000) }), body);
  run(`DELETE FROM listings WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
  return { ok: true };
});

// --- mes personnages et la team farm ---

const toCharacter = (r: Record<string, unknown>): Character => ({
  id: r.id as number, name: r.name as string, breed: r.breed as string, level: r.level as number, pp: r.pp as number,
  skin: (r.skin as string | null) ?? null, skinLink: (r.skin_link as string | null) ?? null,
});
const characters = () => all('SELECT * FROM characters ORDER BY position, id').map(toCharacter);

/** La team des calculs (`settings.team`) suit la team farm : noms et prospection de ses personnages, dans l'ordre. */
function syncTeam(): void {
  const s = getSettings();
  const byId = new Map(characters().map((c) => [c.id, c]));
  const farmTeam = s.farmTeam.filter((id) => byId.has(id));
  if (!farmTeam.length) return; // une team vide casserait les calculs : on garde la dernière
  setSetting('settings', { ...s, farmTeam, team: farmTeam.map((id) => ({ name: byId.get(id)!.name, pp: byId.get(id)!.pp })) });
}

/** Premier démarrage : la team des Réglages devient « Mes personnages », et la team farm. */
export function seedCharacters(): void {
  if (getSetting('charactersSeeded', false)) return;
  tx(() => {
    if (!get('SELECT 1 FROM characters')) {
      const s = getSettings();
      const ids = s.team.map((m, i) => Number(run('INSERT INTO characters(name, pp, position) VALUES(?,?,?)', m.name, Math.round(m.pp), i).lastInsertRowid));
      setSetting('settings', { ...s, farmTeam: ids });
    }
    setSetting('charactersSeeded', true);
  });
}
seedCharacters();

route('GET', '/api/characters', (): Characters => ({ characters: characters(), farmTeam: getSettings().farmTeam }));

const CharacterInput = z.object({
  name: z.string().trim().min(1).max(40),
  breed: z.string().max(40),
  level: z.number().int().min(1).max(200),
  pp: z.number().int().min(0).max(2000),
  // image glissée (data URL réduite par l'interface) ou adresse d'image
  skin: z.string().max(400_000).refine((v) => /^(data:image\/(png|jpeg|webp|gif);base64,|https?:\/\/)/.test(v), 'Image invalide').nullable(),
  skinLink: z.string().url().max(4000).nullable(),
});

route('POST', '/api/characters', ({ body }) => {
  const c = parse(CharacterInput.partial().required({ name: true }), body);
  const pos = (get<{ p: number | null }>('SELECT MAX(position) AS p FROM characters')?.p ?? -1) + 1;
  const r = run('INSERT INTO characters(name, breed, level, pp, position) VALUES(?,?,?,?,?)', c.name, c.breed ?? '', c.level ?? 200, c.pp ?? 100, pos);
  return { id: Number(r.lastInsertRowid) };
});

route('PUT', '/api/characters/:id', ({ params, body }) => {
  const cid = id(params.id);
  if (!get('SELECT 1 FROM characters WHERE id=?', cid)) throw notFound();
  const c = parse(CharacterInput.partial(), body);
  const cols = { name: 'name', breed: 'breed', level: 'level', pp: 'pp', skin: 'skin', skinLink: 'skin_link' } as const;
  for (const [k, col] of Object.entries(cols)) {
    const v = c[k as keyof typeof c];
    if (v !== undefined) run(`UPDATE characters SET ${col}=? WHERE id=?`, v, cid);
  }
  syncTeam();
  return { ok: true };
});

route('DELETE', '/api/characters/:id', ({ params }) => {
  const cid = id(params.id);
  const s = getSettings();
  if (s.farmTeam.length === 1 && s.farmTeam[0] === cid) throw bad('C’est le seul personnage de la team farm : ajoutes-en un autre avant.');
  run('DELETE FROM characters WHERE id=?', cid);
  setSetting('settings', { ...s, farmTeam: s.farmTeam.filter((x) => x !== cid) });
  syncTeam();
  return { ok: true };
});

/** Team farm (1 à 8 personnages, dans l'ordre) ; ordre d'affichage de tous les personnages. */
route('PUT', '/api/characters', ({ body }) => {
  const b = parse(z.object({ farmTeam: z.array(z.number().int().positive()).min(1).max(8).optional(), order: z.array(z.number().int().positive()).max(500).optional() }), body);
  const known = new Set(characters().map((c) => c.id));
  if (b.farmTeam) {
    if (b.farmTeam.some((x) => !known.has(x)) || new Set(b.farmTeam).size !== b.farmTeam.length) throw bad('Personnage inconnu ou en double');
    setSetting('settings', { ...getSettings(), farmTeam: b.farmTeam });
  }
  if (b.order) tx(() => b.order!.forEach((cid, i) => run('UPDATE characters SET position=? WHERE id=?', i, cid)));
  syncTeam();
  return { ok: true };
});
