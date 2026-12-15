// Classement des drops conditionnels de DofusDB (champ `criterions`) : ce qui compte pour du farm, et ce qu'on écarte.
import type { DropKind, MonsterDrop } from './types.ts';

export interface Classified {
  kind: DropKind | 'skip';
  /** Métier requis (Pj : niveau de métier, PJ : exercer le métier). */
  jobId?: number;
  /** true : seulement en donjon (Mt=1) ; false : seulement hors donjon (Mt=0). */
  dungeon?: boolean;
  /** Seulement dans cette sous-zone (PB=…). */
  subarea?: number;
}

// sans effet sur un farm de zone : niveau du perso, abonné, arène, exclusion d'une map ou sous-zone, kamas, critère d'arme
const NEUTRAL = new Set(['PL', 'PZ', 'Ms', 'CU', 'Pm!', 'PB!', 'Sc!', 'Az']);
// quête, objets possédés, événements saisonniers, map précise, état de serveur : pas un drop de farm
const SKIP = new Set(['Qa', 'Qf', 'Qo', 'PO', 'OO', 'Sv', 'DD', 'Sc=', 'Pm=', 'PB>', 'PB<']);

/**
 * Lit une condition comme « Pj>41,9&CU>0 » (viande : niveau de Chasseur) ou « (HA=50|HS=3383)&Az=1 » (anomalie).
 * Un code inconnu fait écarter le drop : mieux vaut un drop manquant qu'un drop impossible à obtenir.
 */
export function classify(criterions: string, isGlobal = false): Classified {
  const out: Classified = { kind: isGlobal ? 'global' : 'base' };
  if (!criterions.trim()) return out;
  for (const m of criterions.matchAll(/([A-Za-z]{2})([=!<>~])([^&|()]*)/g)) {
    const [, code, op, raw] = m as unknown as [string, string, string, string];
    const val = raw.split(',');
    if (NEUTRAL.has(code) || NEUTRAL.has(code + op)) continue;
    if (SKIP.has(code) || SKIP.has(code + op)) return { kind: 'skip' };
    switch (code) {
      case 'Pj': case 'PJ': out.kind = 'job'; out.jobId = Number(val[0]); break;
      case 'HA': case 'HS': out.kind = 'anomaly'; break;
      case 'Mt': out.dungeon = val[0] === '1'; break;
      case 'PB': if (op === '=') out.subarea = Number(val[0]); break;
      default: return { kind: 'skip' };
    }
  }
  return out;
}

/** Les drops d'un monstre qui s'appliquent dans une zone (donjon ou non, sous-zone imposée). */
export const dropsForZone = (drops: MonsterDrop[], zone: { id: number; dungeon: boolean }) =>
  drops.filter((d) => (d.dungeon === undefined || d.dungeon === zone.dungeon) && (d.subarea === undefined || d.subarea === zone.id));

/** Éklâmes : drop global de tous les monstres, absent des drops DofusDB ; le palier suit le niveau des monstres. */
export const EKLAMES = [
  { itemId: 31518, level: 1 },
  { itemId: 31519, level: 50 },
  { itemId: 31520, level: 100 },
  { itemId: 31521, level: 150 },
  { itemId: 31522, level: 190 },
];
export const eklameFor = (monsterLevel: number) => [...EKLAMES].reverse().find((e) => monsterLevel >= e.level)!.itemId;
