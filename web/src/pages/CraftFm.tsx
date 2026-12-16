// Craft + FM + revente : classement des équipements où crafter, forgemager puis revendre rapporte le plus.
import { useMemo, useState } from 'react';
import { PageHeader, Panel, Empty, Segmented, cx, fmt } from 'vibe-design';
import { useGear, useMeta } from '@/lib/queries';
import type { GearEval } from '@shared/gear.ts';
import { CraftCell, GearDetail, GearName, GearSearch, evalAll, useSaveGear, useSavePrice } from '@/components/Gear';
import { NumInput, Th, Td } from '@/components/ui';
import { kamas } from '@/lib/format';

type Sort = 'gain' | 'pct' | 'day';

export function CraftFm() {
  const meta = useMeta();
  const gear = useGear();
  const saveGear = useSaveGear();
  const savePrice = useSavePrice();
  const [open, setOpen] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('fm:sort') as Sort) || 'gain');
  const d = gear.data; const s = meta.data?.settings;
  const evals = useMemo(() => (d && s ? evalAll(d, s) : new Map<number, GearEval>()), [d, s]);

  const rows = useMemo(() => {
    if (!d) return [];
    const key = (id: number) => { const e = evals.get(id); const v = sort === 'pct' ? e?.fmMarginPct : sort === 'day' ? e?.fmPerDay : e?.fmGain; return v ?? -Infinity; };
    // ordre figé pendant la saisie : on trie sur les données reçues, pas sur ce qui est tapé
    return [...d.gear].sort((a, b) => key(b.itemId) - key(a.itemId));
  }, [d, evals, sort]);
  if (!d || !s) return null;
  const sel = d.gear.find((g) => g.itemId === open);
  const best = rows.length ? evals.get(rows[0]!.itemId) : null;
  const ref = best ? (sort === 'pct' ? best.fmMarginPct : sort === 'day' ? best.fmPerDay : best.fmGain) ?? 0 : 0;

  return (
    <div className="space-y-4">
      <PageHeader title="Craft FM Revente" right={<>
        <Segmented label="Trier par" size="md" value={sort} onChange={(v) => { setSort(v); localStorage.setItem('fm:sort', v); }}
          options={[{ value: 'gain', label: 'Gain / objet' }, { value: 'pct', label: 'Marge %' }, { value: 'day', label: 'Gain / jour' }]} />
        <GearSearch onAdded={setOpen} />
      </>} />
      {!d.gear.length ? <Empty>Ajoute un équipement avec la recherche en haut à droite : sa recette vient de DofusDB.</Empty> : (
        <Panel className="!px-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-line">
                <tr>
                  <Th className="pl-4">#</Th>
                  <Th className="!text-left">Équipement</Th>
                  <Th title="Somme des ressources au prix HDV (clique la ligne pour les prix)">Craft</Th>
                  <Th title="Runes, orbes… pour atteindre les jets visés">Coût FM</Th>
                  <Th title="Prix de revente de l'objet forgemagé">Revente FM</Th>
                  <Th title="Prix HDV de l'objet sans FM, pour comparer">Prix HDV brut</Th>
                  <Th title="Ventes 30 j à l'HDV">Ventes 30 j</Th>
                  <Th title={`Revente − taxe (${fmt(s.hdvTax * 100)} %) − craft − FM`}>Gain / objet</Th>
                  <Th>Marge</Th>
                  <Th className="pr-4" title="Gain × ventes par jour × part du marché captable (Réglages)">Gain / jour</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {rows.map((g, i) => {
                  const e = evals.get(g.itemId)!;
                  const main = (sort === 'pct' ? e.fmMarginPct : sort === 'day' ? e.fmPerDay : e.fmGain) ?? null;
                  return (
                    <tr key={g.itemId} onClick={() => setOpen(open === g.itemId ? null : g.itemId)} className={cx('cursor-pointer', open === g.itemId ? 'bg-hud/10' : 'hover:bg-hud/[0.03]')}>
                      <Td className="pl-4 text-muted">{main != null ? i + 1 : ''}</Td>
                      <Td className="!text-left">
                        <GearName item={d.items[g.itemId]} />
                        {main != null && ref > 0 && <span className="mt-1 block h-1 rounded-full bg-hud/15"><span className="block h-1 rounded-full bg-hud" style={{ width: `${Math.max(2, Math.min(100, (main / ref) * 100))}%` }} /></span>}
                      </Td>
                      <Td><CraftCell e={e} /></Td>
                      <Td className="w-28" onClick={(ev) => ev.stopPropagation()}><NumInput value={g.fmCost} placeholder="—" onCommit={(v) => saveGear(g.itemId, { fmCost: v == null ? null : Math.round(v) })} /></Td>
                      <Td className="w-28" onClick={(ev) => ev.stopPropagation()}><NumInput value={g.fmPrice} placeholder="—" onCommit={(v) => saveGear(g.itemId, { fmPrice: v == null ? null : Math.round(v) })} /></Td>
                      <Td className="w-28" onClick={(ev) => ev.stopPropagation()}><NumInput value={e.buy} placeholder="—" onCommit={(v) => savePrice(g.itemId, { price: v })} /></Td>
                      <Td className="w-24" onClick={(ev) => ev.stopPropagation()}><NumInput value={e.sales30} placeholder="—" onCommit={(v) => savePrice(g.itemId, { sales30: v == null ? null : Math.round(v) })} /></Td>
                      <Td className={cx('font-semibold', e.fmGain == null ? '' : e.fmGain >= 0 ? 'text-good' : 'text-bad')}>{e.fmGain != null ? `${e.fmGain >= 0 ? '+' : ''}${kamas(e.fmGain)}` : '—'}</Td>
                      <Td className={cx(e.fmMarginPct == null ? '' : e.fmMarginPct >= 0 ? 'text-good' : 'text-bad')}>{e.fmMarginPct != null ? `${fmt(e.fmMarginPct * 100)} %` : '—'}</Td>
                      <Td className="pr-4 font-semibold text-hud">{e.fmPerDay != null ? kamas(e.fmPerDay) : '—'}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {sel && <GearDetail key={sel.itemId} g={sel} d={d} e={evals.get(sel.itemId)!} onClose={() => setOpen(null)} />}
      <p className="text-[12px] text-faint">
        Gain = prix de revente FM − taxe HDV − craft − coût FM. Le craft vient des prix HDV des ressources (clique une ligne pour les saisir) ;
        Gain / jour suppose que tu vends ta part des ventes 30 j de l’objet. Les équipements sont partagés avec la page Brisage.
      </p>
    </div>
  );
}
