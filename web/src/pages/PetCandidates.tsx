// Familiers candidats : prix d'achat (ou d'obtention) d'un familier face à sa revente au niveau 100 ; la nourriture est jugée à part.
import { useEffect, useMemo, useState } from 'react';
import { Download, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader, Panel, Empty, Segmented, cx, fmt } from 'vibe-design';
import { useMeta, usePetCandidates, useRefresh } from '@/lib/queries';
import { api } from '@/lib/api';
import { evalCandidate, sourceSummary, type Acquisition, type CandidateEval } from '@shared/pets.ts';
import type { Item, PetCandidate, Price } from '@shared/types.ts';
import { useSavePrice } from '@/components/Gear';
import { ItemIcon, NumInput, Th, Td } from '@/components/ui';
import { kamas, kamasN } from '@/lib/format';
import { HuzAllButton, HuzButton, priceOrigin } from '@/components/Huz';

type Sort = 'gain' | 'marge' | 'ventes' | 'nom';
const signed = (v: number | null) => (v == null ? '—' : `${v >= 0 ? '+' : ''}${kamas(v)}`);
const tone = (v: number | null) => (v == null ? '' : v >= 0 ? 'text-good' : 'text-bad');

export function PetCandidatesPage() {
  const meta = useMeta();
  const cand = usePetCandidates();
  const refresh = useRefresh();
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('candidats:sort') as Sort) || 'gain');
  const [mode, setMode] = useState<Acquisition>(() => (localStorage.getItem('candidats:mode') as Acquisition) || 'achat');
  const [obtain, setObtain] = useState<number | null>(null);
  const s = meta.data?.settings; const d = cand.data;

  const save = async (itemId: number, patch: Partial<PetCandidate>) => {
    try { await api(`/api/pets/candidates/${itemId}`, 'PUT', patch); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (c: PetCandidate) => {
    if (!confirm(`Retirer ${d?.items[c.itemId]?.name ?? 'ce familier'} des candidats ?`)) return;
    await api(`/api/pets/candidates/${c.itemId}`, 'DELETE'); refresh();
  };

  const rows = useMemo(() => {
    if (!d || !s) return [];
    const list = d.candidates.map((c) => ({ c, e: evalCandidate(c, d.prices, s.hdvTax, mode) }));
    const name = (c: PetCandidate) => d.items[c.itemId]?.name ?? '';
    const key = (r: { c: PetCandidate; e: CandidateEval }) => (sort === 'marge' ? r.e.margin100 : sort === 'ventes' ? r.c.sales30 : r.e.gain100) ?? -Infinity;
    return list.sort((a, b) => (sort === 'nom' ? name(a.c).localeCompare(name(b.c), 'fr') : key(b) - key(a)) || name(a.c).localeCompare(name(b.c), 'fr'));
  }, [d, s, sort, mode]);
  if (!s || !d) return null;
  const editing = d.candidates.find((c) => c.itemId === obtain);

  return (
    <div className="space-y-4">
      <PageHeader title="Candidats" right={<>
        <Segmented label="Acquisition" size="md" value={mode} onChange={(v) => { setMode(v); localStorage.setItem('candidats:mode', v); }}
          options={[{ value: 'achat', label: 'Achat' }, { value: 'obtention', label: 'Obtention' }]} />
        <Segmented label="Trier par" size="md" value={sort} onChange={(v) => { setSort(v); localStorage.setItem('candidats:sort', v); }}
          options={[{ value: 'gain', label: 'Gain' }, { value: 'marge', label: 'Marge %' }, { value: 'ventes', label: 'Ventes' }, { value: 'nom', label: 'Nom' }]} />
        <HuzAllButton ids={d.candidates.flatMap((c) => (c.obtainItem != null ? [c.obtainItem] : []))} label="Prix des ressources" />
        <PetSearch onAdded={() => refresh()} />
      </>} />


      {!rows.length ? <Empty>Ajoute un familier avec la recherche en haut à droite.</Empty> : (
        <Panel className="!px-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-line">
                <tr>
                  <Th className="pl-4 !text-left">Familier</Th>
                  <Th title="Prix HDV au niveau 1">Prix niv. 1</Th>
                  <Th title="Prix HDV au niveau 100">Prix niv. 100</Th>
                  <Th title="Nombre vendu à l'HDV sur 30 jours : la demande, pour savoir si la revente se fera">Ventes 30 j</Th>
                  <Th title="Coût pour l'obtenir (ressource × quantité au prix HDV, ou coût saisi) ; le détail est dans l'infobulle">Obtention</Th>
                  <Th title={`Prix niv. 100 − taxe (${fmt(s.hdvTax * 100)} %) − ${mode === 'achat' ? 'prix niv. 1' : 'obtention'} (nourriture non comptée)`}>Gain niv. 100</Th>
                  <Th title={`Gain ÷ ${mode === 'achat' ? 'prix niv. 1' : 'obtention'}`}>Marge</Th>
                  <Th className="pr-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {rows.map(({ c, e }) => {
                  const it = d.items[c.itemId]; const res = c.obtainItem != null ? d.items[c.obtainItem] : null;
                  return (
                    <tr key={c.itemId} className="hover:bg-hud/[0.03]" title={c.note || undefined}>
                      <Td className="pl-4 !text-left">
                        <span className="flex items-center gap-2 font-sans">
                          <ItemIcon src={it?.img ?? ''} />
                          <span className="min-w-0"><span className="block max-w-56 truncate text-text">{it?.name ?? c.itemId}</span>
                            <span className="block max-w-56 truncate text-[11px] text-faint" title={c.sources?.map((x) => x.name).join(', ') || undefined}>{c.note || sourceSummary(c.sources) || it?.typeName}</span></span>
                        </span>
                      </Td>
                      <Td className="w-28"><NumInput value={c.price1} placeholder="—" onCommit={(v) => save(c.itemId, { price1: v == null ? null : Math.round(v) })} /></Td>
                      <Td className="w-28"><NumInput value={c.price100} placeholder="—" onCommit={(v) => save(c.itemId, { price100: v == null ? null : Math.round(v) })} /></Td>
                      <Td className="w-24"><NumInput value={c.sales30} placeholder="—" onCommit={(v) => save(c.itemId, { sales30: v == null ? null : Math.round(v) })} /></Td>
                      <Td>
                        <button type="button" className={cx('text-right hover:text-hud', mode === 'obtention' ? 'text-text' : 'text-muted')} onClick={() => setObtain(c.itemId)}
                          title={[c.obtainManual != null ? 'Coût saisi' : res ? `${c.obtainQty} × ${res.name}${d.prices[res.id]?.price != null ? ` à ${kamas(d.prices[res.id]!.price!)}` : ' (prix HDV à saisir)'}` : 'Aucune ressource',
                            c.note, 'Clic : modifier l\'obtention'].filter(Boolean).join('\n')}>
                          {e.obtainCost != null ? kamas(e.obtainCost) : <span className="text-faint">à saisir</span>}
                        </button>
                      </Td>
                      <Td className={cx('font-semibold', tone(e.gain100))}>{signed(e.gain100)}</Td>
                      <Td className={tone(e.margin100)}>{e.margin100 != null ? `${fmt(e.margin100 * 100)} %` : '—'}</Td>
                      <Td className="pr-4"><button type="button" className="text-faint hover:text-bad" onClick={() => remove(c)} title="Retirer"><Trash2 size={13} /></button></Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {editing && <ObtainModal c={editing} items={d.items} prices={d.prices} onSave={(p) => save(editing.itemId, p)} onClose={() => setObtain(null)} />}
    </div>
  );
}

function PetSearch({ onAdded }: { onAdded: () => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Item[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => { api<Item[]>(`/api/pets/search?q=${encodeURIComponent(q.trim())}`).then(setRes).catch(() => setRes([])); }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const add = async (i: Item) => {
    try { await api('/api/pets/candidates', 'POST', { itemId: i.id }); toast.success(`${i.name} ajouté`); setQ(''); onAdded(); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="relative">
      <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ajouter un familier (DofusDB)…" className="!w-64 !py-1.5 !pl-8 text-sm" />
      {res.length > 0 && (
        <ul className="panel absolute right-0 z-20 mt-1 max-h-80 w-72 overflow-auto !bg-panel p-1">
          {res.map((i) => (
            <li key={i.id}><button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-hud/10" onClick={() => add(i)}>
              <ItemIcon src={i.img} size={24} /><span className="truncate">{i.name}</span><span className="ml-auto text-[11px] text-faint">{i.typeName}</span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Obtention : la ressource à échanger et sa quantité (prix HDV de la ressource), ou un coût saisi ; succès en note. */
function ObtainModal({ c, items, prices, onSave, onClose }: {
  c: PetCandidate; items: Record<number, Item>; prices: Record<number, Price>; onSave: (p: Partial<PetCandidate>) => void; onClose: () => void;
}) {
  const savePrice = useSavePrice();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Item[]>([]);
  const [note, setNote] = useState(c.note);
  useEffect(() => setNote(c.note), [c.note]);
  const refresh = useRefresh();
  const [huzBusy, setHuzBusy] = useState(false);
  const fromHuz = async () => {
    setHuzBusy(true);
    try {
      const r = await api<{ found: boolean; ingredients?: number }>(`/api/pets/candidates/${c.itemId}/huzounet`, 'POST');
      refresh();
      if (!r.found) toast.message('Pas d’échange pour ce familier sur Huzounet.');
      else toast.success(r.ingredients && r.ingredients > 1 ? `Obtention remplie : ${r.ingredients} ressources, seule la première est comptée (détail dans la note).` : 'Obtention remplie depuis Huzounet.');
    } catch (e) { toast.error((e as Error).message); } finally { setHuzBusy(false); }
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => { api<Item[]>(`/api/items/search?q=${encodeURIComponent(q.trim())}`).then(setRes).catch(() => setRes([])); }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const r = c.obtainItem != null ? items[c.obtainItem] : null;
  const rp = c.obtainItem != null ? prices[c.obtainItem]?.price ?? null : null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel w-full max-w-lg !bg-panel p-5" role="dialog" aria-modal="true" aria-label="Obtention">
        <div className="mb-4 flex items-center gap-2">
          <h2 className="text-base font-semibold">Obtention · {items[c.itemId]?.name}</h2>
          <button type="button" className="btn ml-auto !px-2 !py-1" onClick={onClose} title="Fermer (Échap)"><X size={14} /></button>
        </div>
        <div className="space-y-3">
          <div>
            <div className="mb-1 flex items-center">
              <span className="label">Ressource à échanger</span>
              <button type="button" className="btn ml-auto !px-2 !py-0.5 text-[12px]" disabled={huzBusy} onClick={fromHuz}
                title="Lire l'échange (PNJ, ressource, quantité, conditions) sur la fiche Huzounet de ce familier">
                <Download size={12} />Remplir depuis Huzounet
              </button>
            </div>
            {r && (
              <div className="mb-2 flex items-center gap-2 text-sm">
                <ItemIcon src={r.img} size={24} /><span className="text-text">{r.name}</span>
                <button type="button" className="ml-1 text-faint hover:text-bad" onClick={() => onSave({ obtainItem: null })} title="Retirer"><X size={12} /></button>
              </div>
            )}
            <div className="relative">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={r ? 'Changer de ressource…' : 'Chercher la ressource…'} className="!py-1 text-[13px]" />
              {res.length > 0 && (
                <ul className="panel absolute left-0 z-20 mt-1 max-h-64 w-full overflow-auto !bg-panel p-1">
                  {res.map((i) => (
                    <li key={i.id}><button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-hud/10" onClick={() => { onSave({ obtainItem: i.id }); setQ(''); }}>
                      <ItemIcon src={i.img} size={22} /><span className="truncate">{i.name}</span><span className="ml-auto text-[11px] text-faint">{i.typeName}</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="flex flex-col gap-1"><span className="label">Quantité</span><NumInput value={c.obtainQty} min={1} onCommit={(v) => v && onSave({ obtainQty: Math.round(v) })} /></label>
            <label className="flex flex-col gap-1"><span className="label">Prix HDV unité</span>
              <span className="flex items-center gap-0.5"><NumInput value={rp} placeholder="—" disabled={c.obtainItem == null} title={priceOrigin(c.obtainItem != null ? prices[c.obtainItem] : null)} onCommit={(v) => c.obtainItem != null && savePrice(c.obtainItem, { price: v })} />
                {c.obtainItem != null && <HuzButton itemId={c.obtainItem} price={prices[c.obtainItem]} />}</span></label>
            <label className="flex flex-col gap-1"><span className="label">Ou coût saisi</span>
              <NumInput value={c.obtainManual} placeholder={rp != null ? kamasN(rp * c.obtainQty) : '—'} onCommit={(v) => onSave({ obtainManual: v == null ? null : Math.round(v) })} /></label>
          </div>
          <Sources c={c} />
          <label className="flex flex-col gap-1"><span className="label">Succès requis, remarques</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== c.note && onSave({ note })} maxLength={500} placeholder="ex. succès « … »" className="!py-1 text-[13px]" /></label>
        </div>
        <div className="mt-4 flex justify-end"><button type="button" className="btn btn-primary" onClick={onClose}>Terminé</button></div>
      </div>
    </div>
  );
}

const KIND = { succes: 'Succès', quete: 'Quête', monstre: 'Drop' } as const;

/** Obtention d'après DofusDB : succès, quêtes et monstres qui donnent le familier. */
function Sources({ c }: { c: PetCandidate }) {
  return (
    <div>
      <div className="label mb-1">D’après DofusDB</div>
      {c.sources == null ? <p className="text-[13px] text-faint">Lecture en cours…</p>
        : !c.sources.length ? <p className="text-[13px] text-faint">Aucun succès, quête ni monstre renseigné.</p> : (
          <ul className="space-y-1 text-[13px]">
            {c.sources.map((x) => (
              <li key={`${x.kind}-${x.id}`}>
                <span className="text-faint">{KIND[x.kind]} · </span><span className="text-text">{x.name}</span>
                {x.detail && <span className="block text-[11px] text-faint">{x.detail}</span>}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
