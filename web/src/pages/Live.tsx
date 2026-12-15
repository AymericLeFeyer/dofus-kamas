// Session en cours : chrono et compteur de combats. Le compteur avance depuis cette page (Espace, +)
// ou depuis n'importe où via le raccourci clavier global qui appelle POST /api/live/fight.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Pause, Play, Square, X, Minus, Plus, Keyboard } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader, Panel, Empty, Stat, fmt } from 'vibe-design';
import { api } from '@/lib/api';
import { useRefresh, useZones } from '@/lib/queries';
import type { Live as LiveState } from '@shared/types.ts';

const elapsed = (l: LiveState, now: number) => l.elapsedMs + (l.runningSince ? now - l.runningSince : 0);
const hms = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
};

export function Live() {
  const nav = useNavigate();
  const refresh = useRefresh();
  const zones = useZones();
  // le raccourci global modifie le compteur hors de cette page : on relit l'état chaque seconde
  const live = useQuery({ queryKey: ['live'], queryFn: () => api<LiveState | null>('/api/live'), refetchInterval: 1000, staleTime: 0 });
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);

  const act = async (path: string, body?: unknown) => {
    try { await api(`/api/live/${path}`, 'POST', body ?? {}); await live.refetch(); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
  const l = live.data;

  useEffect(() => {
    if (!l) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      if (e.key === ' ' || e.key === '+' || e.key === 'Enter') { e.preventDefault(); act('fight'); }
      else if (e.key === '-' || e.key === 'Backspace') { e.preventDefault(); act('fight', { delta: -1 }); }
      else if (e.key.toLowerCase() === 'p') act(l.runningSince ? 'pause' : 'resume');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (live.isPending) return null;
  if (!l) return (
    <div className="space-y-4">
      <PageHeader kicker="Chrono" title="Session en cours" />
      <Empty>Aucune session en cours. Ouvre une zone et clique sur « Démarrer le chrono ».</Empty>
      <Link to="/" className="btn">Choisir une zone</Link>
    </div>
  );

  const zone = zones.data?.find((z) => z.id === l.subareaId);
  const ms = elapsed(l, now);
  const perHour = ms > 60_000 ? l.fights / (ms / 3_600_000) : null;

  const stop = async () => {
    if (!confirm(`Terminer la session : ${l.fights} combats en ${hms(ms)} ?`)) return;
    try {
      const r = await api<{ id: number; subareaId: number }>('/api/live/stop', 'POST', {});
      refresh();
      toast.success('Session enregistrée : remplis maintenant les drops');
      nav(`/zones/${r.subareaId}`);
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <PageHeader kicker="Chrono" title={zone ? <Link to={`/zones/${zone.id}`} className="text-2xl font-semibold hover:text-hud md:text-3xl">{zone.name}</Link> : 'Session en cours'} right={<>
        {l.runningSince
          ? <button type="button" className="btn" onClick={() => act('pause')}><Pause size={14} />Pause</button>
          : <button type="button" className="btn" onClick={() => act('resume')}><Play size={14} />Reprendre</button>}
        <button type="button" className="btn btn-primary" onClick={stop}><Square size={14} />Terminer</button>
        <button type="button" className="btn" title="Abandonner sans rien enregistrer" onClick={() => confirm('Abandonner la session sans l’enregistrer ?') && act('cancel')}><X size={14} /></button>
      </>} />

      <Panel className="flex flex-col items-center gap-6 py-10">
        <button type="button" onClick={() => act('fight')} className="group flex h-56 w-56 flex-col items-center justify-center rounded-full border-2 border-hud/50 bg-hud/5 transition hover:bg-hud/10 active:scale-95"
          title="Compter un combat (Espace)">
          <span className="num glow text-7xl font-semibold text-hud">{l.fights}</span>
          <span className="label mt-1">combats</span>
        </button>
        <div className="flex items-center gap-2">
          <button type="button" className="btn" onClick={() => act('fight', { delta: -1 })} title="Retirer un combat (−)"><Minus size={14} /></button>
          <button type="button" className="btn" onClick={() => act('fight')} title="Ajouter un combat (Espace)"><Plus size={14} /></button>
        </div>
      </Panel>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Temps" value={<span className={l.runningSince ? '' : 'text-warn'}>{hms(ms)}</span>} sub={l.runningSince ? 'en cours' : 'en pause'} />
        <Stat label="Combats / heure" value={fmt(perHour, 1)} />
        <Stat label="Temps / combat" value={l.fights ? `${fmt(ms / l.fights / 1000)} s` : '—'} />
      </div>

      <p className="flex items-center gap-2 text-[12px] text-faint"><Keyboard size={13} />Sur cette page : Espace ou + pour compter, − pour corriger, P pour la pause. En jeu : le raccourci global (voir Réglages).</p>
    </div>
  );
}
