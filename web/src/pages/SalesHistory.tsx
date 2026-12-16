// Historique des ventes : kamas vendus par jour, et pour chaque objet le temps qu'il met à se vendre.
import { useMemo, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Empty, PageHeader, Panel, PeriodPicker, Segmented, Stat, cx, fmt, useTip, useWidth } from 'vibe-design';
import { api } from '@/lib/api';
import { useListings, useRefresh } from '@/lib/queries';
import { ItemIcon, Td, Th } from '@/components/ui';
import { HdvTabs, countByCategory, useTab } from '@/components/Hdv';
import { kamas } from '@/lib/format';
import { dayOf, daysToSell, listingTotal, salesByDay, sellStats } from '@shared/hdv.ts';
import type { Listing } from '@shared/types.ts';

type Measure = 'kamas' | 'lots';
type Sort = 'kamas' | 'lots' | 'delai';

const dayLabel = (d: string, long = false) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' });
const daysTxt = (v: number | null) => (v == null ? '—' : v < 1 ? `${fmt(v * 24)} h` : `${fmt(v, v < 10 ? 1 : 0)} j`);

export function SalesHistory() {
  const data = useListings('sold');
  const refresh = useRefresh();
  const [tab, setTab] = useTab('ventes:hdv');
  const [period, setPeriod] = useState(() => Number(localStorage.getItem('ventes:periode')) || 30);
  const [measure, setMeasure] = useState<Measure>('kamas');
  const [sort, setSort] = useState<Sort>('kamas');
  const d = data.data;

  const today = dayOf(new Date().toISOString());
  const days = useMemo(() => Array.from({ length: period }, (_, i) => dayOf(new Date(Date.now() - (period - 1 - i) * 86_400_000).toISOString())), [period, today]);
  const sold = useMemo(() => (d?.listings ?? []).filter((l) => l.soldAt && dayOf(l.soldAt) >= days[0]! && (tab === 'all' || d!.items[l.itemId]?.category === tab)), [d, days, tab]);
  const byDay = useMemo(() => salesByDay(sold), [sold]);
  const stats = useMemo(() => sellStats(sold), [sold]);
  const allDays = sold.flatMap((l) => Array<number>(l.count).fill(daysToSell(l)!));
  const totalKamas = sold.reduce((a, l) => a + listingTotal(l), 0);
  const totalLots = sold.reduce((a, l) => a + l.count, 0);

  const items = [...stats.entries()].sort(([, a], [, b]) => (sort === 'lots' ? b.lots - a.lots : sort === 'delai' ? (a.avgDays ?? Infinity) - (b.avgDays ?? Infinity) : b.kamas - a.kamas));
  const dayList = [...byDay.entries()].sort(([a], [b]) => b.localeCompare(a));

  const unsell = async (l: Listing) => {
    try { await api('/api/listings', 'PUT', { ids: [l.id], soldAt: null }); toast.success('Remis en vente'); refresh(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Historique des ventes" kicker="Hôtel des ventes" right={<PeriodPicker value={period} onChange={(v) => { setPeriod(v); localStorage.setItem('ventes:periode', String(v)); }} />} />
      <HdvTabs value={tab} onChange={setTab} counts={countByCategory((d?.listings ?? []).filter((l) => l.soldAt && dayOf(l.soldAt) >= days[0]!), (l) => d!.items[l.itemId]?.category ?? 'ressources')} />

      {d && !sold.length ? <Empty>Aucune vente sur cette période. Dans « En vente », coche des lignes puis « Vendu » : elles arrivent ici.</Empty> : d && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Kamas vendus" value={kamas(totalKamas)} sub={`${fmt(totalKamas / period)} par jour en moyenne`} />
            <Stat label="Lots vendus" value={fmt(totalLots)} sub={`${sold.length} ligne${sold.length > 1 ? 's' : ''}`} />
            <Stat label="Délai moyen" value={daysTxt(allDays.length ? allDays.reduce((a, b) => a + b, 0) / allDays.length : null)} sub="de la mise en vente à la vente" />
            <Stat label="Objets différents" value={fmt(stats.size)} />
          </div>

          <Panel>
            <div className="mb-2 flex items-center">
              <span className="label">{measure === 'kamas' ? 'Kamas vendus par jour' : 'Lots vendus par jour'}</span>
              <span className="ml-auto"><Segmented label="Mesure" value={measure} onChange={setMeasure} options={[{ value: 'kamas', label: 'Kamas' }, { value: 'lots', label: 'Lots' }]} /></span>
            </div>
            <DayBars days={days} value={(day) => (measure === 'kamas' ? byDay.get(day)?.kamas : byDay.get(day)?.lots) ?? 0}
              tip={(day) => {
                const e = byDay.get(day);
                return <><div className="font-semibold capitalize">{dayLabel(day, true)}</div>
                  <div className="num">{kamas(e?.kamas ?? 0)} · {fmt(e?.lots ?? 0)} lots</div></>;
              }} format={measure === 'kamas' ? kamas : (v) => fmt(v)} />
          </Panel>

          <Panel className="!px-0">
            <div className="flex items-center px-4 pb-2">
              <span className="label">Par objet : en combien de temps il se vend</span>
              <span className="ml-auto"><Segmented label="Trier par" value={sort} onChange={setSort} options={[{ value: 'kamas', label: 'Kamas' }, { value: 'lots', label: 'Lots' }, { value: 'delai', label: 'Délai' }]} /></span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="border-b border-line"><tr>
                  <Th className="pl-4 !text-left">Objet</Th><Th>Lots vendus</Th><Th>Kamas</Th>
                  <Th title="Délai moyen entre la mise en vente et la vente, par lot">Délai moyen</Th>
                  <Th className="pr-4" title="La moitié des lots se vend plus vite que ça : « en général »">Délai médian</Th>
                </tr></thead>
                <tbody className="divide-y divide-line-soft">
                  {items.map(([id, s]) => {
                    const it = d.items[id];
                    return (
                      <tr key={id} className="hover:bg-hud/[0.03]">
                        <Td className="pl-4 !text-left"><span className="flex items-center gap-2 font-sans"><ItemIcon src={it?.img ?? ''} size={24} /><span className="max-w-64 truncate text-text">{it?.name ?? id}</span></span></Td>
                        <Td>{fmt(s.lots)}</Td>
                        <Td className="font-semibold">{kamas(s.kamas)}</Td>
                        <Td>{daysTxt(s.avgDays)}</Td>
                        <Td className="pr-4 text-hud">{daysTxt(s.medianDays)}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel className="!px-0">
            <div className="label px-4 pb-2">Ventes jour par jour</div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="border-b border-line"><tr>
                  <Th className="pl-4 !text-left">Objet</Th><Th>Lots</Th><Th>Prix du lot</Th><Th>Total</Th><Th>Délai</Th><Th className="pr-4" />
                </tr></thead>
                {dayList.map(([day, e]) => (
                  <tbody key={day} className="divide-y divide-line-soft border-b border-line">
                    <tr className="bg-panel-2/40">
                      <Td className="pl-4 !text-left font-sans font-semibold capitalize text-text">{dayLabel(day, true)}</Td>
                      <Td className="text-muted">{fmt(e.lots)}</Td><Td /><Td className="font-semibold">{kamas(e.kamas)}</Td><Td /><Td className="pr-4" />
                    </tr>
                    {e.rows.map((l) => {
                      const it = d.items[l.itemId];
                      return (
                        <tr key={l.id} className="hover:bg-hud/[0.03]">
                          <Td className="pl-8 !text-left"><span className="flex items-center gap-2 font-sans"><ItemIcon src={it?.img ?? ''} size={20} /><span className="max-w-64 truncate">{it?.name ?? l.itemId}</span></span></Td>
                          <Td className="text-muted">{fmt(l.count)} × {fmt(l.lot)}</Td>
                          <Td>{kamas(l.price)}</Td>
                          <Td>{kamas(listingTotal(l))}</Td>
                          <Td className="text-muted">{daysTxt(daysToSell(l))}</Td>
                          <Td className="pr-4"><button type="button" className="text-faint hover:text-hud" onClick={() => unsell(l)} title="Pas vendu finalement : remettre en vente"><Undo2 size={13} /></button></Td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

/** Barres verticales, une par jour (une seule série, sans légende), infobulle au survol de toute la colonne. */
function DayBars({ days, value, tip, format }: { days: string[]; value: (d: string) => number; tip: (d: string) => React.ReactNode; format: (v: number) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const t = useTip();
  const [hover, setHover] = useState<string | null>(null);
  const H = 180, top = 12, bottom = 22, left = 4;
  const vals = days.map(value);
  const max = Math.max(1, ...vals);
  const step = days.length ? (width - left) / days.length : 0;
  const bar = Math.max(2, Math.min(28, step - 2));
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const every = Math.ceil(days.length / Math.max(1, Math.floor(width / 64)));
  return (
    <div ref={(el) => { ref.current = el; t.box.current = el; }} className="relative" onPointerLeave={() => { t.hide(); setHover(null); }}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Ventes par jour">
          <line x1={left} x2={width} y1={y(max)} y2={y(max)} className="stroke-line-soft" strokeDasharray="2 4" />
          <text x={width} y={y(max) - 3} textAnchor="end" className="fill-faint text-[10px]">{format(max)}</text>
          <line x1={left} x2={width} y1={H - bottom} y2={H - bottom} className="stroke-line" />
          {days.map((d, i) => {
            const v = vals[i]!; const x = left + i * step + (step - bar) / 2;
            const h = Math.max(0, H - bottom - y(v));
            return (
              <g key={d}>
                {v > 0 && <path d={`M${x},${H - bottom} V${H - bottom - h + Math.min(4, h)} Q${x},${H - bottom - h} ${x + Math.min(4, bar / 2)},${H - bottom - h} H${x + bar - Math.min(4, bar / 2)} Q${x + bar},${H - bottom - h} ${x + bar},${H - bottom - h + Math.min(4, h)} V${H - bottom} Z`}
                  fill="var(--hud)" opacity={hover && hover !== d ? 0.45 : 0.9} />}
                {i % every === 0 && <text x={x + bar / 2} y={H - 6} textAnchor="middle" className="fill-faint text-[10px]">{dayLabel(d)}</text>}
                <rect x={left + i * step} y={0} width={step} height={H - bottom} fill="transparent"
                  onPointerMove={(e) => { setHover(d); t.show(e, tip(d)); }} />
              </g>
            );
          })}
        </svg>
      )}
      {t.node}
    </div>
  );
}
