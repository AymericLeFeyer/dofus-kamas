// XP des ressources pour les familiers : tableau de Jeuxonline (« Familiers et Montiliers : expérience gagnée par
// les ressources »), lu une fois puis gardé en base ; chaque nom est rapproché de l'objet DofusDB (niveau, icône).
import { all, getSetting, run, setSetting, tx } from './db.ts';
import { itemsByName, itemByLooseName } from './dofusdb.ts';

export const PET_SOURCE = 'https://dofus.jeuxonline.info/article/14655/248-familiers-montiliers-experience-gagnee-ressources';

interface State { at: string | null; error: string | null }
let running: Promise<void> | null = null;

export const petState = () => ({ ...getSetting<State>('petxp', { at: null, error: null }), running: !!running, source: PET_SOURCE });

const decode = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').replace(/&#0?39;|&apos;|&rsquo;|&#8217;/g, "'")
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).trim();

/** Lignes du tableau : nom, provenance, XP pour 1, 10, 100 et 1000 unités ; on garde l'XP de 1000 unités ÷ 1000 (plus précise). */
export function parsePetTable(html: string): { name: string; xp: number }[] {
  const out = new Map<string, number>();
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/g) ?? []) {
    if (/<th[\s>]/.test(tr)) continue; // ligne d'en-tête
    const cells = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => decode(m[1]!));
    if (cells.length < 6) continue;
    const nums = cells.slice(-4).map((c) => c.replace(/\s/g, ''));
    if (!nums.every((n) => /^\d+$/.test(n)) || cells[1] === 'Achat') continue;
    const last = nums[3]!;
    const name = cells[0]!;
    if (name && !out.has(name)) out.set(name, Number(last) / 1000);
  }
  return [...out].map(([name, xp]) => ({ name, xp }));
}

export function refreshPets(): Promise<void> {
  running ??= (async () => {
    try {
      const r = await fetch(PET_SOURCE, { headers: { 'user-agent': 'Mozilla/5.0 (dofus-kamas, outil perso)' }, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`Jeuxonline : HTTP ${r.status}`);
      const rows = parsePetTable(await r.text());
      if (rows.length < 100) throw new Error('Tableau Jeuxonline introuvable (la page a peut-être changé)');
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
      setSetting('petxp', { at: new Date().toISOString(), error: null });
    } catch (e) {
      setSetting('petxp', { ...getSetting<State>('petxp', { at: null, error: null }), error: (e as Error).message });
    } finally {
      running = null;
    }
  })();
  return running;
}

export const petRows = () => all<{ name: string; item_id: number | null; xp: number }>('SELECT name, item_id, xp FROM pet_xp');
