// Calculs de rentabilité : prospection, taux de drop, projection d'une team, kamas par combat et par heure.
import type { Formula, Price, Session, Settings } from './types.ts';

/**
 * Multiplicateur de drop d'un personnage selon sa prospection.
 * - community : formule communautaire m(PP) = 0,74 + 1,755 / (1 + e^((150 − PP) / 85)), au moins 1× (≈ 2,5× au maximum) ;
 * - linear : règle historique du jeu, taux × PP / 100.
 */
export function multiplier(pp: number, formula: Formula = 'community'): number {
  if (formula === 'linear') return Math.max(0, pp) / 100;
  return Math.max(1, 0.74 + 1.755 / (1 + Math.exp((150 - pp) / 85)));
}

/** Plafond du multiplicateur communautaire (PP infinie). */
export const COMMUNITY_MAX = 0.74 + 1.755;

/** Taux réel d'un personnage (0 à 1) pour un taux de base en %. */
export const charRate = (basePct: number, pp: number, formula: Formula = 'community') =>
  Math.min(1, (basePct / 100) * multiplier(pp, formula));

/** Taux moyen de la team (0 à 1) : chaque personnage tire ses drops séparément. */
export function teamRate(basePct: number, pps: number[], formula: Formula = 'community'): number {
  if (!pps.length) return 0;
  return pps.reduce((s, pp) => s + charRate(basePct, pp, formula), 0) / pps.length;
}

/** Prospection nécessaire pour atteindre 100 % sur un drop, ou null si c'est impossible. */
export function ppFor100(basePct: number, formula: Formula = 'community'): number | null {
  if (basePct <= 0) return null;
  const target = 100 / basePct;
  if (formula === 'linear') return Math.ceil(100 * target);
  if (target <= 1) return 0;
  if (target >= COMMUNITY_MAX) return null;
  return Math.max(0, Math.ceil(150 - 85 * Math.log(1.755 / (target - 0.74) - 1)));
}

/** Nombre moyen de cet objet tiré par combat et par monstre qui le lâche, pour toute la team. */
function expected(rates: number[], pps: number[], formula: Formula): number {
  if (!rates.length) return 0;
  return rates.reduce((s, r) => s + pps.reduce((t, pp) => t + charRate(r, pp, formula), 0), 0) / rates.length;
}

/**
 * Facteur à appliquer aux drops comptés avec la team `ref` pour estimer ceux de la team `sim`.
 * Sans taux connu (drop absent de DofusDB), on suit seulement le nombre de personnages.
 */
export function projectionFactor(rates: number[], ref: number[], sim: number[], formula: Formula = 'community'): number {
  if (!ref.length) return 0;
  const a = expected(rates, ref, formula);
  if (a <= 0) return sim.length / ref.length;
  return expected(rates, sim, formula) / a;
}

export interface EvalOptions {
  formula: Formula;
  /** Team simulée (null : chaque session garde sa propre team). */
  sim: number[] | null;
  /** Part des ventes quotidiennes captable, de 0 à 1. */
  marketShare: number;
}

export interface ItemEval {
  itemId: number;
  qty: number;
  qtySim: number;
  price: number | null;
  sales30: number | null;
  value: number;
  valueSim: number;
  perFight: number;
  perFightSim: number;
  /** Quantité simulée par heure de farm. */
  perHourSim: number;
  /** Quantité par heure que le marché absorbe (plafonnée par les ventes). */
  sellablePerHour: number;
  /** Jours de ventes nécessaires pour écouler une heure de farm. */
  daysToSell: number | null;
}

export interface Evaluation {
  sessions: number;
  fights: number;
  hours: number;
  fightsPerHour: number;
  kamas: number;
  value: number;
  valueSim: number;
  kpi: number;
  kpiSim: number;
  kph: number;
  kphSim: number;
  kphSellable: number;
  /** Ressources comptées sans prix HDV. */
  missingPrices: number;
  oldestPrice: string | null;
  items: ItemEval[];
}

/**
 * Évalue une ou plusieurs sessions d'une même zone : les quantités s'additionnent, puis on divise
 * par le total des combats et des heures. Les kamas de combat ne dépendent pas de la prospection.
 */
export function evaluate(sessions: Session[], rates: Record<number, number[]>, prices: Record<number, Price>, o: EvalOptions): Evaluation {
  const fights = sessions.reduce((s, x) => s + x.fights, 0);
  const hours = sessions.reduce((s, x) => s + x.durationMin, 0) / 60;
  const kamas = sessions.reduce((s, x) => s + x.kamas, 0);
  const qty = new Map<number, { qty: number; sim: number }>();
  for (const s of sessions) {
    for (const [k, n] of Object.entries(s.drops)) {
      const id = Number(k);
      if (!n) continue;
      const f = o.sim ? projectionFactor(rates[id] ?? [], s.team, o.sim, o.formula) : 1;
      const cur = qty.get(id) ?? { qty: 0, sim: 0 };
      cur.qty += n; cur.sim += n * f;
      qty.set(id, cur);
    }
  }
  const items: ItemEval[] = [];
  let missingPrices = 0;
  let oldest: string | null = null;
  for (const [itemId, q] of qty) {
    const p = prices[itemId];
    const price = p?.price ?? null;
    const sales30 = p?.sales30 ?? null;
    if (price == null) missingPrices++;
    if (p?.at && (!oldest || p.at < oldest)) oldest = p.at;
    const perHourSim = hours > 0 ? q.sim / hours : 0;
    const daily = sales30 != null ? (sales30 / 30) * o.marketShare : null;
    items.push({
      itemId, qty: q.qty, qtySim: q.sim, price, sales30,
      value: q.qty * (price ?? 0),
      valueSim: q.sim * (price ?? 0),
      perFight: fights ? q.qty / fights : 0,
      perFightSim: fights ? q.sim / fights : 0,
      perHourSim,
      sellablePerHour: daily != null ? Math.min(perHourSim, daily) : perHourSim,
      daysToSell: daily != null && daily > 0 ? perHourSim / daily : null,
    });
  }
  items.sort((a, b) => b.valueSim - a.valueSim);
  const value = kamas + items.reduce((s, i) => s + i.value, 0);
  const valueSim = kamas + items.reduce((s, i) => s + i.valueSim, 0);
  const kamasPerHour = hours > 0 ? kamas / hours : 0;
  return {
    sessions: sessions.length, fights, hours, kamas, value, valueSim,
    fightsPerHour: hours > 0 ? fights / hours : 0,
    kpi: fights ? value / fights : 0,
    kpiSim: fights ? valueSim / fights : 0,
    kph: hours > 0 ? value / hours : 0,
    kphSim: hours > 0 ? valueSim / hours : 0,
    kphSellable: kamasPerHour + items.reduce((s, i) => s + i.sellablePerHour * (i.price ?? 0), 0),
    missingPrices, oldestPrice: oldest, items,
  };
}

/** Taux de base de chaque objet dans une zone, à partir des drops de ses monstres. */
export function zoneRates(monsters: { drops: { itemId: number; rate: number }[] }[]): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (const m of monsters) for (const d of m.drops) (out[d.itemId] ??= []).push(d.rate);
  return out;
}

/** Prospection totale d'une team. */
export const teamTotal = (team: number[]) => team.reduce((s, pp) => s + pp, 0);

/**
 * Nouvelle prospection totale : la répartition entre les persos est gardée (proportionnelle),
 * ou partagée à parts égales si elle était nulle. Les calculs restent faits perso par perso.
 */
export function withTotal(team: number[], total: number): number[] {
  const n = Math.max(1, team.length);
  const old = teamTotal(team);
  if (old <= 0) return Array(n).fill(Math.round(total / n));
  const scaled = team.map((pp) => Math.round((pp * total) / old));
  scaled[0]! += Math.round(total) - teamTotal(scaled); // l'arrondi ne doit pas changer le total
  return scaled;
}

/** Nouveau nombre de persos : chaque perso ajouté a la prospection moyenne de la team. */
export function withSize(team: number[], n: number): number[] {
  const size = Math.min(8, Math.max(1, Math.round(n)));
  const avg = team.length ? Math.round(teamTotal(team) / team.length) : 100;
  return Array.from({ length: size }, (_, i) => team[i] ?? avg);
}

/**
 * Team sur laquelle on projette toutes les estimations : la team actuelle des Réglages,
 * ou la team simulée quand la simulation est activée (Classement).
 */
export const currentTeam = (s: Pick<Settings, 'team' | 'sim'>): number[] =>
  s.sim.enabled && s.sim.pps.length ? s.sim.pps : s.team.map((m) => m.pp);
