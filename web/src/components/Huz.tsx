// Prix de l'HDV communautaire Huzounet : un bouton par ligne et un bouton « tout » par page.
// Rien ne part sans clic : chaque prix trouvé devient le relevé du jour (source Huzounet, date de l'observation).
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { cx } from 'vibe-design';
import { api } from '@/lib/api';
import { useRefresh } from '@/lib/queries';
import { dateFr } from '@/lib/format';
import type { HuzResult, Price } from '@shared/types.ts';

function useHuz() {
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const run = async (ids: number[], quiet = false) => {
    if (!ids.length || busy) return;
    setBusy(true);
    try {
      const r = await api<HuzResult>('/api/prices/huzounet', 'POST', { itemIds: ids });
      refresh();
      const keptMsg = r.kept ? `${r.kept} prix gardé${r.kept > 1 ? 's' : ''} : ton relevé est plus récent` : '';
      if (!r.updated) toast.message(keptMsg ? (ids.length > 1 ? `Rien de plus récent sur Huzounet · ${keptMsg}` : 'Ton prix est plus récent que celui de Huzounet : gardé.')
        : ids.length > 1 ? 'Aucun prix sur Huzounet pour ces objets.' : 'Pas de prix sur Huzounet pour cet objet.');
      else if (!quiet || r.stale) toast.success(`${r.updated} prix mis à jour depuis Huzounet${r.missing ? `, ${r.missing} sans prix` : ''}${r.stale ? ` · ${r.stale} relevé${r.stale > 1 ? 's' : ''} ancien${r.stale > 1 ? 's' : ''}` : ''}${keptMsg ? ` · ${keptMsg}` : ''}`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return { run, busy };
}

/** D'où vient le prix affiché, pour les infobulles. */
type Origin = Pick<Price, 'source' | 'observedAt'> & { at: string | null };

export function priceOrigin(p: Origin | null | undefined): string {
  if (!p?.at) return 'Aucun relevé';
  return p.source === 'huzounet'
    ? `Huzounet, observé le ${p.observedAt ? dateFr(p.observedAt) : '?'} (lu le ${dateFr(p.at)})`
    : `Saisi le ${dateFr(p.at)}`;
}

/** Bouton d'une ligne : relit le prix de cet objet sur Huzounet. */
export function HuzButton({ itemId, price, className }: { itemId: number; price?: Origin | null; className?: string }) {
  const { run, busy } = useHuz();
  const huz = price?.source === 'huzounet';
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); run([itemId], true); }} disabled={busy}
      title={`Prix depuis Huzounet\n${priceOrigin(price)}`}
      className={cx('shrink-0 rounded p-1 hover:bg-hud/10 hover:text-hud disabled:opacity-50', huz ? 'text-hud/70' : 'text-faint', className)}>
      <RefreshCw size={12} className={cx(busy && 'animate-spin')} />
    </button>
  );
}

/** Bouton de page : relit les prix de tous les objets donnés (par lots de 50). */
export function HuzAllButton({ ids, label = 'Prix Huzounet' }: { ids: number[]; label?: string }) {
  const { run, busy } = useHuz();
  const unique = [...new Set(ids)];
  return (
    <button type="button" className="btn !py-1.5" disabled={busy || !unique.length} onClick={() => run(unique)}
      title={`Relire sur l'HDV communautaire Huzounet le prix des ${unique.length} objets affichés`}>
      <RefreshCw size={13} className={cx(busy && 'animate-spin')} />{label} ({unique.length})
    </button>
  );
}
