// Prix de l'HDV communautaire de Huzounet (huzounet.fr/market), relevés par ses joueurs.
// Usage perso uniquement, au clic : on ne garde que le prix unitaire et sa date, jamais republiés.
// Les objets ont les mêmes ids que DofusDB ; 50 objets au plus par appel.

import { getSetting, setSetting } from './db.ts';
import { categoriesFromTypes } from '../shared/hdv.ts';
import type { HdvCategory } from '../shared/types.ts';

const BASE = 'https://huzounet.fr/api/market/prices';
const HEADERS = { 'user-agent': 'dofus-kamas (outil perso)', accept: 'application/json' };
const BATCH = 50;

export interface HuzPrice { price: number; at: string | null; stale: boolean; support: number }

interface Raw { price: { numerator: string; denominator: string } | null; receivedAt: string | null; stale: boolean; support: number }

export async function huzPrices(server: number, ids: number[]): Promise<Map<number, HuzPrice>> {
  const out = new Map<number, HuzPrice>();
  for (let i = 0; i < ids.length; i += BATCH) {
    const res = await fetch(`${BASE}?server=${server}&items=${ids.slice(i, i + BATCH).join(',')}`, {
      headers: { 'user-agent': 'dofus-kamas (outil perso)', accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Huzounet a répondu ${res.status}`);
    const data = (await res.json()) as { prices: Record<string, Raw | null> };
    for (const [id, p] of Object.entries(data.prices ?? {})) {
      const unit = p?.price ? Number(p.price.numerator) / Number(p.price.denominator) : NaN;
      if (!Number.isFinite(unit) || unit <= 0) continue;
      out.set(Number(id), { price: unit < 10 ? Math.round(unit * 100) / 100 : Math.round(unit), at: p!.receivedAt, stale: !!p!.stale, support: p!.support });
    }
  }
  return out;
}

/** Échange chez un PNJ pour obtenir un objet, d'après la fiche catalogue Huzounet. */
export interface HuzExchange {
  npc: string; location: string; requirements: string; oncePerCharacter: boolean;
  ingredients: { id: number; name: string; quantity: number; tradable: boolean }[];
}

/** Lit le bloc `exchange` d'une fiche catalogue ; null s'il n'y en a pas ou s'il est sans ingrédient. */
export function parseExchange(data: unknown): HuzExchange | null {
  const ex = (data as { exchange?: Record<string, unknown> } | null)?.exchange;
  if (!ex || typeof ex !== 'object') return null;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const ingredients = (Array.isArray(ex.ingredients) ? ex.ingredients : []).flatMap((x: Record<string, unknown>) =>
    typeof x?.id === 'number' && typeof x.quantity === 'number' && x.quantity > 0
      ? [{ id: x.id, name: str(x.name), quantity: x.quantity, tradable: x.tradable !== false }] : []);
  if (!ingredients.length) return null;
  return { npc: str(ex.npc), location: str(ex.location), requirements: str(ex.requirements), oncePerCharacter: !!ex.oncePerCharacter, ingredients };
}

/** Note lisible d'un échange : PNJ, position, conditions, ingrédients. */
export function exchangeNote(ex: HuzExchange): string {
  const parts = [
    [ex.npc, ex.location].filter(Boolean).join(' '),
    ex.ingredients.map((i) => `${i.quantity} × ${i.name || `#${i.id}`}${i.tradable ? '' : ' (non échangeable)'}`).join(' + '),
    ex.requirements, ex.oncePerCharacter ? 'Une fois par personnage.' : '',
  ];
  return parts.filter(Boolean).join(' · ');
}

/** Fiche catalogue Huzounet d'un objet (mêmes ids que DofusDB) : l'échange qui permet de l'obtenir. */
export async function huzExchange(server: number, itemId: number): Promise<HuzExchange | null> {
  const res = await fetch(`https://huzounet.fr/api/market/catalogue?server=${server}&item=${itemId}`, {
    headers: { 'user-agent': 'dofus-kamas (outil perso)', accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Huzounet a répondu ${res.status}`);
  return parseExchange(await res.json());
}

/**
 * Type d'objet → HDV, d'après la liste des types de Huzounet : relue au plus une fois par jour,
 * 10 min entre deux tentatives après une erreur ; en cas d'échec, la dernière liste lue sert.
 */
let typesTry = 0;
export async function huzCategories(): Promise<Record<string, HdvCategory>> {
  const cached = getSetting<{ at: string; map: Record<string, HdvCategory> } | null>('huzTypes', null);
  const fresh = cached && Date.now() - new Date(cached.at).getTime() < 86_400_000;
  if (fresh || Date.now() - typesTry < 10 * 60_000) return cached?.map ?? {};
  typesTry = Date.now();
  try {
    const res = await fetch('https://huzounet.fr/api/market/types', { headers: HEADERS, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Huzounet a répondu ${res.status}`);
    const map = categoriesFromTypes(await res.json());
    if (!Object.keys(map).length) throw new Error('liste des types vide');
    setSetting('huzTypes', { at: new Date().toISOString(), map });
    return map;
  } catch {
    return cached?.map ?? {};
  }
}
