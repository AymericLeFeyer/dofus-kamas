// Hôtel des ventes : mise en vente d'un objet (par lots), onglets des HDV, dates.
import { useEffect, useState } from 'react';
import { Plus, Search, Tag, X } from 'lucide-react';
import { toast } from 'sonner';
import { Segmented, cx } from 'vibe-design';
import { api } from '@/lib/api';
import { usePrices, useRefresh } from '@/lib/queries';
import { ItemIcon, Modal, NumInput, Td } from '@/components/ui';
import { kamas, kamasN } from '@/lib/format';
import { HDV_CATEGORIES, LOTS, listingProfit } from '@shared/hdv.ts';
import type { HdvCategory, Item, Listing } from '@shared/types.ts';

type Tab = HdvCategory | 'all';

/** Onglets Tout / Ressources / Consommables / Équipements / Animaux, avec le nombre de lignes de chacun. */
export function HdvTabs({ value, onChange, counts }: { value: Tab; onChange: (v: Tab) => void; counts: Record<Tab, number> }) {
  return (
    <Segmented label="Hôtel des ventes" size="md" value={value} onChange={onChange}
      options={[{ value: 'all' as Tab, label: `Tout (${counts.all})` }, ...HDV_CATEGORIES.map((c) => ({ value: c.value as Tab, label: `${c.label} (${counts[c.value]})` }))]} />
  );
}

export function countByCategory<T>(rows: T[], cat: (r: T) => HdvCategory): Record<Tab, number> {
  const out: Record<Tab, number> = { all: rows.length, ressources: 0, consommables: 0, equipements: 0, animaux: 0 };
  for (const r of rows) out[cat(r)]++;
  return out;
}

/** Onglet HDV gardé d'une visite à l'autre, par page. */
export function useTab(key: string): [Tab, (t: Tab) => void] {
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem(key) as Tab) || 'all');
  return [tab, (t) => { setTab(t); localStorage.setItem(key, t); }];
}

/** Valeur d'un champ datetime-local (heure locale) ↔ instant ISO. */
export const toLocalInput = (iso: string) => {
  const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
export const fromLocalInput = (v: string) => new Date(v).toISOString();

/** Prix suggéré pour un lot, quand le Marché n'en a pas (ex. prix d'un familier au niveau 100). */
export interface SellHint { label: string; price: number }

/** Bouton « mettre en vente » d'un objet : petite étiquette, ou bouton avec texte si `label` est donné. */
export function SellButton({ item, className, lot, hint, label }: {
  item: Pick<Item, 'id' | 'name' | 'img'>; className?: string; lot?: number; hint?: SellHint | null; label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {label
        ? <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} className={cx('btn', className)}><Tag size={12} />{label}</button>
        : <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} title="Mettre en vente"
            className={cx('shrink-0 rounded p-1 text-faint hover:bg-hud/10 hover:text-hud', className)}><Tag size={12} /></button>}
      {open && <SellModal item={item} lot={lot} hint={hint} onClose={() => setOpen(false)} />}
    </>
  );
}

interface Line { lot: number; count: number | null; price: number | null }

/**
 * Mise en vente : plusieurs lignes (lot, nombre de lots, prix du lot), ex. 14 lots de 100 + 3 lots de 1000.
 * Sans objet donné, on le cherche d'abord.
 */
export function SellModal({ item: given, lot = 100, hint, onClose }: { item?: Pick<Item, 'id' | 'name' | 'img'>; lot?: number; hint?: SellHint | null; onClose: () => void }) {
  const refresh = useRefresh();
  const prices = usePrices();
  const [item, setItem] = useState(given ?? null);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Item[]>([]);
  const [lines, setLines] = useState<Line[]>([{ lot, count: 1, price: null }]);
  const [at, setAt] = useState(() => toLocalInput(new Date().toISOString()));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (item || q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => { api<Item[]>(`/api/items/search?q=${encodeURIComponent(q.trim())}`).then(setRes).catch(() => setRes([])); }, 300);
    return () => clearTimeout(t);
  }, [q, item]);
  const unit = item ? prices.data?.find((p) => p.id === item.id)?.price ?? null : null;
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const ready = lines.filter((l) => l.count && l.price);
  const total = ready.reduce((a, l) => a + l.count! * l.price!, 0);
  const submit = async () => {
    if (!item || !ready.length) return;
    setBusy(true);
    try {
      await api('/api/listings', 'POST', { itemId: item.id, listedAt: fromLocalInput(at), lines: ready.map((l) => ({ lot: l.lot, count: l.count, price: l.price })) });
      toast.success(`${item.name} mis en vente : ${ready.reduce((a, l) => a + l.count!, 0)} lots`);
      refresh(); onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal title={item ? `Mettre en vente · ${item.name}` : 'Mettre en vente'} icon={item?.img} onClose={onClose}>
      {!item ? (
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-[15px] -translate-y-1/2 text-faint" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher l’objet…" className="!py-1.5 !pl-8 text-sm" />
          {res.length > 0 && (
            <ul className="mt-1 max-h-72 overflow-auto p-1">
              {res.map((i) => (
                <li key={i.id}><button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-hud/10" onClick={() => setItem(i)}>
                  <ItemIcon src={i.img} size={24} /><span className="truncate">{i.name}</span><span className="ml-auto text-[11px] text-faint">{i.typeName}</span>
                </button></li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <table className="w-full text-[13px]">
            <thead><tr className="label text-left"><th className="pb-1 font-normal">Lot</th><th className="pb-1 font-normal">Nombre de lots</th><th className="pb-1 font-normal">Prix du lot</th><th className="pb-1 text-right font-normal">Total</th><th /></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="py-1 pr-2">
                    <select value={l.lot} onChange={(e) => set(i, { lot: Number(e.target.value) })} className="!w-20 !py-1">
                      {LOTS.map((x) => <option key={x} value={x}>× {x}</option>)}
                    </select>
                  </td>
                  <td className="py-1 pr-2"><NumInput value={l.count} min={1} className="!w-24" onCommit={(v) => set(i, { count: v == null ? null : Math.round(v) })} /></td>
                  <td className="py-1 pr-2"><NumInput value={l.price} min={1} className="!w-32" placeholder={unit != null ? `marché : ${kamasN(unit * l.lot)}` : hint ? `${hint.label} : ${kamasN(hint.price * l.lot)}` : '—'}
                    onCommit={(v) => set(i, { price: v == null ? null : Math.round(v) })} /></td>
                  <td className="num py-1 text-right text-muted">{l.count && l.price ? kamas(l.count * l.price) : '—'}</td>
                  <td className="py-1 pl-2 text-right">{lines.length > 1 && <button type="button" className="text-faint hover:text-bad" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} title="Retirer la ligne"><X size={13} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn !py-1 text-[12px]" onClick={() => setLines((ls) => [...ls, { lot: ls[ls.length - 1]?.lot === 100 ? 1000 : 100, count: 1, price: null }])}><Plus size={12} />Autre lot</button>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1"><span className="label">Mis en vente le</span>
              <input type="datetime-local" value={at} onChange={(e) => e.target.value && setAt(e.target.value)} className="!py-1 text-[13px]" /></label>
            <div className="ml-auto text-right text-[13px] text-muted">{unit != null && <div>Marché : {kamas(unit)} l’unité</div>}
              <div>Total : <b className="text-text">{kamas(total)}</b></div></div>
          </div>
          <div className="flex justify-end gap-2">
            {!given && <button type="button" className="btn" onClick={() => setItem(null)}>Changer d’objet</button>}
            <button type="button" className="btn btn-primary" disabled={busy || !ready.length} onClick={submit}><Tag size={13} />Mettre en vente</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Bénéfice d'une ligne (net de taxe, moins le coût engagé) ; grisé tant que le coût n'est pas renseigné. */
export function ProfitTd({ l, tax }: { l: Listing; tax: number }) {
  const p = listingProfit(l, tax);
  return (
    <Td className={cx(l.cost == null ? 'text-faint' : p < 0 ? 'text-bad' : 'text-good')}
      title={l.cost == null ? 'Coût non renseigné : seulement le total moins la taxe' : `${kamas(p / l.count)} par lot`}>{kamas(p)}</Td>
  );
}
