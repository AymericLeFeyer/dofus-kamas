// Mise en forme propre au farm : kamas, taux, dates.
import { fmt } from 'vibe-design';

/** « 2,42 M », « 9 742 », « 312 k ». */
export function kamas(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return `${fmt(v / 1e9, 2)} G`;
  if (a >= 1e6) return `${fmt(v / 1e6, 2)} M`;
  if (a >= 1e5) return `${fmt(v / 1e3, 0)} k`;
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
