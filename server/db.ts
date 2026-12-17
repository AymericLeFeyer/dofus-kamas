// Base SQLite : schéma, petites aides de requête, réglages.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import path from 'node:path';
import { DATA_DIR } from './config.ts';
import { DEFAULT_SETTINGS, type Settings } from '../shared/types.ts';

export const db = new DatabaseSync(process.env.DB_FILE || path.join(DATA_DIR, 'dofus-farm.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

const MIGRATIONS = [
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE areas (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
   CREATE TABLE subareas (
     id INTEGER PRIMARY KEY, area_id INTEGER NOT NULL, name TEXT NOT NULL, level INTEGER NOT NULL,
     monster_ids TEXT NOT NULL, dungeon INTEGER NOT NULL DEFAULT 0, detail_at TEXT
   );
   CREATE TABLE monsters (
     id INTEGER PRIMARY KEY, name TEXT NOT NULL, img TEXT NOT NULL, level_min INTEGER NOT NULL, level_max INTEGER NOT NULL,
     boss INTEGER NOT NULL DEFAULT 0, drops TEXT NOT NULL
   );
   CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL, img TEXT NOT NULL, level INTEGER NOT NULL, type_name TEXT NOT NULL);
   CREATE TABLE prices (
     id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, price REAL, sales30 INTEGER, at TEXT NOT NULL
   );
   CREATE INDEX prices_item ON prices(item_id, at);
   CREATE TABLE sessions (
     id INTEGER PRIMARY KEY AUTOINCREMENT, subarea_id INTEGER NOT NULL, started_at TEXT NOT NULL,
     duration_min REAL NOT NULL, fights INTEGER NOT NULL, team TEXT NOT NULL, kamas INTEGER NOT NULL DEFAULT 0,
     note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
   );
   CREATE TABLE session_drops (
     session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, item_id INTEGER NOT NULL, qty INTEGER NOT NULL,
     PRIMARY KEY (session_id, item_id)
   );`,
  // drops conditionnels (viandes, anomalies, globaux) : le cache des monstres est rechargé au nouveau format
  // objets : type et échangeabilité, pour écarter les objets d'événement et invendables
  `DELETE FROM monsters; DELETE FROM items; UPDATE subareas SET detail_at = NULL;
   ALTER TABLE items ADD COLUMN excluded INTEGER NOT NULL DEFAULT 0;`,
  // équipements suivis (brisage, craft + FM + revente), leurs recettes et les brisages
  `CREATE TABLE gear (
     item_id INTEGER PRIMARY KEY, added_at TEXT NOT NULL, craft_manual INTEGER, fm_cost INTEGER, fm_price INTEGER, note TEXT NOT NULL DEFAULT ''
   );
   CREATE TABLE recipes (item_id INTEGER PRIMARY KEY, ingredients TEXT, job TEXT, fetched_at TEXT NOT NULL);
   CREATE TABLE breaks (
     id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, at TEXT NOT NULL, coef REAL NOT NULL,
     runes INTEGER NOT NULL, qty INTEGER NOT NULL DEFAULT 1, cost INTEGER, note TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX breaks_item ON breaks(item_id, at);`,
  // familiers : XP par ressource (tableau Jeuxonline, rapproché des objets DofusDB)
  `CREATE TABLE pet_xp (name TEXT PRIMARY KEY, item_id INTEGER, xp REAL NOT NULL);`,
  // familiers candidats à la revente : prix niveau 1 et 100, obtention (une ressource × quantité, ou un coût saisi)
  `CREATE TABLE pet_candidates (
     item_id INTEGER PRIMARY KEY, added_at TEXT NOT NULL, price1 INTEGER, price100 INTEGER,
     obtain_item INTEGER, obtain_qty INTEGER NOT NULL DEFAULT 100, obtain_manual INTEGER, use_obtain INTEGER NOT NULL DEFAULT 0,
     note TEXT NOT NULL DEFAULT ''
   );`,
  // prix lus sur l'HDV communautaire de Huzounet : source et date de l'observation
  `ALTER TABLE prices ADD COLUMN source TEXT; ALTER TABLE prices ADD COLUMN observed_at TEXT;`,
  // familiers candidats : succès, quêtes et monstres qui les donnent d'après DofusDB (JSON, null = pas encore lu)
  `ALTER TABLE pet_candidates ADD COLUMN sources TEXT;`,
  // familiers candidats : nombre vendu sur 30 jours (au niveau 100), pour juger de la demande
  `ALTER TABLE pet_candidates ADD COLUMN sales30 INTEGER;`,
  // hôtel des ventes : ce qui est mis en vente (lots de 1, 10, 100 ou 1000, prix du lot), puis vendu
  `CREATE TABLE listings (
     id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, lot INTEGER NOT NULL, count INTEGER NOT NULL,
     price INTEGER NOT NULL, listed_at TEXT NOT NULL, sold_at TEXT, note TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX listings_sold ON listings(sold_at);`,
  // mes personnages (classe, niveau, prospection, skin) ; la team farm et les familiers obtenus les désignent par id
  `CREATE TABLE characters (
     id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, breed TEXT NOT NULL DEFAULT '', level INTEGER NOT NULL DEFAULT 200,
     pp INTEGER NOT NULL DEFAULT 100, skin TEXT, skin_link TEXT, position INTEGER NOT NULL DEFAULT 0
   );
   ALTER TABLE pet_candidates ADD COLUMN obtained_by TEXT NOT NULL DEFAULT '[]';`,
  // hôtel des ventes : montant engagé pour obtenir un lot (craft, achat…), null = pas renseigné
  `ALTER TABLE listings ADD COLUMN cost INTEGER;`,
];

const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
for (let v = version; v < MIGRATIONS.length; v++) {
  db.exec('BEGIN');
  try { db.exec(MIGRATIONS[v]!); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export type Param = SQLInputValue | boolean | undefined;
const clean = (v: Param): SQLInputValue => (v === undefined ? null : typeof v === 'boolean' ? +v : v);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export const all = <T = Row>(sql: string, ...p: Param[]): T[] => db.prepare(sql).all(...p.map(clean)) as T[];
export const get = <T = Row>(sql: string, ...p: Param[]): T | undefined => db.prepare(sql).get(...p.map(clean)) as T | undefined;
export const run = (sql: string, ...p: Param[]) => db.prepare(sql).run(...p.map(clean));

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function getSetting<T>(key: string, def: T): T {
  const r = get<{ value: string }>('SELECT value FROM settings WHERE key=?', key);
  if (!r) return def;
  try { return JSON.parse(r.value) as T; } catch { return def; }
}
export function setSetting(key: string, value: unknown): void {
  if (value === null) { run('DELETE FROM settings WHERE key=?', key); return; }
  run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
}

export const getSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...getSetting<Partial<Settings>>('settings', {}) });
