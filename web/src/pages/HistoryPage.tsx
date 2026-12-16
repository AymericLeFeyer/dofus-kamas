// Toutes les sessions, toutes zones confondues, de la plus récente à la plus ancienne.
import { useMemo, useState } from 'react';
import { PageHeader, Panel, Empty } from 'vibe-design';
import { useMeta, useOverview } from '@/lib/queries';
import { SessionHistory } from '@/components/History';
import { SessionModal } from '@/components/SessionModal';
import { dateTimeFr } from '@/lib/format';

export function HistoryPage() {
  const meta = useMeta();
  const overview = useOverview();
  const [zone, setZone] = useState<number | 'all'>('all');
  const [editing, setEditing] = useState<number | null>(null);
  const o = overview.data;
  const names = useMemo(() => new Map(o?.zones.map((z) => [z.id, z.name]) ?? []), [o]);
  if (!o || !meta.data) return null;
  const rows = o.sessions.filter((s) => zone === 'all' || s.subareaId === zone).map((session) => ({ session, zoneName: names.get(session.subareaId) }));

  return (
    <div className="space-y-4">
      <PageHeader title="Historique" right={o.zones.length > 1 && (
        <select value={zone} onChange={(e) => setZone(e.target.value === 'all' ? 'all' : Number(e.target.value))} className="!py-1.5 text-sm">
          <option value="all">Toutes les zones</option>
          {[...o.zones].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>
      )} />
      {!rows.length ? <Empty>Aucune session enregistrée.</Empty> : (
        <Panel className="!px-0">
          <SessionHistory rows={rows} rates={o.rates} prices={o.prices} settings={meta.data.settings} onEdit={(s) => setEditing(s.id)} />
        </Panel>
      )}
      {(() => { const s = o.sessions.find((x) => x.id === editing); return s && <SessionModal key={s.id} session={s} title={`${names.get(s.subareaId) ?? 'Session'} · ${dateTimeFr(s.startedAt)}`} onClose={() => setEditing(null)} />; })()}
      <p className="text-[12px] text-faint">Valeurs recalculées avec les prix HDV actuels. Kamas / h : mesurés à la prospection de chaque session ; « Estimation actuelle » les recalcule avec ta team actuelle. * : ressource sans prix.</p>
    </div>
  );
}
