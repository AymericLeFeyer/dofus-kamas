// Familiers : jusqu'à quel prix une ressource est rentable pour monter un familier du niveau 1 au niveau 100.

/** XP pour monter un familier du niveau 1 au niveau 100 (tableau d'expérience des familiers). */
export const PET_XP_100 = 196159;
/** XP d'une Croquette enrichie. */
export const CROQUETTE_XP = 500;

/**
 * Prix maximum par unité pour qu'une ressource vaille le coup : son XP au prix de l'XP de la croquette,
 * et, si un budget est fixé pour le niveau 1 → 100, au prix de l'XP que ce budget permet (le plus bas des deux).
 */
export function maxUnitPrice(xp: number, croquette: number, budget: number | null): { max: number; byCroquette: number; byBudget: number | null; limit: 'croquette' | 'budget' } {
  const byCroquette = (xp * croquette) / CROQUETTE_XP;
  const byBudget = budget != null ? (xp * budget) / PET_XP_100 : null;
  const limit = byBudget != null && byBudget < byCroquette ? 'budget' : 'croquette';
  return { max: limit === 'budget' ? byBudget! : byCroquette, byCroquette, byBudget, limit };
}

import type { PetCandidate, PetFood, Price } from './types.ts';

/** Coût de l'XP le moins cher : la croquette, ou une ressource dont le prix HDV est connu. */
export function cheapestXp(foods: PetFood[], prices: Record<number, Price>, croquette: number): { perXp: number; name: string; unit: number; xp: number } {
  let best = { perXp: croquette / CROQUETTE_XP, name: 'Croquette enrichie', unit: croquette, xp: CROQUETTE_XP };
  for (const f of foods) {
    const p = f.item ? prices[f.item.id]?.price : null;
    if (p != null && p > 0 && f.xp > 0 && p / f.xp < best.perXp) best = { perXp: p / f.xp, name: f.name, unit: p, xp: f.xp };
  }
  return best;
}

export interface CandidateEval {
  obtainCost: number | null;
  /** Coût d'acquisition retenu (obtention ou achat niveau 1). */
  acquire: number | null;
  feed: number;
  /** Revente niveau 100 nette de taxe − acquisition − nourriture. */
  gain100: number | null;
  margin100: number | null;
  /** Obtenir puis revendre niveau 1, sans le monter. */
  gainObtain1: number | null;
}

export function evalCandidate(c: PetCandidate, prices: Record<number, Price>, feed: number, tax: number): CandidateEval {
  const res = c.obtainItem != null ? prices[c.obtainItem]?.price ?? null : null;
  const obtainCost = c.obtainManual ?? (res != null ? res * c.obtainQty : null);
  const acquire = c.useObtain ? obtainCost : c.price1;
  const gain100 = c.price100 != null && acquire != null ? c.price100 * (1 - tax) - acquire - feed : null;
  return {
    obtainCost, acquire, feed, gain100,
    margin100: gain100 != null && acquire != null && acquire + feed > 0 ? gain100 / (acquire + feed) : null,
    gainObtain1: c.price1 != null && obtainCost != null ? c.price1 * (1 - tax) - obtainCost : null,
  };
}

/** Nombre d'unités pour monter du niveau 1 au niveau 100 avec cette seule ressource. */
export const unitsTo100 = (xp: number) => (xp > 0 ? Math.ceil(PET_XP_100 / xp) : Infinity);
