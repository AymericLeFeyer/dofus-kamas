// XP des ressources pour les familiers : référentiel xp-familier de Tenmalexis (liste `ALL` de sa page, XP par unité),
// lu une fois puis gardé en base ; chaque nom est rapproché de l'objet DofusDB (niveau, icône).
// Usage perso : on ne garde que le chiffre, attribué à sa source, jamais republié.
import { all, getSetting, run, setSetting, tx } from './db.ts';
import { itemsByName, itemByLooseName } from './dofusdb.ts';

export const PET_SOURCE = 'https://tenmalexis.github.io/xp-familier/';
export const PET_SOURCE_NAME = 'xp-familier (Tenmalexis)';

interface State { at: string | null; error: string | null; source?: string }
let running: Promise<void> | null = null;

const stored = () => getSetting<State>('petxp', { at: null, error: null });
export const petState = () => ({ at: stored().at, error: stored().error, running: !!running, source: PET_SOURCE, sourceName: PET_SOURCE_NAME });
/** Le tableau en base vient-il d'une autre source (ancien tableau Jeuxonline) ? Il faut alors le relire. */
export const petSourceChanged = () => stored().source !== PET_SOURCE;

/** Liste `const ALL = [{ "nom": …, "xp": … }]` de la page xp-familier : XP par unité (la Croquette enrichie, à part, est écartée). */
export function parseXpFamilier(html: string): { name: string; xp: number }[] {
  const m = /const\s+ALL\s*=\s*(\[[\s\S]*?\]);/.exec(html);
  if (!m) return [];
  let list: unknown;
  try { list = JSON.parse(m[1]!); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const out = new Map<string, number>();
  for (const x of list as { nom?: unknown; xp?: unknown }[]) {
    const name = typeof x?.nom === 'string' ? x.nom.trim() : '';
    const xp = typeof x?.xp === 'number' ? x.xp : NaN;
    if (name && Number.isFinite(xp) && xp > 0 && name !== 'Croquette enrichie' && !out.has(name)) out.set(name, xp);
  }
  return [...out].map(([name, xp]) => ({ name, xp }));
}

export function refreshPets(): Promise<void> {
  running ??= (async () => {
    try {
      const r = await fetch(PET_SOURCE, { headers: { 'user-agent': 'dofus-kamas (outil perso)' }, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`${PET_SOURCE_NAME} : HTTP ${r.status}`);
      const rows = parseXpFamilier(await r.text());
      if (rows.length < 100) throw new Error(`Liste d'XP introuvable sur ${PET_SOURCE_NAME} (la page a peut-être changé)`);
      const ids = await itemsByName(rows.map((x) => x.name));
      // deuxième passe, sans tenir compte des accents ni de la casse (« Etain » → « Étain »), quelques requêtes à la fois
      const missing = rows.filter((x) => !ids.has(x.name));
      for (let i = 0; i < missing.length; i += 6) {
        await Promise.all(missing.slice(i, i + 6).map(async (x) => { const id = await itemByLooseName(x.name).catch(() => null); if (id) ids.set(x.name, id); }));
      }
      tx(() => {
        run('DELETE FROM pet_xp');
        for (const x of rows) run('INSERT INTO pet_xp(name, item_id, xp) VALUES(?,?,?)', x.name, ids.get(x.name) ?? null, x.xp);
      });
      setSetting('petxp', { at: new Date().toISOString(), error: null, source: PET_SOURCE });
    } catch (e) {
      setSetting('petxp', { ...stored(), error: (e as Error).message });
    } finally {
      running = null;
    }
  })();
  return running;
}

export const petRows = () => all<{ name: string; item_id: number | null; xp: number }>('SELECT name, item_id, xp FROM pet_xp');
