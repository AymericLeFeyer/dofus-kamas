// Mise en forme propre au farm : kamas, taux, dates.
import { fmt } from 'vibe-design';

/** Montant complet, chiffres groupés par trois avec des espaces : « 2 815 000 », « 9 742 », « 4,5 ». */
export function kamas(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  return fmt(v, a < 10 && a % 1 ? 1 : 0);
}

/** Taux 0–1 → « 59 % », « 4,5 % », « 0,12 % ». */
export function rate(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const p = v * 100;
  return `${fmt(p, p >= 10 ? 0 : p >= 1 ? 1 : 2)} %`;
}

/** Taux de base en % (déjà en pourcent). */
export const basePct = (p: number) => rate(p / 100);

export const daysSince = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 86_400_000 : Infinity);

export const dateFr = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
export const dateTimeFr = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
