// Toutes les sous-zones du jeu, classées par niveau, avec la rentabilité de celles déjà mesurées.
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Search, Swords, CheckCircle2 } from 'lucide-react';
import { PageHeader, Segmented, Panel, Empty, Notice, cx } from 'vibe-design';
import { useMeta, useOverview, useZones } from '@/lib/queries';
import { evaluate } from '@shared/farm.ts';
import { kamas } from '@/lib/format';

const BANDS = [
  { value: 'all', label: 'Tous', min: 0, max: 999 },
  { value: '1', label: '1–20', min: 0, max: 20 },
  { value: '2', label: '21–50', min: 21, max: 50 },
  { value: '3', label: '51–100', min: 51, max: 100 },
  { value: '4', label: '101–150', min: 101, max: 150 },
  { value: '5', label: '151–200', min: 151, max: 999 },
] as const;
type Band = (typeof BANDS)[number]['value'];

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function Zones() {
  const meta = useMeta();
  const zones = useZones();
  const overview = useOverview();
  const [q, setQ] = useState('');
  const [band, setBand] = useState<Band>(() => (localStorage.getItem('farm:band') as Band) || '1');
  const [dungeons, setDungeons] = useState(false);
  const [measured, setMeasured] = useState(false);

  const kph = useMemo(() => {
    const out = new Map<number, number>();
    const o = overview.data; const s = meta.data?.settings;
    if (!o || !s) return out;
    for (const z of o.zones) {
      const e = evaluate(o.sessions.filter((x) => x.subareaId === z.id), o.rates[z.id] ?? {}, o.prices,
        { formula: s.formula, sim: s.sim.enabled ? s.sim.pps : null, marketShare: s.marketShare });
      out.set(z.id, e.kphSim);
    }
    return out;
  }, [overview.data, meta.data?.settings]);

  const list = useMemo(() => {
    const b = BANDS.find((x) => x.value === band)!;
    const nq = norm(q.trim());
    return (zones.data ?? []).filter((z) =>
      (nq ? norm(`${z.name} ${z.areaName}`).includes(nq) : z.level >= b.min && z.level <= b.max)
      && (dungeons || !z.dungeon) && (!measured || z.sessions > 0));
  }, [zones.data, band, q, dungeons, measured]);

  const groups = useMemo(() => {
    const m = new Map<string, typeof list>();
    for (const z of list) {
      const key = z.areaName || 'Autres';
      m.set(key, [...(m.get(key) ?? []), z]);
    }
    return [...m.entries()].sort((a, b) => Math.min(...a[1].map((z) => z.level)) - Math.min(...b[1].map((z) => z.level)));
  }, [list]);

  const sync = meta.data?.sync;
  return (
    <div className="space-y-4">
      <PageHeader kicker="Atlas" title="Zones de farm" right={
        <label className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher une zone…" className="!py-1.5 !pl-8 text-sm" />
        </label>
      } />

      {sync && !sync.zones && (
        <Notice tone={sync.error ? 'warn' : 'info'}>{sync.error ? `DofusDB ne répond pas : ${sync.error}` : 'Première synchro avec DofusDB en cours…'}</Notice>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Niveau" value={band} onChange={(v) => { setBand(v); localStorage.setItem('farm:band', v); }} options={BANDS.map((b) => ({ value: b.value, label: b.label }))} />
        <label className="flex items-center gap-1.5 text-sm text-muted"><input type="checkbox" checked={measured} onChange={(e) => setMeasured(e.target.checked)} />Mesurées seulement</label>
        <label className="flex items-center gap-1.5 text-sm text-muted"><input type="checkbox" checked={dungeons} onChange={(e) => setDungeons(e.target.checked)} />Donjons</label>
        <span className="label ml-auto">{list.length} zones</span>
      </div>

      {zones.isSuccess && !list.length && <Empty>Aucune zone pour ces filtres.</Empty>}

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {groups.map(([area, zs]) => (
          <Panel key={area} title={area} className="!p-0 [&>header]:px-4 [&>header]:pt-3.5">
            <ul className="divide-y divide-line-soft">
              {zs.map((z) => (
                <li key={z.id}>
                  <Link to={`/zones/${z.id}`} className="flex items-center gap-3 px-4 py-2 transition hover:bg-hud/5">
                    <span className="num w-9 shrink-0 rounded border border-line bg-panel-2 py-0.5 text-center text-[11px] text-muted">{z.level}</span>
                    <span className="min-w-0 flex-1 truncate">{z.name}</span>
                    {z.dungeon && <span className="chip border-warn/40 text-warn">donjon</span>}
                    <span className="flex items-center gap-1 text-[11px] text-faint" title="Monstres"><Swords size={12} />{z.monsterCount}</span>
                    {z.sessions > 0 && (
                      <span className={cx('chip border-good/40 text-good')} title={`${z.sessions} session(s)`}>
                        <CheckCircle2 size={11} />{kph.has(z.id) ? `${kamas(kph.get(z.id))}/h` : z.sessions}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
    </div>
  );
}
