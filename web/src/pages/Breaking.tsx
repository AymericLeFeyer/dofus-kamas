// Brisage : pour chaque équipement suivi, le coût de revient (achat ou craft), les brisages notés,
// le coefficient à partir duquel briser est rentable, et s'il vaut mieux briser ou vendre.
import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader, Panel, Empty, Segmented, cx, fmt } from 'vibe-design';
import { useGear, useMeta } from '@/lib/queries';
import type { GearEval, Verdict } from '@shared/gear.ts';
import { BreakModal, CraftCell, GearDetail, GearName, GearSearch, evalAll } from '@/components/Gear';
import { NumInput, Th, Td } from '@/components/ui';
import { HuzAllButton } from '@/components/Huz';
import { dateFr, kamas } from '@/lib/format';

const VERDICT: Record<Verdict, { label: string; cls: string; tip: string }> = {
  briser: { label: 'Briser', cls: 'border-good/50 text-good', tip: 'Au dernier coefficient noté, les runes valent plus que le coût de revient et que la revente' },
  vendre: { label: 'Vendre', cls: 'border-hud/50 text-hud', tip: 'Revendre le craft à l’HDV rapporte plus que le briser' },
  rien: { label: 'Pas rentable', cls: 'border-bad/40 text-bad', tip: 'Ni le brisage ni la revente ne couvrent le coût' },
};

type Sort = 'gain' | 'seuil' | 'revente' | 'recent' | 'nom';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'gain', label: 'Gain brisage' }, { value: 'seuil', label: 'Rentable dès' }, { value: 'revente', label: 'Gain revente' },
  { value: 'recent', label: 'Dernier brisage' }, { value: 'nom', label: 'Nom' },
];

export function Breaking() {
  const meta = useMeta();
  const gear = useGear();
  const [open, setOpen] = useState<number | null>(null);
  const [breaking, setBreaking] = useState<number | null>(null);
  /** Coefficient du jour saisi dans le tableau, pour estimer un brisage (non enregistré). */
  const [today, setToday] = useState<Record<number, number | null>>({});
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('brisage:sort') as Sort) || 'gain');
  const d = gear.data; const s = meta.data?.settings;
  const evals = useMemo(() => (d && s ? evalAll(d, s) : new Map<number, GearEval>()), [d, s]);
  const rows = useMemo(() => {
    if (!d) return [];
    const name = (id: number) => d.items[id]?.name ?? '';
    // sans valeur, en bas de la liste
    const num = (v: number | null | undefined, asc = false) => (v == null ? Infinity : asc ? v : -v);
    const key = (id: number): number | string => {
      const e = evals.get(id);
      if (sort === 'nom') return name(id);
      if (sort === 'seuil') return num(e?.breakeven, true);
      if (sort === 'revente') return num(e?.sellGain);
      if (sort === 'recent') return e?.last ? -new Date(e.last.at).getTime() : Infinity;
      return num(e?.breakGain);
    };
    return [...d.gear].sort((a, b) => {
      const ka = key(a.itemId); const kb = key(b.itemId);
      return (typeof ka === 'string' ? ka.localeCompare(kb as string, 'fr') : ka - (kb as number)) || name(a.itemId).localeCompare(name(b.itemId), 'fr');
    });
  }, [d, evals, sort]);
  if (!d || !s) return null;

  const sel = d.gear.find((g) => g.itemId === open);
  const br = d.gear.find((g) => g.itemId === breaking);
  return (
    <div className="space-y-4">
      <PageHeader title="Brisage" right={<>
        <Segmented label="Trier par" size="md" value={sort} onChange={(v) => { setSort(v); localStorage.setItem('brisage:sort', v); }} options={SORTS} />
        <HuzAllButton ids={d.gear.flatMap((g) => [g.itemId, ...(g.ingredients ?? []).map((i) => i.itemId)])} />
        <GearSearch onAdded={setOpen} />
      </>} />
      {!d.gear.length ? <Empty>Ajoute un équipement avec la recherche en haut à droite : sa recette vient de DofusDB.</Empty> : (
        <Panel className="!px-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-line">
                <tr>
                  <Th className="pl-4 !text-left">Équipement</Th>
                  <Th title="Prix HDV de l'objet">Prix HDV</Th>
                  <Th title="Somme des ressources au prix HDV">Craft</Th>
                  <Th title="Le moins cher entre acheter à l'HDV et crafter">Coût de revient</Th>
                  <Th title="Dernier brisage noté">Dernier brisage</Th>
                  <Th title="Coefficient à partir duquel briser rapporte plus que le coût de revient (d'après les brisages notés)">Rentable dès</Th>
                  <Th title="Saisis le coefficient affiché aujourd'hui par le briseur pour estimer le gain">Coef. du jour</Th>
                  <Th title="Runes − coût de revient, au dernier coefficient noté (ou au coefficient du jour)">Gain brisage</Th>
                  <Th title={`Prix HDV − taxe (${fmt(s.hdvTax * 100)} %) − craft`}>Gain revente</Th>
                  <Th>Verdict</Th>
                  <Th className="pr-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {rows.map((g) => {
                  const e = evals.get(g.itemId)!;
                  const t = today[g.itemId] ?? null;
                  const est = t && e.runesAt100 != null && e.cost != null ? (e.runesAt100 * t) / 100 - e.cost : null;
                  const gain = est ?? e.breakGain;
                  const v: Verdict | null = est != null ? (est > 0 && est >= (e.sellGain ?? -Infinity) ? 'briser' : (e.sellGain ?? 0) > 0 ? 'vendre' : 'rien') : e.verdict;
                  return (
                    <tr key={g.itemId} onClick={() => setOpen(open === g.itemId ? null : g.itemId)} className={cx('cursor-pointer', open === g.itemId ? 'bg-hud/10' : 'hover:bg-hud/[0.03]')}>
                      <Td className="pl-4 !text-left"><GearName item={d.items[g.itemId]} /></Td>
                      <Td>{e.buy != null ? kamas(e.buy) : <span className="text-faint">—</span>}</Td>
                      <Td><CraftCell e={e} /></Td>
                      <Td>{e.cost != null ? <>{kamas(e.cost)}<span className="ml-1 text-[10px] text-faint">{e.costSource}</span></> : '—'}</Td>
                      <Td>{e.last ? <span title={`${kamas(e.last.runes)} de runes par objet`}>{fmt(e.last.coef)} %<span className="ml-1 text-[11px] text-faint">{dateFr(e.last.at)}</span></span> : <span className="text-faint">—</span>}</Td>
                      <Td className="font-semibold">{e.breakeven != null ? `${fmt(e.breakeven)} %` : '—'}</Td>
                      <Td className="w-24" onClick={(ev) => ev.stopPropagation()}>
                        <NumInput value={t} placeholder="%" disabled={e.runesAt100 == null} title={e.runesAt100 == null ? 'Note un premier brisage pour estimer' : 'Coefficient du briseur aujourd’hui'}
                          onCommit={(x) => setToday((m) => ({ ...m, [g.itemId]: x }))} />
                      </Td>
                      <Td className={cx('font-semibold', gain == null ? '' : gain >= 0 ? 'text-good' : 'text-bad', est != null && 'italic')}>
                        {gain != null ? `${gain >= 0 ? '+' : ''}${kamas(gain)}` : '—'}
                      </Td>
                      <Td className={cx(e.sellGain == null ? '' : e.sellGain >= 0 ? 'text-good' : 'text-bad')}>{e.sellGain != null ? `${e.sellGain >= 0 ? '+' : ''}${kamas(e.sellGain)}` : '—'}</Td>
                      <Td>{v ? <span className={cx('chip', VERDICT[v].cls)} title={VERDICT[v].tip}>{VERDICT[v].label}</span> : <span className="text-faint">—</span>}</Td>
                      <Td className="pr-4" onClick={(ev) => ev.stopPropagation()}>
                        <button type="button" className="btn !px-2 !py-0.5 text-[12px]" onClick={() => setBreaking(g.itemId)} title="Noter un brisage"><Plus size={12} />Brisage</button>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {sel && <GearDetail key={sel.itemId} g={sel} d={d} e={evals.get(sel.itemId)!} onClose={() => setOpen(null)} />}
      {br && <BreakModal itemId={br.itemId} name={d.items[br.itemId]?.name ?? ''} cost={evals.get(br.itemId)!.cost} lastCoef={evals.get(br.itemId)!.last?.coef ?? null}
        runesAt100={evals.get(br.itemId)!.runesAt100} onClose={() => setBreaking(null)} />}
    </div>
  );
}
