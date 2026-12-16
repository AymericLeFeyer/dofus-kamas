// Prix de l'HDV communautaire de Huzounet (huzounet.fr/market), relevés par ses joueurs.
// Usage perso uniquement, au clic : on ne garde que le prix unitaire et sa date, jamais republiés.
// Les objets ont les mêmes ids que DofusDB ; 50 objets au plus par appel.

const BASE = 'https://huzounet.fr/api/market/prices';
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
