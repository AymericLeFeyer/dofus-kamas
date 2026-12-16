// Historique des sessions : une ligne par session, chiffres recalculés avec les prix HDV actuels,
// mesurés (team de la session) et estimés avec la team actuelle.
import { Link } from 'react-router';
import { Info, Pencil } from 'lucide-react';
import { cx, fmt } from 'vibe-design';
import { currentTeam, evaluate, teamTotal } from '@shared/farm.ts';
import type { Price, Session, Settings } from '@shared/types.ts';
import { Th, Td } from './ui';
import { dateTimeFr, kamas } from '@/lib/format';

export interface HistoryRow { session: Session; zoneName?: string }

export function SessionHistory({ rows, rates, prices, settings, selected, onSelect, onEdit, total }: {
  rows: HistoryRow[];
  /** Taux de base par zone (zoneId → itemId → taux). */
  rates: Record<number, Record<number, number[]>>;
  prices: Record<number, Price>;
  settings: Settings;
  selected?: number | 'all';
  onSelect?: (s: number | 'all') => void;
  onEdit?: (s: Session) => void;
  /** Ligne « Toutes les sessions » en tête (cumul). */
  total?: boolean;
}) {
  const team = currentTeam(settings);
  const opts = { formula: settings.formula, sim: team, marketShare: settings.marketShare };
  const withZone = rows.some((r) => r.zoneName);
  const all = total && rows.length > 1 ? evaluate(rows.map((r) => r.session), rates[rows[0]!.session.subareaId] ?? {}, prices, opts) : null;
  const click = (v: number | 'all') => onSelect && (() => onSelect(v));
  /** Infobulle des kamas/h : la mesure et l'estimation avec la team actuelle. */
  const tip = (kph: number, sim: number) => `Mesuré : ${kamas(kph)} / h (prospection de la session, prix actuels)\nEstimation actuelle à ${fmt(teamTotal(team))} PP : ${kamas(sim)} / h`;
  const Kph = ({ kph, sim, children }: { kph: number; sim: number; children?: React.ReactNode }) => (
    <span className="inline-flex cursor-help items-center gap-1" title={tip(kph, sim)}>{kamas(kph)}{children}<Info size={11} className="text-faint" /></span>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="border-b border-line">
          <tr>
            <Th className="pl-4">Date</Th>
            {withZone && <Th className="!text-left">Zone</Th>}
            <Th>Durée</Th>
            <Th>Combats</Th>
            <Th>Combats / h</Th>
            <Th>Persos</Th>
            <Th title="Prospection totale de la team pendant la session">PP totale</Th>
            <Th title="Kamas par combat mesurés (prix actuels)">K / combat</Th>
            <Th title="Kamas par heure mesurés, à la prospection de la session (prix actuels). Survole une valeur pour l'estimation avec ta team actuelle.">Kamas / h</Th>
            <Th className={cx(!onEdit && 'pr-4')} title="Valeur des drops (prix actuels) + kamas de combat">Valeur</Th>
            {onEdit && <Th className="pr-4" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {all && (
            <tr onClick={click('all')} className={cx(onSelect && 'cursor-pointer', selected === 'all' ? 'bg-hud/10' : 'hover:bg-hud/[0.03]')}>
              <Td className={cx('pl-4 font-sans', selected === 'all' ? 'text-hud' : 'text-text')}>Toutes les sessions</Td>
              <Td>{fmt(all.hours * 60)} min</Td>
              <Td>{fmt(all.fights)}</Td>
              <Td>{fmt(all.fightsPerHour, 1)}</Td>
              <Td /><Td />
              <Td>{kamas(all.kpi)}</Td>
              <Td><Kph kph={all.kph} sim={all.kphSim} /></Td>
              <Td className={cx('font-semibold text-hud', !onEdit && 'pr-4')}>{kamas(all.value)}</Td>
              {onEdit && <Td className="pr-4" />}
            </tr>
          )}
          {rows.map(({ session: s, zoneName }) => {
            const e = evaluate([s], rates[s.subareaId] ?? {}, prices, opts);
            const on = selected === s.id;
            return (
              <tr key={s.id} onClick={click(s.id)} className={cx('group', onSelect && 'cursor-pointer', on ? 'bg-hud/10' : 'hover:bg-hud/[0.03]')} title={s.note || undefined}>
                <Td className="pl-4 text-hud">{dateTimeFr(s.startedAt)}</Td>
                {withZone && <Td className="!text-left font-sans"><Link to={`/farm/zones/${s.subareaId}`} className="hover:text-hud" onClick={(ev) => ev.stopPropagation()}>{zoneName}</Link></Td>}
                <Td>{fmt(s.durationMin)} min</Td>
                <Td>{fmt(s.fights)}</Td>
                <Td>{fmt(e.fightsPerHour, 1)}</Td>
                <Td>{s.team.length}</Td>
                <Td>{fmt(teamTotal(s.team))}</Td>
                <Td>{kamas(e.kpi)}</Td>
                <Td><Kph kph={e.kph} sim={e.kphSim}>{e.missingPrices > 0 && <span className="text-warn" title={`${e.missingPrices} ressource(s) sans prix`}>*</span>}</Kph></Td>
                <Td className={cx('font-semibold text-hud', !onEdit && 'pr-4')}>{kamas(e.value)}</Td>
                {onEdit && (
                  <Td className="w-8 pr-4">
                    <button type="button" className="text-faint transition hover:text-hud" title="Modifier la session"
                      onClick={(ev) => { ev.stopPropagation(); onEdit(s); }}><Pencil size={13} /></button>
                  </Td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
