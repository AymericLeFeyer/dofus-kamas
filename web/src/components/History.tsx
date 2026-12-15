// Historique des sessions : une ligne par session, chiffres recalculés avec les prix HDV actuels.
import { Link } from 'react-router';
import { cx, fmt } from 'vibe-design';
import { evaluate, teamTotal } from '@shared/farm.ts';
import type { Price, Session, Settings } from '@shared/types.ts';
import { Th, Td } from './ui';
import { dateTimeFr, kamas } from '@/lib/format';

export interface HistoryRow { session: Session; zoneName?: string }

export function SessionHistory({ rows, rates, prices, settings, selected, onSelect, total }: {
  rows: HistoryRow[];
  /** Taux de base par zone (zoneId → itemId → taux). */
  rates: Record<number, Record<number, number[]>>;
  prices: Record<number, Price>;
  settings: Settings;
  selected?: number | 'all';
  onSelect?: (s: number | 'all') => void;
  /** Ligne « Toutes les sessions » en tête (cumul). */
  total?: boolean;
}) {
  const opts = { formula: settings.formula, sim: null, marketShare: settings.marketShare };
  const withZone = rows.some((r) => r.zoneName);
  const all = total && rows.length > 1 ? evaluate(rows.map((r) => r.session), rates[rows[0]!.session.subareaId] ?? {}, prices, opts) : null;
  const click = (v: number | 'all') => onSelect && (() => onSelect(v));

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
            <Th title="Prospection totale de la team">PP totale</Th>
            <Th title="Valeur des drops (prix actuels) + kamas de combat">Valeur</Th>
            <Th>K / combat</Th>
            <Th>Kamas / h</Th>
            <Th className="pr-4 !text-left">Note</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {all && (
            <tr onClick={click('all')} className={cx(onSelect && 'cursor-pointer', selected === 'all' ? 'bg-hud/10' : 'hover:bg-hud/[0.03]')}>
              <Td className="pl-4 font-sans text-text">Toutes les sessions</Td>
              <Td>{fmt(all.hours * 60)} min</Td>
              <Td>{fmt(all.fights)}</Td>
              <Td>{fmt(all.fightsPerHour, 1)}</Td>
              <Td /><Td />
              <Td>{kamas(all.value)}</Td>
              <Td>{kamas(all.kpi)}</Td>
              <Td className="font-semibold text-hud">{kamas(all.kph)}</Td>
              <Td className="pr-4" />
            </tr>
          )}
          {rows.map(({ session: s, zoneName }) => {
            const e = evaluate([s], rates[s.subareaId] ?? {}, prices, opts);
            const on = selected === s.id;
            return (
              <tr key={s.id} onClick={click(s.id)} className={cx(onSelect && 'cursor-pointer', on ? 'bg-hud/10' : 'hover:bg-hud/[0.03]')}>
                <Td className={cx('pl-4', on && 'text-hud')}>{dateTimeFr(s.startedAt)}</Td>
                {withZone && <Td className="!text-left font-sans"><Link to={`/zones/${s.subareaId}`} className="hover:text-hud" onClick={(ev) => ev.stopPropagation()}>{zoneName}</Link></Td>}
                <Td>{fmt(s.durationMin)} min</Td>
                <Td>{fmt(s.fights)}</Td>
                <Td>{fmt(e.fightsPerHour, 1)}</Td>
                <Td>{s.team.length}</Td>
                <Td>{fmt(teamTotal(s.team))}</Td>
                <Td>{kamas(e.value)}</Td>
                <Td>{kamas(e.kpi)}</Td>
                <Td className="font-semibold">{kamas(e.kph)}{e.missingPrices > 0 && <span className="ml-1 text-warn" title={`${e.missingPrices} ressource(s) sans prix`}>*</span>}</Td>
                <Td className="max-w-56 truncate pr-4 !text-left font-sans text-[12px] text-muted">{s.note}</Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
