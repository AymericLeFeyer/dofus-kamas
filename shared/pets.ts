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

import type { PetCandidate, PetSource, Price } from './types.ts';

export interface CandidateEval {
  obtainCost: number | null;
  /** Coût d'acquisition retenu (obtention ou achat niveau 1). */
  acquire: number | null;
  /** Revente niveau 100 nette de taxe − acquisition (la nourriture n'est pas comptée : à juger soi-même). */
  gain100: number | null;
  margin100: number | null;
  /** Obtenir puis revendre niveau 1, sans le monter. */
  gainObtain1: number | null;
}

export function evalCandidate(c: PetCandidate, prices: Record<number, Price>, tax: number): CandidateEval {
  const res = c.obtainItem != null ? prices[c.obtainItem]?.price ?? null : null;
  const obtainCost = c.obtainManual ?? (res != null ? res * c.obtainQty : null);
  const acquire = c.useObtain ? obtainCost : c.price1;
  const gain100 = c.price100 != null && acquire != null ? c.price100 * (1 - tax) - acquire : null;
  return {
    obtainCost, acquire, gain100,
    margin100: gain100 != null && acquire != null && acquire > 0 ? gain100 / acquire : null,
    gainObtain1: c.price1 != null && obtainCost != null ? c.price1 * (1 - tax) - obtainCost : null,
  };
}

/** Nombre d'unités pour monter du niveau 1 au niveau 100 avec cette seule ressource. */
export const unitsTo100 = (xp: number) => (xp > 0 ? Math.ceil(PET_XP_100 / xp) : Infinity);

/** Référence DofusDB lue dans une fiche : un identifiant seul, ou un objet avec son nom (et sa description). */
export interface DofusRef { id: number; name?: string; description?: string }

const text = (v: unknown): string | undefined => {
  if (typeof v === 'string') return v || undefined;
  if (v && typeof v === 'object') { const o = v as Record<string, unknown>; const t = o.fr ?? o.en; return typeof t === 'string' && t ? t : undefined; }
  return undefined;
};

/** Lit un champ de fiche DofusDB (`achievementsThatReward`, `questsThatReward`, `dropMonsterIds`…) en références. */
export function dofusRefs(v: unknown): DofusRef[] {
  if (!Array.isArray(v)) return [];
  const out: DofusRef[] = [];
  for (const x of v) {
    if (typeof x === 'number') { out.push({ id: x }); continue; }
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (typeof o.id !== 'number') continue;
    const name = text(o.name); const description = text(o.description);
    out.push({ id: o.id, ...(name && { name }), ...(description && { description }) });
  }
  return out;
}

/** Résumé court de l'obtention, pour la liste. */
export function sourceSummary(sources: PetSource[] | null): string {
  if (!sources?.length) return '';
  const label = { succes: 'Succès', quete: 'Quête', monstre: 'Drop' } as const;
  const first = sources[0]!;
  return `${label[first.kind]} : ${first.name}${sources.length > 1 ? ` (+${sources.length - 1})` : ''}`;
}
