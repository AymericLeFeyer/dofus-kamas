// Équipements : coût de revient (achat HDV ou craft), brisage et craft + FM + revente.
//
// Brisage : le briseur affiche un coefficient (en %, propre à chaque objet et à chaque serveur, il baisse quand
// l'objet est beaucoup brisé et remonte avec le temps) ; la quantité de runes, donc leur valeur, lui est à peu près
// proportionnelle. Un brisage noté (coefficient + valeur des runes) donne donc la valeur pour 100 %, et de là le
// coefficient à partir duquel briser devient rentable.
import type { Break, Gear, Price } from './types.ts';

export interface Craft {
  /** Coût total, null si une ressource n'a pas de prix (et pas de coût saisi). */
  cost: number | null;
  /** Somme des ressources qui ont un prix. */
  partial: number;
  /** Ressources sans prix HDV. */
  missing: number;
  manual: boolean;
}

export function craftCost(g: Pick<Gear, 'ingredients' | 'craftManual'>, prices: Record<number, Price>): Craft {
  const list = g.ingredients ?? [];
  let partial = 0; let missing = 0;
  for (const i of list) {
    const p = prices[i.itemId]?.price;
    if (p == null) missing++; else partial += p * i.qty;
  }
  if (g.craftManual != null) return { cost: g.craftManual, partial, missing, manual: true };
  return { cost: list.length && !missing ? partial : null, partial, missing, manual: false };
}

export type Verdict = 'briser' | 'vendre' | 'rien';

export interface GearEval {
  buy: number | null;
  sales30: number | null;
  craft: Craft;
  /** Le moins cher entre acheter à l'HDV et crafter. */
  cost: number | null;
  costSource: 'achat' | 'craft' | null;
  /** Prix HDV moins la taxe. */
  netSale: number | null;
  breaks: Break[];
  last: Break | null;
  /** Valeur des runes à 100 % de coefficient (moyenne des brisages notés). */
  runesAt100: number | null;
  /** Coefficient à partir duquel briser rapporte plus que le coût de revient. */
  breakeven: number | null;
  /** Gain d'un brisage au dernier coefficient noté : runes − coût de revient. */
  breakGain: number | null;
  /** Gain d'un craft revendu tel quel : prix net − craft. */
  sellGain: number | null;
  verdict: Verdict | null;
  /** Craft + FM + revente : prix de revente net − craft − FM. */
  fmGain: number | null;
  fmMarginPct: number | null;
  /** Gain FM par jour si on vend sa part des ventes 30 j. */
  fmPerDay: number | null;
}

export function evalGear(g: Gear, prices: Record<number, Price>, breaks: Break[], o: { tax: number; marketShare: number }): GearEval {
  const p = prices[g.itemId];
  const buy = p?.price ?? null;
  const sales30 = p?.sales30 ?? null;
  const craft = craftCost(g, prices);
  const options = [buy != null ? { v: buy, s: 'achat' as const } : null, craft.cost != null ? { v: craft.cost, s: 'craft' as const } : null]
    .filter((x) => x != null).sort((a, b) => a.v - b.v);
  const cost = options[0]?.v ?? null;
  const netSale = buy != null ? buy * (1 - o.tax) : null;
  const mine = breaks.filter((b) => b.itemId === g.itemId).sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
  const last = mine[0] ?? null;
  // valeur à 100 % : moyenne pondérée par le nombre d'objets brisés
  const weighed = mine.filter((b) => b.coef > 0);
  const n = weighed.reduce((s, b) => s + b.qty, 0);
  const runesAt100 = n ? weighed.reduce((s, b) => s + (b.runes / b.coef) * 100 * b.qty, 0) / n : null;
  const breakeven = runesAt100 && cost != null ? (cost / runesAt100) * 100 : null;
  const breakGain = last && cost != null ? last.runes - cost : null;
  const sellGain = netSale != null && craft.cost != null ? netSale - craft.cost : null;
  let verdict: Verdict | null = null;
  if (last) {
    const b = breakGain ?? -Infinity; const s = sellGain ?? -Infinity;
    verdict = b > 0 && b >= s ? 'briser' : s > 0 ? 'vendre' : 'rien';
  }
  const fmGain = g.fmPrice != null && craft.cost != null ? g.fmPrice * (1 - o.tax) - craft.cost - (g.fmCost ?? 0) : null;
  const spent = craft.cost != null ? craft.cost + (g.fmCost ?? 0) : null;
  return {
    buy, sales30, craft, cost, costSource: options[0]?.s ?? null, netSale, breaks: mine, last, runesAt100, breakeven, breakGain, sellGain, verdict,
    fmGain, fmMarginPct: fmGain != null && spent ? fmGain / spent : null,
    fmPerDay: fmGain != null && sales30 != null ? fmGain * (sales30 / 30) * o.marketShare : null,
  };
}
