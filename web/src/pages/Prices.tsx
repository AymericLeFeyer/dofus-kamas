// Marché : prix HDV de tout ce qu'on suit (tes relevés et ceux de Huzounet, sur ton serveur), rangés par hôtel des ventes.
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Search } from 'lucide-react';
import { PageHeader, Panel, Segmented, Empty, cx, fmt } from 'vibe-design';
import { usePrices, useRefresh, useMeta } from '@/lib/queries';
import { api } from '@/lib/api';
import { NumInput, ItemIcon, Th, Td } from '@/components/ui';
import { HuzAllButton, HuzButton, priceOrigin } from '@/components/Huz';
import { HUZ_SERVERS, type PriceRow } from '@shared/types.ts';
import { HdvTabs, SellButton, countByCategory, useTab } from '@/components/Hdv';

/** Date du prix : l'observation chez Huzounet, sinon la saisie. */
const seen = (p: PriceRow) => p.observedAt ?? p.at;
import { dateFr, daysSince, kamas } from '@/lib/format';

type Filter = 'all' | 'stale' | 'missing';

export function Prices() {
  const prices = usePrices();
  const meta = useMeta();
  const refresh = useRefresh();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [tab, setTab] = useTab('marche:hdv');
  const server = HUZ_SERVERS[meta.data?.settings.huzServer ?? 0] ?? '?';

  const save = async (id: number, patch: { price?: number | null; sales30?: number | null }) => {
    try { await api(`/api/prices/${id}`, 'PUT', patch); refresh(); } catch (e) { toast.error((e as Error).message); }
  };

  const inTab = useMemo(() => (prices.data ?? []).filter((p) => tab === 'all' || p.category === tab), [prices.data, tab]);
  const list = useMemo(() => inTab.filter((p) =>
    (filter === 'all' || (filter === 'missing' ? p.price == null || p.sales30 == null : daysSince(seen(p)) > 7))
    && (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()))), [inTab, filter, q]);
  const stale = inTab.filter((p) => daysSince(seen(p)) > 7).length;

  return (
    <div className="space-y-4">
      <PageHeader title="Marché" kicker={`Hôtel des ventes · ${server}`} right={<>
        <label className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher…" className="!py-1.5 !pl-8 text-sm" />
        </label>
        <Segmented label="Filtre" value={filter} onChange={setFilter} size="md"
          options={[{ value: 'all', label: 'Toutes' }, { value: 'stale', label: `Plus de 7 j (${stale})` }, { value: 'missing', label: 'Incomplètes' }]} />
        <HuzAllButton ids={list.map((p) => p.id)} />
      </>} />
      <HdvTabs value={tab} onChange={setTab} counts={countByCategory(prices.data ?? [], (p) => p.category)} />
      <p className="text-sm text-muted">Tes prix et ceux de Huzounet ({server}), datés et gardés : un prix Huzounet ne remplace le tien que s’il a été observé après. Le classement se recalcule aussitôt. Tab passe au champ suivant.</p>
      {prices.isSuccess && !list.length && <Empty>{prices.data.length ? 'Rien à mettre à jour avec ce filtre.' : 'Les ressources apparaissent ici dès qu’elles ont un drop ou un prix.'}</Empty>}
      {list.length > 0 && (
        <Panel className="!px-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-line">
                <tr>
                  <Th className="pl-4">Objet</Th>
                  <Th className="!text-left">Zones</Th>
                  <Th>Prix unitaire</Th>
                  <Th>Ventes 30 j</Th>
                  <Th title="Volume en kamas échangé par jour">Marché / jour</Th>
                  <Th>Relevé</Th>
                  <Th className="pr-4">Précédent</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {list.map((p) => {
                  const prev = p.history[1];
                  const delta = prev?.price && p.price ? (p.price - prev.price) / prev.price : null;
                  return (
                    <tr key={p.id} className="hover:bg-hud/[0.03]">
                      <Td className="pl-4"><span className="flex items-center gap-2 font-sans"><ItemIcon src={p.img} /><span className="max-w-56 truncate text-text">{p.name}</span><SellButton item={p} /></span></Td>
                      <Td className="max-w-64 truncate !text-left font-sans text-[12px] text-muted">{p.zones.join(', ') || '—'}</Td>
                      <Td className="w-36"><span className="flex items-center gap-0.5"><NumInput value={p.price} placeholder="—" title={priceOrigin(p)} onCommit={(v) => save(p.id, { price: v })} /><HuzButton itemId={p.id} price={p} /></span></Td>
                      <Td className="w-28"><NumInput value={p.sales30} placeholder="—" onCommit={(v) => save(p.id, { sales30: v == null ? null : Math.round(v) })} /></Td>
                      <Td className="text-muted">{p.price != null && p.sales30 != null ? kamas((p.price * p.sales30) / 30) : '—'}</Td>
                      <Td className={cx(daysSince(seen(p)) > 7 && 'text-warn')} title={priceOrigin(p)}>{seen(p) ? <>{dateFr(seen(p)!)}{p.source === 'huzounet' && <span className="ml-1 text-[10px] text-hud/70">H</span>}</> : '—'}</Td>
                      <Td className="pr-4 text-muted">{prev
                        ? <span title={`le ${dateFr(prev.at)} · ventes ${fmt(prev.sales30)}`}>{kamas(prev.price)}{delta != null && <span className={cx('ml-1.5 text-[11px]', delta >= 0 ? 'text-good' : 'text-bad')}>{delta >= 0 ? '+' : ''}{fmt(delta * 100)} %</span>}</span>
                        : '—'}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
