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

/** Kamas réellement touchés : le total moins la taxe de mise en vente (`hdvTax`, 2 % par défaut). */
export const listingNet = (l: Pick<Listing, 'count' | 'price'>, tax: number) => listingTotal(l) * (1 - tax);

/** Bénéfice d'une ligne : net de taxe moins le montant engagé (coût d'un lot × lots) ; coût non renseigné = compté 0. */
export const listingProfit = (l: Pick<Listing, 'count' | 'price' | 'cost'>, tax: number) => listingNet(l, tax) - l.count * (l.cost ?? 0);

/** Totaux d'un ensemble de lignes : kamas bruts, nets de taxe, bénéfice, lots, lots sans coût renseigné. */
export interface SaleSums { kamas: number; net: number; profit: number; lots: number; uncosted: number }
const addSale = (e: SaleSums, l: Listing, tax: number) => {
  e.kamas += listingTotal(l); e.net += listingNet(l, tax); e.profit += listingProfit(l, tax); e.lots += l.count;
  if (l.cost == null) e.uncosted += l.count;
};
export const saleSums = (ls: Listing[], tax: number): SaleSums => {
  const e = { kamas: 0, net: 0, profit: 0, lots: 0, uncosted: 0 };
  for (const l of ls) addSale(e, l, tax);
  return e;
};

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

/** Les ventes groupées par jour : kamas (bruts, nets de taxe, bénéfice) et lots vendus. */
export function salesByDay(sold: Listing[], tax: number): Map<string, SaleSums & { rows: Listing[] }> {
  const out = new Map<string, SaleSums & { rows: Listing[] }>();
  for (const l of sold) {
    if (!l.soldAt) continue;
    const d = dayOf(l.soldAt);
    const e = out.get(d) ?? { kamas: 0, net: 0, profit: 0, lots: 0, uncosted: 0, rows: [] };
    addSale(e, l, tax); e.rows.push(l);
    out.set(d, e);
  }
  return out;
}

/** Par objet : lots vendus, kamas (bruts, nets, bénéfice), délais moyen et médian (pondérés par lot). */
export function sellStats(sold: Listing[], tax: number): Map<number, SaleSums & { avgDays: number | null; medianDays: number | null }> {
  const by = new Map<number, Listing[]>();
  for (const l of sold) if (l.soldAt) by.set(l.itemId, [...(by.get(l.itemId) ?? []), l]);
  const out = new Map<number, SaleSums & { avgDays: number | null; medianDays: number | null }>();
  for (const [id, ls] of by) {
    const days = ls.flatMap((l) => Array<number>(l.count).fill(daysToSell(l)!));
    out.set(id, {
      ...saleSums(ls, tax),
      avgDays: days.length ? days.reduce((a, b) => a + b, 0) / days.length : null, medianDays: median(days),
    });
  }
  return out;
}
