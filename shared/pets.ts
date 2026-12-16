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

/** Nombre d'unités pour monter du niveau 1 au niveau 100 avec cette seule ressource. */
export const unitsTo100 = (xp: number) => (xp > 0 ? Math.ceil(PET_XP_100 / xp) : Infinity);
