// Hôtel des ventes : catégories des objets et calculs sur les ventes.
import type { HdvCategory, Listing } from './types.ts';

export const HDV_CATEGORIES: { value: HdvCategory; label: string }[] = [
  { value: 'ressources', label: 'Ressources' },
  { value: 'consommables', label: 'Consommables' },
  { value: 'equipements', label: 'Équipements' },
  { value: 'animaux', label: 'Animaux' },
];

/** Lots possibles à l'HDV. */
export const LOTS = [1, 10, 100, 1000] as const;

/** Types rangés à l'HDV des animaux (Huzounet les classe en équipements ou consommables). */
const ANIMALS = new Set(['Familier', 'Montilier', 'Dragodinde', 'Muldo', 'Volkorne', 'Monture domptée']);

/** Familles Huzounet → nos HDV (les runes vont avec les ressources, les apparats avec les équipements). */
const FAMILY: Record<string, HdvCategory> = {
  resources: 'ressources', runes: 'ressources', equipment: 'equipements', cosmetics: 'equipements', consumables: 'consommables',
};

/** Nom de type d'objet → HDV, d'après la liste des types de Huzounet (`{ categories: [{ key, types: [{ name }] }] }`). */
export function categoriesFromTypes(data: unknown): Record<string, HdvCategory> {
  const out: Record<string, HdvCategory> = {};
  const cats = (data as { categories?: unknown } | null)?.categories;
  if (!Array.isArray(cats)) return out;
  for (const c of cats as { key?: unknown; types?: unknown }[]) {
    const cat = typeof c?.key === 'string' ? FAMILY[c.key] : undefined;
    if (!cat || !Array.isArray(c.types)) continue;
    for (const t of c.types as { name?: unknown }[]) if (typeof t?.name === 'string') out[t.name] = cat;
  }
  for (const a of ANIMALS) out[a] = 'animaux';
  return out;
}

/** HDV d'un type d'objet ; un type inconnu va avec les ressources (l'essentiel de ce qui se farme). */
export const categoryOf = (typeName: string, map: Record<string, HdvCategory>): HdvCategory =>
  ANIMALS.has(typeName) ? 'animaux' : map[typeName] ?? 'ressources';

/** Kamas d'une ligne : nombre de lots × prix du lot. */
export const listingTotal = (l: Pick<Listing, 'count' | 'price'>) => l.count * l.price;

/** Jours entre la mise en vente et la vente. */
export const daysToSell = (l: Pick<Listing, 'listedAt' | 'soldAt'>) =>
  l.soldAt ? Math.max(0, (new Date(l.soldAt).getTime() - new Date(l.listedAt).getTime()) / 86_400_000) : null;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Date locale AAAA-MM-JJ d'un instant (le jour d'une vente, à l'heure de Paris). */
export const dayOf = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

/** Les ventes groupées par jour : kamas et lots vendus. */
export function salesByDay(sold: Listing[]): Map<string, { kamas: number; lots: number; rows: Listing[] }> {
  const out = new Map<string, { kamas: number; lots: number; rows: Listing[] }>();
  for (const l of sold) {
    if (!l.soldAt) continue;
    const d = dayOf(l.soldAt);
    const e = out.get(d) ?? { kamas: 0, lots: 0, rows: [] };
    e.kamas += listingTotal(l); e.lots += l.count; e.rows.push(l);
    out.set(d, e);
  }
  return out;
}

/** Délai de vente par objet : lots vendus, kamas, délais moyen et médian (pondérés par lot). */
export function sellStats(sold: Listing[]): Map<number, { lots: number; kamas: number; avgDays: number | null; medianDays: number | null }> {
  const by = new Map<number, Listing[]>();
  for (const l of sold) if (l.soldAt) by.set(l.itemId, [...(by.get(l.itemId) ?? []), l]);
  const out = new Map<number, { lots: number; kamas: number; avgDays: number | null; medianDays: number | null }>();
  for (const [id, ls] of by) {
    const days = ls.flatMap((l) => Array<number>(l.count).fill(daysToSell(l)!));
    out.set(id, {
      lots: ls.reduce((a, l) => a + l.count, 0), kamas: ls.reduce((a, l) => a + listingTotal(l), 0),
      avgDays: days.length ? days.reduce((a, b) => a + b, 0) / days.length : null, medianDays: median(days),
    });
  }
  return out;
}
