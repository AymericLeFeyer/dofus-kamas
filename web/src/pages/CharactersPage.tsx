// Mes personnages : classe, niveau, prospection et skin de chacun ; on les glisse dans la team farm (1 à 8),
// qui sert à tous les calculs de farm.
import { useState } from 'react';
import { ExternalLink, GripVertical, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader, Panel, cx, fmt } from 'vibe-design';
import { api } from '@/lib/api';
import { useMeta, useRefresh } from '@/lib/queries';
import { NumInput } from '@/components/ui';
import { CharAvatar, shrinkImage, useCharacters } from '@/components/Characters';
import { multiplier, teamTotal } from '@shared/farm.ts';
import { BREEDS, type Character } from '@shared/types.ts';

const DRAG = 'application/x-dofus-perso';

export function CharactersPage() {
  const data = useCharacters();
  const meta = useMeta();
  const refresh = useRefresh();
  const [over, setOver] = useState<'team' | 'all' | null>(null);
  const [overSlot, setOverSlot] = useState<number | null>(null);
  const d = data.data; const s = meta.data?.settings;
  if (!d || !s) return null;
  const byId = new Map(d.characters.map((c) => [c.id, c]));
  const team = d.farmTeam.map((id) => byId.get(id)).filter((c): c is Character => !!c);

  const save = async (c: Character, patch: Partial<Character>) => {
    try { await api(`/api/characters/${c.id}`, 'PUT', patch); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
  const setTeam = async (ids: number[]) => {
    if (!ids.length) { toast.error('La team farm garde au moins un personnage.'); return; }
    if (ids.length > 8) { toast.error('8 personnages au plus dans la team farm.'); return; }
    try { await api('/api/characters', 'PUT', { farmTeam: ids }); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
  const add = async () => {
    try { await api('/api/characters', 'POST', { name: `Perso ${d.characters.length + 1}`, pp: 100, level: 200 }); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (c: Character) => {
    if (!confirm(`Supprimer ${c.name} ?`)) return;
    try { await api(`/api/characters/${c.id}`, 'DELETE'); refresh(); } catch (e) { toast.error((e as Error).message); }
  };

  /** Dépôt dans la team, à la place `at` (ou à la fin) : ajout, ou déplacement s'il y est déjà. */
  const dropInTeam = (id: number, at: number | null) => {
    const ids = d.farmTeam.filter((x) => x !== id);
    ids.splice(at == null ? ids.length : Math.min(at, ids.length), 0, id);
    setTeam(ids);
  };
  const readId = (e: React.DragEvent) => Number(e.dataTransfer.getData(DRAG)) || null;
  const pp = team.map((c) => c.pp);

  return (
    <div className="space-y-4">
      <PageHeader title="Mes personnages" kicker="Divers" right={<button type="button" className="btn btn-primary !py-1.5" onClick={add}><Plus size={13} />Ajouter un personnage</button>} />

      <Panel title={`Team farm · ${team.length} / 8`} right={<span className="text-[12px] text-muted">base de toutes les estimations de farm</span>}>
        <div className="mb-3 flex flex-wrap items-baseline gap-3 rounded-lg border border-line bg-panel-2 px-3 py-2">
          <span className="label">Prospection totale</span>
          <span className="num text-xl font-semibold text-hud">{fmt(teamTotal(pp))}</span>
          <span className="text-[12px] text-muted">{team.length} perso{team.length > 1 ? 's' : ''} · {fmt(teamTotal(pp) / Math.max(1, team.length))} PP en moyenne</span>
        </div>
        <div className={cx('flex min-h-24 flex-wrap gap-2 rounded-lg border border-dashed p-2 transition', over === 'team' ? 'border-hud bg-hud/5' : 'border-line')}
          onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver('team'); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { setOver(null); setOverSlot(null); } }}
          onDrop={(e) => { const id = readId(e); setOver(null); setOverSlot(null); if (id) { e.preventDefault(); dropInTeam(id, overSlot); } }}>
          {team.map((c, i) => (
            <div key={c.id} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, String(c.id)); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) setOverSlot(i); }}
              className={cx('flex cursor-grab items-center gap-2 rounded-md border bg-panel px-2 py-1.5 active:cursor-grabbing', overSlot === i ? 'border-hud' : 'border-line-soft')}>
              <span className="num w-4 text-[11px] text-faint">{i + 1}</span>
              <CharAvatar c={c} size={32} />
              <span className="min-w-0">
                <span className="block max-w-32 truncate text-[13px] text-text">{c.name}</span>
                <span className="num block text-[11px] text-muted">{fmt(c.pp)} PP · ×{fmt(multiplier(c.pp, s.formula), 2)}</span>
              </span>
              <button type="button" className="ml-1 text-faint hover:text-bad disabled:opacity-30" disabled={team.length <= 1} onClick={() => setTeam(d.farmTeam.filter((x) => x !== c.id))} title="Retirer de la team"><X size={13} /></button>
            </div>
          ))}
          {team.length < 8 && <div className="flex min-w-40 items-center justify-center rounded-md px-3 text-[12px] text-faint">Glisse un personnage ici</div>}
        </div>
      </Panel>

      <Panel title="Tous mes personnages" right={<span className="text-[12px] text-muted">glisse une image sur l’avatar pour le skin (PNG Barbofus…)</span>}>
        <div className={cx('grid gap-2 rounded-lg transition lg:grid-cols-2 2xl:grid-cols-3', over === 'all' && 'bg-hud/5')}
          onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver('all'); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
          onDrop={(e) => { const id = readId(e); setOver(null); if (id && d.farmTeam.includes(id)) { e.preventDefault(); setTeam(d.farmTeam.filter((x) => x !== id)); } }}>
          {d.characters.map((c) => <CharacterCard key={c.id} c={c} inTeam={d.farmTeam.includes(c.id)} onSave={(p) => save(c, p)} onRemove={() => remove(c)}
            onToTeam={() => (d.farmTeam.includes(c.id) ? setTeam(d.farmTeam.filter((x) => x !== c.id)) : dropInTeam(c.id, null))} />)}
        </div>
        <p className="mt-3 text-[12px] text-faint">Glisse une carte dans la team farm (ou ramène-la ici pour l’en sortir). Barbofus dessine ses skins dans le navigateur : exporte l’image (ou glisse-la depuis la page) sur l’avatar ; un lien Barbofus déposé est gardé pour l’ouvrir d’un clic.</p>
      </Panel>
    </div>
  );
}

function CharacterCard({ c, inTeam, onSave, onRemove, onToTeam }: {
  c: Character; inTeam: boolean; onSave: (p: Partial<Character>) => void; onRemove: () => void; onToTeam: () => void;
}) {
  const [hot, setHot] = useState(false);
  const [name, setName] = useState(c.name);

  /** Dépôt sur l'avatar : un fichier image, une adresse d'image, ou un lien Barbofus. */
  const dropSkin = async (e: React.DragEvent) => {
    setHot(false);
    if (e.dataTransfer.types.includes(DRAG)) return;
    e.preventDefault(); e.stopPropagation();
    try {
      const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
      if (file) { onSave({ skin: await shrinkImage(file) }); return; }
      const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')).split('\n')[0]?.trim() ?? '';
      if (!/^https?:\/\//.test(url)) { toast.error('Dépose une image ou un lien.'); return; }
      if (/barbofus\.com/i.test(url) && !/\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(url)) { onSave({ skinLink: url }); toast.success('Lien Barbofus gardé'); return; }
      // une image d'un autre site : on la réduit si le site le permet, sinon on garde son adresse
      try { const r = await fetch(url); if (!r.ok) throw new Error(); onSave({ skin: await shrinkImage(await r.blob()) }); }
      catch { onSave({ skin: url }); }
    } catch (err) { toast.error((err as Error).message); }
  };

  return (
    <div draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, String(c.id)); e.dataTransfer.effectAllowed = 'move'; }}
      className={cx('flex gap-3 rounded-lg border bg-panel p-2.5', inTeam ? 'border-hud/40' : 'border-line-soft')}>
      <div className="flex flex-col items-center gap-1">
        <GripVertical size={14} className="cursor-grab text-faint" />
        <div onDragOver={(e) => { if (!e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setHot(true); } }} onDragLeave={() => setHot(false)} onDrop={dropSkin}
          className={cx('relative rounded-lg ring-2 transition', hot ? 'ring-hud' : 'ring-transparent')} title="Glisse une image ici pour le skin">
          <CharAvatar c={c} size={64} />
          {c.skin && <button type="button" className="absolute -right-1.5 -top-1.5 rounded-full bg-panel p-0.5 text-faint hover:text-bad" onClick={() => onSave({ skin: null })} title="Retirer le skin"><X size={11} /></button>}
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== c.name ? onSave({ name: name.trim() }) : setName(c.name)}
            maxLength={40} className="!py-1 min-w-0 flex-1 text-[13px] font-semibold" />
          {c.skinLink && <a href={c.skinLink} target="_blank" rel="noopener noreferrer" className="text-faint hover:text-hud" title="Ouvrir le skin sur Barbofus"><ExternalLink size={13} /></a>}
          <button type="button" className="text-faint hover:text-bad" onClick={onRemove} title="Supprimer"><Trash2 size={13} /></button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
          <select value={c.breed} onChange={(e) => onSave({ breed: e.target.value })} className="!w-auto min-w-28 flex-1 !py-1 text-[12px]">
            <option value="">Classe…</option>
            {BREEDS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <label className="flex items-center gap-1"><span className="label">Niv.</span><NumInput value={c.level} min={1} className="!w-14" onCommit={(v) => v && onSave({ level: Math.min(200, Math.round(v)) })} /></label>
          <label className="flex items-center gap-1"><span className="label">PP</span><NumInput value={c.pp} className="!w-16" onCommit={(v) => v != null && onSave({ pp: Math.round(v) })} /></label>
        </div>
        <button type="button" className={cx('text-[12px]', inTeam ? 'text-hud hover:text-bad' : 'text-faint hover:text-hud')} onClick={onToTeam}>
          {inTeam ? 'Dans la team farm · retirer' : '+ Ajouter à la team farm'}
        </button>
      </div>
    </div>
  );
}
