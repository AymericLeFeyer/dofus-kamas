// Données du jeu depuis DofusDB : liste des zones (synchro complète), monstres et objets d'une zone (à la demande, mis en cache).
import { all, get, run, tx, getSetting, setSetting } from './db.ts';
import { DOFUSDB_URL } from './config.ts';
import { classify, EKLAMES } from '../shared/drops.ts';
import type { MonsterDrop, PetSource } from '../shared/types.ts';
import { dofusRefs, type DofusRef } from '../shared/pets.ts';

const PAGE = 50; // limite imposée par DofusDB
const HEADERS = { 'user-agent': 'dofus-kamas (outil perso)', accept: 'application/json' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = Record<string, any>;
interface Page { total: number; data: Doc[] }

async function call(path: string, params: [string, string | number][] = []): Promise<Page> {
  const url = new URL(DOFUSDB_URL + path);
  for (const [k, v] of params) url.searchParams.append(k, String(v));
  const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`DofusDB ${path} : HTTP ${r.status}`);
  return (await r.json()) as Page;
}

async function every(path: string, params: [string, string | number][] = []): Promise<Doc[]> {
  const out: Doc[] = [];
  for (let skip = 0; ; skip += PAGE) {
    const page = await call(path, [...params, ['$limit', PAGE], ['$skip', skip]]);
    out.push(...page.data);
    if (!page.data.length || out.length >= page.total) return out;
  }
}

async function byIds(path: string, ids: number[]): Promise<Doc[]> {
  const out: Doc[] = [];
  for (let i = 0; i < ids.length; i += PAGE) {
    const chunk = ids.slice(i, i + PAGE);
    const page = await call(path, [...chunk.map((id) => ['id[$in][]', id] as [string, number]), ['$limit', PAGE]]);
    out.push(...page.data);
  }
  return out;
}

/**
 * Objets écartés des drops d'une zone : ceux des monstres d'événement (Friandise, Fée d'artifice, Malédiction,
 * Objet de mutation, Événements) et d'apparat, de quête ou d'alignement. Les objets non échangeables le sont aussi.
 */
const EXCLUDED_TYPES = new Set([27, 30, 42, 74, 131]);
const EXCLUDED_SUPER_TYPES = new Set([14, 22]);

const fr = (n: Doc | undefined) => String(n?.fr ?? n?.en ?? '');

// --- synchro de la liste des zones ---

export interface SyncState { running: boolean; at: string | null; error: string | null }
let running: Promise<void> | null = null;

export const syncState = (): SyncState => ({ running: !!running, ...getSetting('sync', { at: null, error: null }) });

export function syncZones(): Promise<void> {
  running ??= (async () => {
    try {
      const areas = await every('/areas', [['$select[]', 'id'], ['$select[]', 'name']]);
      const subs = await every('/subareas', ['id', 'name', 'level', 'areaId', 'monsters', 'dungeonId'].map((f) => ['$select[]', f] as [string, string]));
      tx(() => {
        for (const a of areas) run('INSERT INTO areas(id,name) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name', a.id, fr(a.name));
        for (const s of subs) {
          const monsters: number[] = Array.isArray(s.monsters) ? s.monsters : [];
          if (!monsters.length) continue;
          run(`INSERT INTO subareas(id,area_id,name,level,monster_ids,dungeon) VALUES(?,?,?,?,?,?)
               ON CONFLICT(id) DO UPDATE SET area_id=excluded.area_id, name=excluded.name, level=excluded.level,
               monster_ids=excluded.monster_ids, dungeon=excluded.dungeon, detail_at=NULL`,
            s.id, s.areaId ?? -1, fr(s.name), s.level ?? 0, JSON.stringify(monsters), (s.dungeonId ?? -1) !== -1);
        }
      });
      setSetting('sync', { at: new Date().toISOString(), error: null });
    } catch (e) {
      setSetting('sync', { at: getSetting<{ at: string | null }>('sync', { at: null }).at, error: (e as Error).message });
      throw e;
    } finally {
      running = null;
    }
  })();
  return running;
}

// --- monstres et objets d'une zone ---

/** Charge les monstres d'une zone et les objets qu'ils lâchent (depuis le cache, ou DofusDB si absent ou `refresh`). */
export async function loadZone(subareaId: number, refresh = false): Promise<void> {
  const sub = get<{ monster_ids: string; detail_at: string | null }>('SELECT monster_ids, detail_at FROM subareas WHERE id=?', subareaId);
  if (!sub) throw new Error('Zone inconnue');
  if (sub.detail_at && !refresh) return;
  const ids: number[] = JSON.parse(sub.monster_ids);
  const known = new Set(all<{ id: number }>(`SELECT id FROM monsters WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map((r) => r.id));
  const want = refresh ? ids : ids.filter((id) => !known.has(id));
  const monsters = want.length ? await byIds('/monsters', want) : [];
  const itemIds = new Set<number>();
  tx(() => {
    for (const m of monsters) {
      // archimonstres, monstres de quête et cachés : ils faussent le taux moyen d'une zone
      const skip = m.isQuestMonster || m.isMiniBoss || m.hideInBestiary;
      const drops: MonsterDrop[] = [];
      for (const d of skip ? [] : (m.drops as Doc[] ?? [])) {
        const grades = d.percentDropsForGrades as number[] | undefined;
        if (!Array.isArray(grades) || !grades.length) continue;
        const rate = Math.round(grades.reduce((a, b) => a + b, 0) / grades.length * 1000) / 1000;
        const c = classify(d.hasCriterions ? String(d.criterions ?? '') : '', !!d.isGlobal);
        if (c.kind === 'skip' || rate <= 0) continue;
        drops.push({ itemId: d.objectId as number, rate, ...(c.kind !== 'base' && { kind: c.kind }), ...(c.jobId && { jobId: c.jobId }),
          ...(c.dungeon !== undefined && { dungeon: c.dungeon }), ...(c.subarea && { subarea: c.subarea }) });
      }
      const levels = (m.grades as Doc[] ?? []).map((g) => g.level as number);
      run(`INSERT INTO monsters(id,name,img,level_min,level_max,boss,drops) VALUES(?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name, img=excluded.img, level_min=excluded.level_min,
           level_max=excluded.level_max, boss=excluded.boss, drops=excluded.drops`,
        m.id, fr(m.name), m.img ?? '', Math.min(...levels, 999), Math.max(...levels, 0), !!m.isBoss || skip, JSON.stringify(drops));
    }
  });
  for (const r of all<{ drops: string }>(`SELECT drops FROM monsters WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids)) {
    for (const d of JSON.parse(r.drops) as { itemId: number }[]) itemIds.add(d.itemId);
  }
  for (const e of EKLAMES) itemIds.add(e.itemId);
  await loadItems([...itemIds], refresh);
  await loadJobs();
  run('UPDATE subareas SET detail_at=? WHERE id=?', new Date().toISOString(), subareaId);
}

/** Noms des métiers (pour afficher « Chasseur » à côté d'une viande). */
async function loadJobs(): Promise<void> {
  if (Object.keys(getSetting<Record<string, string>>('jobs', {})).length) return;
  const jobs = await every('/jobs', [['$select[]', 'id'], ['$select[]', 'name']]);
  setSetting('jobs', Object.fromEntries(jobs.map((j) => [j.id, fr(j.name)])));
}

export async function loadItems(ids: number[], refresh = false): Promise<void> {
  if (!ids.length) return;
  const known = new Set(all<{ id: number }>(`SELECT id FROM items WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map((r) => r.id));
  const want = refresh ? ids : ids.filter((id) => !known.has(id));
  if (!want.length) return;
  saveItems(await byIds('/items', want));
}

function saveItems(items: Doc[]) {
  tx(() => {
    for (const i of items) {
      const out = i.exchangeable === false || EXCLUDED_TYPES.has(i.typeId) || EXCLUDED_SUPER_TYPES.has(i.type?.superTypeId);
      run(`INSERT INTO items(id,name,img,level,type_name,excluded) VALUES(?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name, img=excluded.img, level=excluded.level, type_name=excluded.type_name, excluded=excluded.excluded`,
        i.id, fr(i.name), i.img ?? '', i.level ?? 0, fr(i.type?.name), out);
    }
  });
}

/** Recherche d'un objet par nom (pour ajouter un drop absent de la liste, comme une Éklâme). */
export async function searchItems(q: string): Promise<number[]> {
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const page = await call('/items', [['name.fr[$regex]', escaped], ['name.fr[$options]', 'i'], ['$limit', 15]]);
  saveItems(page.data);
  return page.data.map((d) => d.id as number);
}

// --- équipements ---

/** Super-types DofusDB des équipements brisables : amulette, arme, anneau, ceinture, bottes, bouclier, chapeau, cape. */
const GEAR_SUPER_TYPES = new Set([1, 2, 3, 4, 5, 7, 10, 11]);

/** Recherche d'un équipement par nom. */
export async function searchGear(q: string): Promise<number[]> {
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const page = await call('/items', [['name.fr[$regex]', escaped], ['name.fr[$options]', 'i'], ['$limit', 50]]);
  const gear = page.data.filter((d) => GEAR_SUPER_TYPES.has(d.type?.superTypeId) && d.exchangeable !== false)
    // les objets craftables d'abord (les variantes Ankarton ne se craftent pas)
    .sort((a, b) => Number(!!b.hasRecipe) - Number(!!a.hasRecipe) || (a.level ?? 0) - (b.level ?? 0)).slice(0, 20);
  saveItems(gear);
  return gear.map((d) => d.id as number);
}

/** Charge la recette d'un objet (ingrédients et quantités) et les ingrédients eux-mêmes. */
export async function loadRecipe(itemId: number, refresh = false): Promise<void> {
  if (!refresh && get('SELECT 1 FROM recipes WHERE item_id=?', itemId)) return;
  await loadItems([itemId], refresh);
  const page = await call('/recipes', [['resultId', itemId], ['$limit', 1]]);
  const r = page.data[0];
  const ingredients = r ? (r.ingredientIds as number[]).map((id, i) => ({ itemId: id, qty: (r.quantities as number[])[i] ?? 1 })) : null;
  if (ingredients?.length) await loadItems(ingredients.map((i) => i.itemId));
  run(`INSERT INTO recipes(item_id, ingredients, job, fetched_at) VALUES(?,?,?,?)
       ON CONFLICT(item_id) DO UPDATE SET ingredients=excluded.ingredients, job=excluded.job, fetched_at=excluded.fetched_at`,
    itemId, ingredients ? JSON.stringify(ingredients) : null, r ? fr(r.job?.name) || null : null, new Date().toISOString());
}

/** Objets DofusDB par nom exact (par lots de 40), enregistrés en base : nom → id. */
export async function itemsByName(names: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let i = 0; i < names.length; i += 40) {
    const batch = names.slice(i, i + 40);
    const page = await call('/items', [...batch.map((n): [string, string] => ['name.fr[$in][]', n]), ['$limit', 50]]);
    saveItems(page.data);
    for (const d of page.data) { const n = fr(d.name); if (!out.has(n)) out.set(n, d.id as number); }
  }
  return out;
}

const ACCENTS: Record<string, string> = { a: 'aàâä', e: 'eéèêë', i: 'iîï', o: 'oôö', u: 'uùûü', c: 'cç', y: 'yÿ', oe: 'œ' };

/** Objet DofusDB par nom, sans tenir compte des accents ni de la casse ; null si aucun ou plusieurs. */
export async function itemByLooseName(name: string): Promise<number | null> {
  const base = name.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/œ/gi, 'oe');
  const pattern = '^' + [...base.replace(/oe/gi, '\u0000')].map((ch) => {
    if (ch === '\u0000') return '(?:oe|œ)';
    const set = ACCENTS[ch.toLowerCase()];
    return set ? `[${set}${set.toUpperCase()}]` : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('') + '$';
  const page = await call('/items', [['name.fr[$regex]', pattern], ['name.fr[$options]', 'i'], ['$limit', 3]]);
  if (page.data.length !== 1) return null;
  saveItems(page.data);
  return page.data[0]!.id as number;
}

/** Recherche d'un familier ou d'un montilier par nom. */
export async function searchPets(q: string): Promise<number[]> {
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const page = await call('/items', [['name.fr[$regex]', escaped], ['name.fr[$options]', 'i'], ['typeId[$in][]', 18], ['typeId[$in][]', 121], ['$limit', 20]]);
  saveItems(page.data);
  return page.data.map((d) => d.id as number);
}

/** Monstres listés au plus pour un familier (certains tombent sur beaucoup de monstres). */
const MAX_PET_MONSTERS = 10;

/** Où obtenir un familier d'après sa fiche DofusDB : succès, quêtes et monstres qui le donnent. */
export async function loadPetSources(itemId: number): Promise<PetSource[]> {
  const it = (await call('/items', [['id', itemId], ['$limit', 1]])).data[0];
  if (!it) return [];
  const named = async (kind: PetSource['kind'], path: string, refs: DofusRef[]): Promise<PetSource[]> => {
    const missing = refs.filter((r) => !r.name).map((r) => r.id);
    const docs = new Map((missing.length ? await byIds(path, missing) : []).map((d) => [d.id as number, d]));
    return refs.map((r) => {
      const d = docs.get(r.id);
      const detail = r.description ?? (fr(d?.description) || undefined);
      return { kind, id: r.id, name: r.name ?? (fr(d?.name) || `#${r.id}`), ...(detail && { detail }) };
    });
  };
  return [
    ...await named('succes', '/achievements', dofusRefs(it.achievementsThatReward)),
    ...await named('quete', '/quests', dofusRefs(it.questsThatReward)),
    ...await named('monstre', '/monsters', dofusRefs(it.dropMonsterIds).slice(0, MAX_PET_MONSTERS)),
  ];
}
