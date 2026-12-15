// Classement des zones mesurées, recalculé avec les prix du moment et la team simulée.
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle } from 'lucide-react';
import { PageHeader, Panel, Segmented, Empty, cx, fmt } from 'vibe-design';
import { useMeta, useOverview } from '@/lib/queries';
import { evaluate } from '@shared/farm.ts';
import { SimBar, Th, Td } from '@/components/ui';
import { dateFr, daysSince, kamas } from '@/lib/format';

type Sort = 'kph' | 'sellable' | 'kpi';

export function Ranking() {
  const meta = useMeta();
  const overview = useOverview();
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('farm:sort') as Sort) || 'kph');
  const s = meta.data?.settings;
  const simOn = !!s?.sim.enabled;

  const rows = useMemo(() => {
    const o = overview.data;
    if (!o || !s) return [];
    const list = o.zones.map((z) => ({
      zone: z,
      ev: evaluate(o.sessions.filter((x) => x.subareaId === z.id), o.rates[z.id] ?? {}, o.prices,
        { formula: s.formula, sim: s.sim.enabled ? s.sim.pps : null, marketShare: s.marketShare }),
    }));
    const key = (r: (typeof list)[number]) => (sort === 'sellable' ? r.ev.kphSellable : sort === 'kpi' ? r.ev.kpiSim : r.ev.kphSim);
    return list.sort((a, b) => key(b) - key(a));
  }, [overview.data, s, sort]);

  const best = rows[0]?.ev;
  return (
    <div className="space-y-4">
      <PageHeader kicker="Rentabilité" title="Classement" right={
        <Segmented label="Trier par" value={sort} onChange={(v) => { setSort(v); localStorage.setItem('farm:sort', v); }} size="md"
          options={[{ value: 'kph', label: 'Kamas / heure' }, { value: 'sellable', label: 'Écoulable / heure' }, { value: 'kpi', label: 'Kamas / combat' }]} />
      } />
      <SimBar />
      {overview.isSuccess && !rows.length && <Empty>Aucune zone mesurée pour l’instant. Ouvre une zone et lance une session.</Empty>}
      {rows.length > 0 && (
        <Panel className="!px-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-line">
                <tr>
                  <Th className="pl-4">#</Th>
                  <Th className="!text-left">Zone</Th>
                  <Th>Sessions</Th>
                  <Th>Combats / h</Th>
                  <Th>K / combat</Th>
                  <Th>Kamas / h</Th>
                  {simOn && <Th className="!text-sim">K / h simulés</Th>}
                  <Th className="!text-good" title="Ce que le marché absorbe vraiment, d'après les ventes 30 j">Écoulable / h</Th>
                  <Th className="pr-4" title="Date du plus vieux prix utilisé">Prix au</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {rows.map(({ zone, ev }, i) => {
                  const main = sort === 'sellable' ? ev.kphSellable : sort === 'kpi' ? ev.kpiSim : ev.kphSim;
                  const ref = sort === 'sellable' ? best!.kphSellable : sort === 'kpi' ? best!.kpiSim : best!.kphSim;
                  const old = daysSince(ev.oldestPrice) > 14;
                  return (
                    <tr key={zone.id} className="hover:bg-hud/[0.03]">
                      <Td className="pl-4 text-muted">{i + 1}</Td>
                      <Td className="!text-left font-sans">
                        <Link to={`/zones/${zone.id}`} className="block hover:text-hud">
                          <span className="text-text">{zone.name}</span>
                          <span className="ml-2 text-[11px] text-faint">{zone.areaName} · niv. {zone.level}</span>
                        </Link>
                        <span className="mt-1 block h-1 rounded-full bg-hud/15"><span className="block h-1 rounded-full bg-hud" style={{ width: `${ref > 0 ? Math.max(2, (main / ref) * 100) : 0}%` }} /></span>
                      </Td>
                      <Td>{ev.sessions}</Td>
                      <Td>{fmt(ev.fightsPerHour, 1)}</Td>
                      <Td>{kamas(simOn ? ev.kpiSim : ev.kpi)}</Td>
                      <Td className={cx(!simOn && 'font-semibold text-hud')}>{kamas(ev.kph)}</Td>
                      {simOn && <Td className="font-semibold text-sim">{kamas(ev.kphSim)}</Td>}
                      <Td className="text-good">{kamas(ev.kphSellable)}</Td>
                      <Td className={cx('pr-4', old && 'text-warn')}>
                        {ev.missingPrices > 0 && <span title={`${ev.missingPrices} ressource(s) sans prix`}><AlertTriangle size={12} className="mr-1 inline text-warn" /></span>}
                        {ev.oldestPrice ? dateFr(ev.oldestPrice) : '—'}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <p className="text-[12px] text-faint">Les kamas par heure supposent le même rythme de combats que pendant la mesure, quelle que soit la team simulée. Prix en orange : plus vieux que 14 jours, à mettre à jour dans « Prix HDV ».</p>
    </div>
  );
}
