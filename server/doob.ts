// Kamas/heure mesurés par Doob (doob-dofus.github.io), source de données affichée à côté des mesures perso.
// Ses données sont dans un bloc JSON de sa page d'accueil ; on ne garde que le chiffre de chaque zone.
// Relu au plus une fois par jour (cache en base) pour ne pas charger son site.
import { all, getSetting, setSetting } from './db.ts';

const URL_DOOB = process.env.DOOB_URL || 'https://doob-dofus.github.io/';
const TTL = 24 * 3600 * 1000;

export interface DoobZone { kph: number; kpi: number; date: string | null; name: string; url: string }
export interface DoobData { at: string | null; error: string | null; zones: Record<number, DoobZone>; unmatched: string[] }

interface Raw { n: string; r: string; k: number; h: number; d: string; u: string }

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[’`]/g, "'").toLowerCase().trim();

/** Rapproche une zone de Doob d'une sous-zone DofusDB : même nom et même région, sinon nom contenu dans la région. */
export function match(rows: Raw[], subs: { id: number; name: string; areaName: string }[]): { zones: Record<number, DoobZone>; unmatched: string[] } {
  const zones: Record<number, DoobZone> = {};
  const unmatched: string[] = [];
  for (const r of rows) {
    const inRegion = subs.filter((s) => norm(s.areaName) === norm(r.r));
    const hit = inRegion.find((s) => norm(s.name) === norm(r.n))
      ?? inRegion.find((s) => norm(s.name).includes(norm(r.n)))
      ?? (subs.filter((s) => norm(s.name) === norm(r.n)).length === 1 ? subs.find((s) => norm(s.name) === norm(r.n)) : undefined);
    if (!hit || !Number.isFinite(r.h)) { unmatched.push(`${r.n} (${r.r})`); continue; }
    zones[hit.id] = { kph: Math.round(r.h), kpi: Math.round(r.k), date: /\d/.test(r.d) ? r.d : null, name: r.n, url: new URL(r.u, URL_DOOB).href };
  }
  return { zones, unmatched };
}

export function parsePage(html: string): Raw[] {
  const m = /<script[^>]*id="farm-data"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('Données introuvables sur la page de Doob (le site a peut-être changé)');
  const data = JSON.parse(m[1]!) as { measured?: Raw[] };
  if (!Array.isArray(data.measured)) throw new Error('Format des données de Doob inattendu');
  return data.measured;
}

let running: Promise<void> | null = null;
let lastTry = 0;

export const doobData = (): DoobData => getSetting<DoobData>('doob', { at: null, error: null, zones: {}, unmatched: [] });

export function refreshDoob(force = false): Promise<void> {
  const cur = doobData();
  if (!force && cur.at && Date.now() - new Date(cur.at).getTime() < TTL) return Promise.resolve();
  // après un échec, une tentative toutes les 10 minutes au plus
  if (!force && Date.now() - lastTry < 10 * 60 * 1000) return running ?? Promise.resolve();
  lastTry = Date.now();
  running ??= (async () => {
    try {
      const r = await fetch(URL_DOOB, { headers: { 'user-agent': 'dofus-kamas (outil perso)' }, signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const subs = all<{ id: number; name: string; areaName: string }>('SELECT s.id, s.name, COALESCE(a.name, \'\') AS areaName FROM subareas s LEFT JOIN areas a ON a.id=s.area_id');
      if (!subs.length) throw new Error('Zones DofusDB pas encore synchronisées');
      setSetting('doob', { at: new Date().toISOString(), error: null, ...match(parsePage(await r.text()), subs) });
    } catch (e) {
      // on garde les derniers chiffres connus ; on retentera au prochain passage
      setSetting('doob', { ...cur, at: cur.at, error: (e as Error).message });
    } finally {
      running = null;
    }
  })();
  return running;
}
