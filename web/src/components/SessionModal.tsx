// Modale de modification d'une session : début, durée, combats, kamas, team, note. Chaque champ est enregistré à la sortie.
import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { fmt } from 'vibe-design';
import { teamTotal, withSize, withTotal } from '@shared/farm.ts';
import type { Session } from '@shared/types.ts';
import { api } from '@/lib/api';
import { useRefresh } from '@/lib/queries';
import { NumInput } from './ui';

const toLocalInput = (iso: string) => { const t = new Date(iso); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 16); };

export function SessionModal({ session, title, onClose, onDeleted }: { session: Session; title?: string; onClose: () => void; onDeleted?: () => void }) {
  const refresh = useRefresh();
  const [note, setNote] = useState(session.note);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const save = async (patch: Partial<Session>) => {
    try { await api(`/api/sessions/${session.id}`, 'PUT', patch); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async () => {
    if (!confirm('Supprimer cette session et ses drops ?')) return;
    try { await api(`/api/sessions/${session.id}`, 'DELETE'); refresh(); onDeleted?.(); onClose(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel w-full max-w-xl !bg-panel p-5" role="dialog" aria-modal="true" aria-label="Modifier la session">
        <div className="mb-4 flex items-center gap-2">
          <h2 className="text-base font-semibold">{title ?? 'Modifier la session'}</h2>
          <button type="button" className="btn ml-auto !px-2 !py-1 text-bad hover:!text-bad" onClick={remove} title="Supprimer la session"><Trash2 size={13} /></button>
          <button type="button" className="btn !px-2 !py-1" onClick={onClose} title="Fermer (Échap)"><X size={14} /></button>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          <Field label="Début" className="col-span-2 sm:col-span-1">
            <input type="datetime-local" defaultValue={toLocalInput(session.startedAt)} className="!py-1 text-[13px]"
              onBlur={(e) => { if (e.target.value) save({ startedAt: new Date(e.target.value).toISOString() }); }} />
          </Field>
          <Field label="Durée (min)"><NumInput value={session.durationMin} onCommit={(v) => v && save({ durationMin: v })} /></Field>
          <Field label="Combats"><NumInput value={session.fights} onCommit={(v) => save({ fights: Math.round(v ?? 0) })} /></Field>
          <Field label="Kamas de combat"><NumInput value={session.kamas} onCommit={(v) => save({ kamas: Math.round(v ?? 0) })} /></Field>
          <Field label="Personnages"><NumInput value={session.team.length} min={1} onCommit={(v) => v && save({ team: withSize(session.team, v) })} /></Field>
          <Field label="Prospection totale"><NumInput value={teamTotal(session.team)} onCommit={(v) => v != null && save({ team: withTotal(session.team, v) })} /></Field>
          <Field label="Note" className="col-span-2 sm:col-span-3">
            <input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== session.note && save({ note })} placeholder="Challenges, étoiles, conditions…" className="!py-1 text-[13px]" />
          </Field>
        </div>
        <p className="mt-3 text-[12px] text-muted">
          Soit {fmt(teamTotal(session.team) / session.team.length)} PP par perso en moyenne. Chaque champ est enregistré dès que tu le quittes ;
          les drops se saisissent dans le tableau des ressources de la zone.
        </p>
        <div className="mt-4 flex justify-end"><button type="button" className="btn btn-primary" onClick={onClose}>Terminé</button></div>
      </div>
    </div>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}><span className="label">{label}</span>{children}</label>;
}
