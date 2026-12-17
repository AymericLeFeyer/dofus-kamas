// En vente : ce qui est à l'HDV (lots, prix, date). On coche des lignes (Maj + clic pour une plage) pour les passer
// à « vendu » (elles vont dans l'historique des ventes), changer leur prix ou les retirer.
import { useMemo, useRef, useState } from 'react';
import { CheckCheck, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Empty, PageHeader, Panel, cx, fmt } from 'vibe-design';
import { api } from '@/lib/api';
import { useListings, useMeta, useRefresh } from '@/lib/queries';
import { ItemIcon, Modal, NumInput, Td, Th } from '@/components/ui';
import { HdvTabs, ProfitTd, SellModal, countByCategory, fromLocalInput, toLocalInput, useTab } from '@/components/Hdv';
import { dateFr, daysSince, kamas } from '@/lib/format';
import { listingProfit, listingTotal } from '@shared/hdv.ts';
import type { Listing } from '@shared/types.ts';

export function OnSale() {
  const data = useListings('open');
  const tax = useMeta().data?.settings.hdvTax ?? 0.02;
  const refresh = useRefresh();
  const [tab, setTab] = useTab('envente:hdv');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Set<number>>(new Set());
  const last = useRef<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [partial, setPartial] = useState<Listing | null>(null);
  const [bulkPrice, setBulkPrice] = useState<number | null>(null);
  const [bulkCost, setBulkCost] = useState<number | null>(null);
  const [soldAt, setSoldAt] = useState(() => toLocalInput(new Date().toISOString()));
  const d = data.data;

  const rows = useMemo(() => {
    if (!d) return [];
    const nq = q.trim().toLowerCase();
    return d.listings.filter((l) => {
      const it = d.items[l.itemId];
      return (tab === 'all' || it?.category === tab) && (!nq || (it?.name ?? '').toLowerCase().includes(nq));
    });
  }, [d, tab, q]);
  const picked = rows.filter((l) => sel.has(l.id));

  /** Case d'une ligne ; Maj + clic coche (ou décoche) toutes les lignes entre la dernière cliquée et celle-ci. */
  const toggle = (i: number, shift: boolean) => {
    const on = !sel.has(rows[i]!.id);
    const next = new Set(sel);
    const [a, b] = shift && last.current != null ? [Math.min(last.current, i), Math.max(last.current, i)] : [i, i];
    for (let k = a; k <= b; k++) { const r = rows[k]; if (r) { if (on) next.add(r.id); else next.delete(r.id); } }
    last.current = i;
    setSel(next);
  };
  const allOn = rows.length > 0 && rows.every((l) => sel.has(l.id));

  const update = async (ids: number[], patch: Record<string, unknown>, msg?: string) => {
    try { await api('/api/listings', 'PUT', { ids, ...patch }); if (msg) toast.success(msg); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
  const markSold = async () => {
    const ids = picked.map((l) => l.id);
    await update(ids, { soldAt: fromLocalInput(soldAt) }, `${ids.length} ligne${ids.length > 1 ? 's' : ''} passée${ids.length > 1 ? 's' : ''} à vendu`);
    setSel(new Set());
  };
  const remove = async () => {
    if (!confirm(`Retirer ${picked.length} ligne${picked.length > 1 ? 's' : ''} de la vente sans les compter comme vendues ?`)) return;
    try { await api('/api/listings/delete', 'POST', { ids: picked.map((l) => l.id) }); setSel(new Set()); refresh(); } catch (e) { toast.error((e as Error).message); }
  };

  const total = rows.reduce((a, l) => a + listingTotal(l), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="En vente" kicker="Hôtel des ventes" right={<>
        <label className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher…" className="!py-1.5 !pl-8 text-sm" />
        </label>
        <button type="button" className="btn btn-primary !py-1.5" onClick={() => setAdding(true)}><Plus size={13} />Mettre en vente</button>
      </>} />
      <HdvTabs value={tab} onChange={(t) => { setTab(t); setSel(new Set()); last.current = null; }} counts={countByCategory(d?.listings ?? [], (l) => d!.items[l.itemId]?.category ?? 'ressources')} />

      {picked.length > 0 && (
        <Panel className="sticky top-2 z-10 !py-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
            <span><b className="text-text">{picked.length}</b> ligne{picked.length > 1 ? 's' : ''} · {fmt(picked.reduce((a, l) => a + l.count, 0))} lots · {kamas(picked.reduce((a, l) => a + listingTotal(l), 0))}</span>
            <span className="flex items-center gap-1.5">
              <input type="datetime-local" value={soldAt} onChange={(e) => e.target.value && setSoldAt(e.target.value)} className="!w-auto !py-1 text-[12px]" title="Date de la vente" />
              <button type="button" className="btn btn-primary !py-1" onClick={markSold}><CheckCheck size={13} />Vendu</button>
            </span>
            <span className="flex items-center gap-1.5">
              <NumInput value={bulkPrice} min={1} placeholder="prix du lot" className="!w-32" onCommit={(v) => setBulkPrice(v == null ? null : Math.round(v))} />
              <button type="button" className="btn !py-1" disabled={!bulkPrice} onClick={() => { update(picked.map((l) => l.id), { price: bulkPrice }, 'Prix changé'); setBulkPrice(null); }}>Changer le prix</button>
            </span>
            <span className="flex items-center gap-1.5">
              <NumInput value={bulkCost} placeholder="coût d'un lot" className="!w-32" onCommit={(v) => setBulkCost(v == null ? null : Math.round(v))} />
              <button type="button" className="btn !py-1" disabled={bulkCost == null} onClick={() => { update(picked.map((l) => l.id), { cost: bulkCost }, 'Coût renseigné'); setBulkCost(null); }}>Coût engagé</button>
            </span>
            <button type="button" className="btn !py-1 hover:!text-bad" onClick={remove}><Trash2 size={13} />Retirer</button>
            <button type="button" className="ml-auto text-faint hover:text-text" onClick={() => setSel(new Set())} title="Tout décocher"><X size={14} /></button>
          </div>
        </Panel>
      )}

      {d && !rows.length ? <Empty>{d.listings.length ? 'Rien en vente dans cet HDV.' : 'Rien en vente. Le bouton « Mettre en vente » (ou l’étiquette sur une ressource) ajoute des lots.'}</Empty> : rows.length > 0 && (
        <Panel className="!px-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-line">
                <tr>
                  <Th className="w-8 pl-4"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(rows.map((l) => l.id)))} title="Tout cocher" /></Th>
                  <Th className="!text-left">Objet</Th>
                  <Th>Lot</Th>
                  <Th>Lots</Th>
                  <Th>Prix du lot</Th>
                  <Th title="Prix du lot ÷ taille du lot, comparé au prix du Marché">Prix unitaire</Th>
                  <Th>Total</Th>
                  <Th title="Montant engagé pour obtenir un lot (craft, achat…) : sert au bénéfice dans l'historique des ventes">Coût / lot</Th>
                  <Th title={`Total − taxe de mise en vente (${fmt(tax * 100)} %) − coût engagé`}>Bénéfice</Th>
                  <Th>Mis en vente</Th>
                  <Th className="pr-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {rows.map((l, i) => {
                  const it = d!.items[l.itemId];
                  const unit = l.price / l.lot;
                  const market = d!.prices[l.itemId]?.price ?? null;
                  const gap = market ? (unit - market) / market : null;
                  const age = daysSince(l.listedAt);
                  return (
                    <tr key={l.id} className={cx('hover:bg-hud/[0.03]', sel.has(l.id) && 'bg-hud/[0.06]')}>
                      <Td className="pl-4"><input type="checkbox" checked={sel.has(l.id)} onChange={() => {}} onClick={(e) => toggle(i, e.shiftKey)} /></Td>
                      <Td className="!text-left">
                        <span className="flex select-none items-center gap-2 font-sans" onClick={(e) => toggle(i, e.shiftKey)}>
                          <ItemIcon src={it?.img ?? ''} size={24} /><span className="max-w-56 truncate text-text">{it?.name ?? l.itemId}</span>
                        </span>
                      </Td>
                      <Td className="text-muted">× {fmt(l.lot)}</Td>
                      <Td>{fmt(l.count)}</Td>
                      <Td className="w-32"><NumInput value={l.price} min={1} onCommit={(v) => v && update([l.id], { price: Math.round(v) })} /></Td>
                      <Td title={market != null ? `Marché : ${kamas(market)}` : 'Pas de prix au Marché'}>
                        {kamas(unit)}{gap != null && <span className={cx('ml-1.5 text-[11px]', gap > 0 ? 'text-warn' : 'text-good')}>{gap >= 0 ? '+' : ''}{fmt(gap * 100)} %</span>}
                      </Td>
                      <Td className="font-semibold">{kamas(listingTotal(l))}</Td>
                      <Td className="w-32"><NumInput value={l.cost} placeholder="—" onCommit={(v) => v !== l.cost && update([l.id], { cost: v == null ? null : Math.round(v) })} /></Td>
                      <ProfitTd l={l} tax={tax} />
                      <Td className={cx(age > 7 && 'text-warn')} title={new Date(l.listedAt).toLocaleString('fr-FR')}>{dateFr(l.listedAt)} <span className="text-[11px] text-faint">· {fmt(Math.floor(age))} j</span></Td>
                      <Td className="pr-4"><button type="button" className="btn !px-2 !py-0.5 text-[12px]" onClick={() => setPartial(l)} title="Une partie des lots s'est vendue">Vendre…</button></Td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-line"><tr><Td className="pl-4" /><Td className="!text-left font-sans text-muted">{rows.length} ligne{rows.length > 1 ? 's' : ''}</Td><Td /><Td>{fmt(rows.reduce((a, l) => a + l.count, 0))}</Td><Td /><Td /><Td className="font-semibold">{kamas(total)}</Td><Td /><Td className="font-semibold">{kamas(rows.reduce((a, l) => a + listingProfit(l, tax), 0))}</Td><Td /><Td className="pr-4" /></tr></tfoot>
            </table>
          </div>
        </Panel>
      )}
      <p className="text-[12px] text-faint">Coche une ligne puis Maj + clic sur une autre pour prendre toutes celles entre les deux. « Vendre… » passe une partie des lots d’une ligne à vendu.</p>
      {adding && <SellModal onClose={() => setAdding(false)} />}
      {partial && <PartialSale l={partial} name={d?.items[partial.itemId]?.name ?? ''} img={d?.items[partial.itemId]?.img} onClose={() => setPartial(null)} />}
    </div>
  );
}

/** Une partie des lots d'une ligne s'est vendue : combien, et quand. */
function PartialSale({ l, name, img, onClose }: { l: Listing; name: string; img?: string; onClose: () => void }) {
  const refresh = useRefresh();
  const [count, setCount] = useState<number | null>(l.count);
  const [at, setAt] = useState(() => toLocalInput(new Date().toISOString()));
  const submit = async () => {
    if (!count) return;
    try { await api(`/api/listings/${l.id}/sell`, 'POST', { count, soldAt: fromLocalInput(at) }); toast.success(`${count} lot${count > 1 ? 's' : ''} vendu${count > 1 ? 's' : ''}`); refresh(); onClose(); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Modal title={`Vendu · ${name}`} icon={img} onClose={onClose}>
      <div className="flex flex-wrap items-end gap-4 text-[13px]">
        <label className="flex flex-col gap-1"><span className="label">Lots vendus (sur {fmt(l.count)} de × {fmt(l.lot)})</span>
          <NumInput value={count} min={1} className="!w-28" onCommit={(v) => setCount(v == null ? null : Math.min(l.count, Math.round(v)))} /></label>
        <label className="flex flex-col gap-1"><span className="label">Vendus le</span>
          <input type="datetime-local" value={at} onChange={(e) => e.target.value && setAt(e.target.value)} className="!py-1 text-[13px]" /></label>
        <span className="text-muted">{count ? kamas(count * l.price) : '—'}</span>
      </div>
      <div className="mt-4 flex justify-end"><button type="button" className="btn btn-primary" disabled={!count} onClick={submit}><CheckCheck size={13} />Vendu</button></div>
    </Modal>
  );
}
