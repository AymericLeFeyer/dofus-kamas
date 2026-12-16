// Équipements : recherche DofusDB, détail (recette, prix des ressources, brisages) et saisie d'un brisage.
import { useEffect, useState } from 'react';
import { Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, cx, fmt } from 'vibe-design';
import { craftCost, evalGear, type GearEval } from '@shared/gear.ts';
import type { Break, Gear, GearData, Item, Settings } from '@shared/types.ts';
import { api } from '@/lib/api';
import { useRefresh } from '@/lib/queries';
import { dateFr, dateTimeFr, kamas, kamasN } from '@/lib/format';
import { ItemIcon, NumInput, Th, Td } from './ui';
import { HuzAllButton, HuzButton, priceOrigin } from './Huz';

export const evalAll = (d: GearData, s: Settings): Map<number, GearEval> =>
  new Map(d.gear.map((g) => [g.itemId, evalGear(g, d.prices, d.breaks, { tax: s.hdvTax, marketShare: s.marketShare })]));

/** Enregistre un prix HDV ou des ventes 30 j (un relevé par objet et par jour). */
export function useSavePrice() {
  const refresh = useRefresh();
  return async (itemId: number, patch: { price?: number | null; sales30?: number | null }) => {
    try { await api(`/api/prices/${itemId}`, 'PUT', patch); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
}

export function useSaveGear() {
  const refresh = useRefresh();
  return async (itemId: number, patch: Partial<Pick<Gear, 'craftManual' | 'fmCost' | 'fmPrice' | 'note'>>) => {
    try { await api(`/api/gear/${itemId}`, 'PUT', patch); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
}

/** Ajoute un équipement depuis DofusDB (avec sa recette). */
export function GearSearch({ onAdded }: { onAdded?: (id: number) => void }) {
  const refresh = useRefresh();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => { api<Item[]>(`/api/gear/search?q=${encodeURIComponent(q.trim())}`).then(setRes).catch(() => setRes([])); }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const add = async (i: Item) => {
    setBusy(true);
    try { await api('/api/gear', 'POST', { itemId: i.id }); toast.success(`${i.name} ajouté`); setQ(''); refresh(); onAdded?.(i.id); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="relative">
      <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ajouter un équipement (DofusDB)…" disabled={busy} className="!w-72 !py-1.5 !pl-8 text-sm" />
      {res.length > 0 && (
        <ul className="panel absolute right-0 z-20 mt-1 max-h-80 w-80 overflow-auto !bg-panel p-1">
          {res.map((i) => (
            <li key={i.id}>
              <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-hud/10" onClick={() => add(i)}>
                <ItemIcon src={i.img} size={24} /><span className="min-w-0 truncate">{i.name}</span>
                <span className="ml-auto shrink-0 text-[11px] text-faint">{i.typeName} · {i.level}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Nom d'un équipement avec son icône. */
export function GearName({ item }: { item?: Item }) {
  if (!item) return <span className="text-faint">?</span>;
  return (
    <span className="flex items-center gap-2 font-sans">
      <ItemIcon src={item.img} />
      <span className="min-w-0">
        <span className="block max-w-60 truncate text-text">{item.name}</span>
        <span className="block text-[11px] text-faint">{item.typeName} · niv. {item.level}</span>
      </span>
    </span>
  );
}

/** Coût du craft, avec le détail des ressources manquantes. */
export function CraftCell({ e }: { e: GearEval }) {
  if (e.craft.cost != null) return <span title={e.craft.manual ? 'Coût saisi à la main' : 'Somme des ressources au prix HDV'}>{kamas(e.craft.cost)}{e.craft.manual && <span className="ml-1 text-faint">✎</span>}</span>;
  if (e.craft.missing) return <span className="text-warn" title={`${e.craft.missing} ressource(s) sans prix HDV : ${kamas(e.craft.partial)} connus`}>{e.craft.missing} prix ?</span>;
  return <span className="text-faint" title="Pas de recette">—</span>;
}

/** Détail d'un équipement : prix HDV, recette (prix des ressources modifiables), brisages notés. */
export function GearDetail({ g, d, e, onClose }: { g: Gear; d: GearData; e: GearEval; onClose: () => void }) {
  const refresh = useRefresh();
  const savePrice = useSavePrice();
  const saveGear = useSaveGear();
  const [breaking, setBreaking] = useState(false);
  const item = d.items[g.itemId];
  const craft = craftCost({ ...g, craftManual: null }, d.prices);

  const reload = async () => { try { await api(`/api/gear/${g.itemId}/recipe`, 'POST'); toast.success('Recette rechargée'); refresh(); } catch (err) { toast.error((err as Error).message); } };
  const remove = async () => {
    if (!confirm(`Ne plus suivre ${item?.name ?? 'cet équipement'} ? Ses brisages notés seront supprimés.`)) return;
    await api(`/api/gear/${g.itemId}`, 'DELETE'); onClose(); refresh();
  };
  const delBreak = async (b: Break) => { if (confirm('Supprimer ce brisage ?')) { await api(`/api/breaks/${b.id}`, 'DELETE'); refresh(); } };

  return (
    <Panel title={item?.name ?? 'Équipement'} right={<div className="flex items-center gap-1.5">
      <HuzAllButton ids={[g.itemId, ...(g.ingredients ?? []).map((i) => i.itemId)]} label="Prix" />
      <button type="button" className="btn btn-primary !py-1" onClick={() => setBreaking(true)}><Plus size={13} />Noter un brisage</button>
      <button type="button" className="btn !px-2 !py-1" onClick={reload} title="Recharger la recette depuis DofusDB"><RefreshCw size={13} /></button>
      <button type="button" className="btn !px-2 !py-1 text-bad hover:!text-bad" onClick={remove} title="Ne plus suivre"><Trash2 size={13} /></button>
      <button type="button" className="btn !px-2 !py-1" onClick={onClose} title="Fermer"><X size={14} /></button>
    </div>}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Prix HDV (achat)"><span className="flex items-center gap-0.5"><NumInput value={e.buy} placeholder="—" className="!w-28" title={priceOrigin(d.prices[g.itemId])} onCommit={(v) => savePrice(g.itemId, { price: v })} /><HuzButton itemId={g.itemId} price={d.prices[g.itemId]} /></span></Field>
            <Field label="Ventes 30 j"><NumInput value={e.sales30} placeholder="—" className="!w-24" onCommit={(v) => savePrice(g.itemId, { sales30: v == null ? null : Math.round(v) })} /></Field>
            <Field label="Coût du craft forcé"><NumInput value={g.craftManual} placeholder={craft.cost != null ? `calculé : ${kamasN(craft.cost)}` : 'à saisir'} className="!w-36" onCommit={(v) => saveGear(g.itemId, { craftManual: v == null ? null : Math.round(v) })} title="Vide : coût calculé avec les prix HDV des ressources. Rempli : ta valeur remplace le calcul (ressources en stock, prix manquant…)" /></Field>
          </div>
          {g.ingredients?.length ? (
            <div>
              <div className="label mb-1">Recette{g.job ? ` · ${g.job}` : ''}</div>
              <table className="w-full border-collapse">
                <thead className="border-b border-line"><tr><Th className="!text-left">Ressource</Th><Th>Qté</Th><Th>Prix HDV</Th><Th>Total</Th></tr></thead>
                <tbody className="divide-y divide-line-soft">
                  {g.ingredients.map((i) => {
                    const it = d.items[i.itemId]; const p = d.prices[i.itemId];
                    return (
                      <tr key={i.itemId}>
                        <Td className="!text-left"><span className="flex items-center gap-2 font-sans"><ItemIcon src={it?.img ?? ''} size={22} /><span className="truncate">{it?.name ?? i.itemId}</span></span></Td>
                        <Td>{i.qty}</Td>
                        <Td className="w-32"><span className="flex items-center gap-0.5"><NumInput value={p?.price} placeholder="—" onCommit={(v) => savePrice(i.itemId, { price: v })} title={priceOrigin(p)} /><HuzButton itemId={i.itemId} price={p} /></span></Td>
                        <Td>{p?.price != null ? kamas(p.price * i.qty) : <span className="text-warn">?</span>}</Td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t border-line"><tr><Td className="!text-left font-sans text-muted">Craft</Td><Td /><Td /><Td className="font-semibold">{craft.cost != null ? kamas(craft.cost) : `${kamas(craft.partial)} + ?`}</Td></tr></tfoot>
              </table>
            </div>
          ) : <p className="text-sm text-muted">Pas de recette dans DofusDB : saisis un coût de craft si tu en as un, sinon seul le prix d'achat compte.</p>}
        </div>

        <div>
          <div className="label mb-1">Brisages notés</div>
          {!e.breaks.length ? <p className="text-sm text-muted">Aucun : quand tu le brises, note le coefficient et la valeur des runes estimée par le briseur.</p> : (
            <table className="w-full border-collapse">
              <thead className="border-b border-line"><tr><Th className="!text-left">Date</Th><Th>Coef.</Th><Th>Qté</Th><Th title="Valeur des runes par objet">Runes</Th><Th title="Coût de revient d'un objet ce jour-là">Coût</Th><Th>Gain / objet</Th><Th /></tr></thead>
              <tbody className="divide-y divide-line-soft">
                {e.breaks.map((b) => {
                  const gain = b.cost != null ? b.runes - b.cost : null;
                  return (
                    <tr key={b.id} title={b.note || undefined}>
                      <Td className="!text-left text-hud">{dateFr(b.at)}</Td>
                      <Td>{fmt(b.coef)} %</Td>
                      <Td>{b.qty}</Td>
                      <Td>{kamas(b.runes)}</Td>
                      <Td className="text-muted">{b.cost != null ? kamas(b.cost) : '—'}</Td>
                      <Td className={cx('font-semibold', gain == null ? '' : gain >= 0 ? 'text-good' : 'text-bad')}>{gain != null ? `${gain >= 0 ? '+' : ''}${kamas(gain)}` : '—'}</Td>
                      <Td className="w-6"><button type="button" className="text-faint hover:text-bad" onClick={() => delBreak(b)} title="Supprimer"><Trash2 size={12} /></button></Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {e.runesAt100 != null && (
            <p className="mt-2 text-[12px] text-muted">
              Runes à 100 % : <b className="text-text">{kamas(e.runesAt100)}</b>
              {e.breakeven != null && <> · rentable à partir de <b className="text-text">{fmt(e.breakeven)} %</b> de coefficient (coût {kamas(e.cost)})</>}
            </p>
          )}
        </div>
      </div>
      {breaking && <BreakModal itemId={g.itemId} name={item?.name ?? ''} cost={e.cost} lastCoef={e.last?.coef ?? null} runesAt100={e.runesAt100} onClose={() => setBreaking(false)} />}
    </Panel>
  );
}

const toLocalInput = (iso: string) => { const t = new Date(iso); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 16); };

/** Saisie d'un brisage : coefficient affiché par le briseur, valeur des runes par objet, nombre d'objets. */
export function BreakModal({ itemId, name, cost, lastCoef, runesAt100, onClose }: {
  itemId: number; name: string; cost: number | null; lastCoef: number | null; runesAt100: number | null; onClose: () => void;
}) {
  const refresh = useRefresh();
  const [at, setAt] = useState(toLocalInput(new Date().toISOString()));
  const [coef, setCoef] = useState<number | null>(lastCoef);
  const [runes, setRunes] = useState<number | null>(null);
  const [qty, setQty] = useState<number | null>(1);
  const [c, setC] = useState<number | null>(cost != null ? Math.round(cost) : null);
  const [note, setNote] = useState('');
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const guess = runesAt100 != null && coef ? (runesAt100 * coef) / 100 : null;
  const save = async () => {
    if (!coef || runes == null) { toast.error('Coefficient et valeur des runes requis'); return; }
    try {
      await api('/api/breaks', 'POST', { itemId, at: new Date(at).toISOString(), coef, runes: Math.round(runes), qty: Math.max(1, Math.round(qty ?? 1)), cost: c, note });
      toast.success('Brisage noté'); refresh(); onClose();
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="panel w-full max-w-lg !bg-panel p-5" role="dialog" aria-modal="true" aria-label="Noter un brisage">
        <div className="mb-4 flex items-center gap-2">
          <h2 className="text-base font-semibold">Brisage · {name}</h2>
          <button type="button" className="btn ml-auto !px-2 !py-1" onClick={onClose} title="Fermer (Échap)"><X size={14} /></button>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          <Field label="Date" className="col-span-2 sm:col-span-1"><input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="!py-1 text-[13px]" /></Field>
          <Field label="Coefficient (%)"><NumInput value={coef} placeholder="ex. 850" onCommit={setCoef} /></Field>
          <Field label="Objets brisés"><NumInput value={qty} min={1} onCommit={setQty} /></Field>
          <Field label="Runes par objet"><NumInput value={runes} placeholder={guess != null ? `≈ ${fmt(guess)}` : 'kamas'} onCommit={setRunes} title="Valeur estimée des runes d'un objet" /></Field>
          <Field label="Coût d'un objet"><NumInput value={c} placeholder="—" onCommit={setC} title="Prix payé (achat ou craft) : prérempli avec le coût de revient actuel" /></Field>
          <Field label="Note" className="col-span-2 sm:col-span-3"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Focus, jets…" className="!py-1 text-[13px]" /></Field>
        </div>
        {runes != null && c != null && (
          <p className={cx('mt-3 text-sm', runes >= c ? 'text-good' : 'text-bad')}>
            {runes >= c ? 'Gain' : 'Perte'} de {kamas(Math.abs(runes - c))} par objet{(qty ?? 1) > 1 && `, ${kamas(Math.abs(runes - c) * (qty ?? 1))} au total`}.
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button type="button" className="btn btn-primary" onClick={save}>Enregistrer</button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={cx('flex min-w-0 flex-col gap-1', className)}><span className="label">{label}</span>{children}</label>;
}
