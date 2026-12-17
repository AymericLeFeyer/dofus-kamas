// Familiers : jusqu'à quel prix chaque ressource vaut le coup pour monter un familier du niveau 1 au niveau 100,
// comparé à la Croquette enrichie (et au budget maximum qu'on se fixe).
import { useMemo, useState } from 'react';
import { Eye, EyeOff, RefreshCw, Search, Star } from 'lucide-react';
import { PageHeader, Panel, Empty, Notice, cx, fmt } from 'vibe-design';
import { useAction, useMeta, usePets, useSaveSettings } from '@/lib/queries';
import { api } from '@/lib/api';
import { CROQUETTE_XP, PET_XP_100, maxUnitPrice, unitsTo100 } from '@shared/pets.ts';
import { useSavePrice } from '@/components/Gear';
import { ItemIcon, NumInput, Th, Td } from '@/components/ui';
import { HuzAllButton, HuzButton, priceOrigin } from '@/components/Huz';
import { dateTimeFr, kamas, KAMA } from '@/lib/format';

const PAGE = 150;
type Sort = 'niveau' | 'xp' | 'cout';
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
/** Prix unitaire lisible : décimales sous 10 kamas. */
const unit = (v: number) => (v < 10 ? fmt(v, v < 1 ? 2 : 1) + KAMA : kamas(v));

export function Pets() {
  const meta = useMeta();
  const pets = usePets();
  const save = useSaveSettings();
  const savePrice = useSavePrice();
  const reload = useAction(() => api('/api/pets/refresh', 'POST'), 'Tableau d’XP rechargé');
  const [q, setQ] = useState('');
  const [onlyOk, setOnlyOk] = useState(() => localStorage.getItem('nourriture:rentables') === '1');
  const [showHidden, setShowHidden] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  // tout afficher : sans pagination ni filtre « prix max sous 1 kama », pour relire tous les prix d'un coup
  const [everything, setEverything] = useState(false);
  const [sort, setSort] = useState<Sort>(() => { const v = localStorage.getItem('nourriture:tri'); return v === 'cout' || v === 'xp' ? v : 'niveau'; });
  const s = meta.data?.settings; const d = pets.data;
  const hidden = useMemo(() => new Set(s?.petHidden ?? []), [s?.petHidden]);
  const favs = useMemo(() => new Set(s?.petFavorites ?? []), [s?.petFavorites]);
  const [onlyFavs, setOnlyFavs] = useState(false);

  const rows = useMemo(() => {
    if (!d || !s) return [];
    const nq = norm(q.trim());
    return d.foods
      .map((f) => ({ ...f, price: maxUnitPrice(f.xp, s.petCroquette, s.petBudget) }))
      .filter((f) => {
        if (showHidden ? !hidden.has(f.name) : hidden.has(f.name)) return false;
        if (onlyFavs && !favs.has(f.name)) return false;
        const hdv = f.item ? d.prices[f.item.id]?.price ?? null : null;
        // rentable : un prix HDV connu, au plus le prix max par unité
        if (onlyOk && !(hdv != null && hdv <= f.price.max)) return false;
        return !!f.item && (!nq || norm(f.name).includes(nq));
      })
      .map((f) => { const hdv = f.item ? d.prices[f.item.id]?.price ?? null : null; return { ...f, cost100: hdv != null ? unitsTo100(f.xp) * hdv : null }; })
      // niveau décroissant, puis XP ; ou coût du niveau 100 croissant (prix HDV inconnu en dernier)
      // favoris en tête
      .sort((a, b) => Number(favs.has(b.name)) - Number(favs.has(a.name)) || (sort === 'cout' ? (a.cost100 ?? Infinity) - (b.cost100 ?? Infinity) : sort === 'xp' ? b.xp - a.xp : 0)
        || (b.item?.level ?? -1) - (a.item?.level ?? -1) || b.xp - a.xp || a.name.localeCompare(b.name, 'fr'));
  }, [d, s, q, hidden, favs, onlyFavs, onlyOk, showHidden, sort]);
  const shown = everything ? rows : rows.slice(0, limit);
  const sortBy = (v: Sort) => { setSort(v); localStorage.setItem('nourriture:tri', v); };
  // trop chères : prix HDV connu à plus de 3 fois le prix max par unité (toutes, pas seulement celles affichées)
  const pricey = useMemo(() => (d && s ? d.foods.filter((f) => {
    if (!f.item || hidden.has(f.name)) return false;
    const hdv = d.prices[f.item.id]?.price;
    return hdv != null && hdv > 3 * maxUnitPrice(f.xp, s.petCroquette, s.petBudget).max;
  }).map((f) => f.name) : []), [d, s, hidden]);
  if (!s) return null;

  const hidePricey = () => {
    if (!confirm(`Cacher ${pricey.length} ressource${pricey.length > 1 ? 's' : ''} dont le prix HDV dépasse 3 fois le prix max par unité ? (« Voir les cachées » les retrouve)`)) return;
    save.mutate({ petHidden: [...hidden, ...pricey] });
  };
  const toggleFav = (name: string) => save.mutate({ petFavorites: favs.has(name) ? [...favs].filter((x) => x !== name) : [...favs, name] });
  const toggleHidden = (name: string) => save.mutate({ petHidden: hidden.has(name) ? [...hidden].filter((x) => x !== name) : [...hidden, name] });
  const perXp = Math.min(s.petCroquette / CROQUETTE_XP, s.petBudget != null ? s.petBudget / PET_XP_100 : Infinity);
  const croquettes = Math.ceil(PET_XP_100 / CROQUETTE_XP);
  const state = d?.state;

  return (
    <div className="space-y-4">
      <PageHeader title="Nourriture" right={<>
        <HuzAllButton ids={shown.flatMap((f) => (f.item ? [f.item.id] : []))} label="Prix Huzounet des lignes affichées" />
        <label className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Chercher une ressource…" className="!w-64 !py-1.5 !pl-8 text-sm" />
        </label>
      </>} />

      <Panel>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <label className="flex flex-col gap-1"><span className="label">Prix d’une Croquette enrichie</span>
            <NumInput value={s.petCroquette} className="!w-32" onCommit={(v) => v != null && save.mutate({ petCroquette: Math.round(v) })} /></label>
          <label className="flex flex-col gap-1"><span className="label">Budget max du niveau 1 au 100</span>
            <NumInput value={s.petBudget} placeholder="sans plafond" className="!w-36" onCommit={(v) => save.mutate({ petBudget: v == null ? null : Math.round(v) })} /></label>
          <div className="text-[13px] text-muted">
            <div>Croquette : {CROQUETTE_XP} XP · niveau 1 → 100 : {fmt(PET_XP_100)} XP, soit {croquettes} croquettes = <b className="text-text">{kamas(croquettes * s.petCroquette)}</b></div>
            <div>Prix max de l’XP : <b className="text-hud">{fmt(perXp, 2)} kamas / XP</b>{s.petBudget != null && perXp < s.petCroquette / CROQUETTE_XP && ' (limité par ton budget)'}</div>
          </div>
        </div>
      </Panel>

      {state?.error && <Notice tone="warn">Tableau d’XP : {state.error}</Notice>}
      {state?.running && !d?.foods.length && <Notice>Chargement de l’XP des ressources ({state.sourceName}) et rapprochement avec les objets du jeu…</Notice>}

      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <label className="flex items-center gap-1.5" title="Ressources dont le prix HDV connu est au plus le prix max par unité">
          <input type="checkbox" checked={onlyOk} onChange={(e) => { setOnlyOk(e.target.checked); localStorage.setItem('nourriture:rentables', e.target.checked ? '1' : ''); }} />Rentables uniquement</label>
        <label className="flex items-center gap-1.5" title="Toutes les ressources, sans pagination : pour relire tous les prix Huzounet d'un coup">
          <input type="checkbox" checked={everything} onChange={(e) => setEverything(e.target.checked)} />Tout afficher</label>
        {pricey.length > 0 && <button type="button" className="btn !py-1 text-[12px]" onClick={hidePricey}
          title="Cache d'un coup les ressources dont le prix HDV connu dépasse 3 fois le prix max par unité"><EyeOff size={12} />Cacher les trop chères ×3 ({pricey.length})</button>}
        {favs.size > 0 && <label className="flex items-center gap-1.5" title="Seulement tes ressources favorites">
          <input type="checkbox" checked={onlyFavs} onChange={(e) => setOnlyFavs(e.target.checked)} />Favoris uniquement ({favs.size})</label>}
        {hidden.size > 0 && <label className="flex items-center gap-1.5" title="Ressources que tu as cachées parce qu'elles ne seront jamais rentables">
          <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />Voir les cachées ({hidden.size})</label>}
        <span className="label ml-auto">{fmt(rows.length)} ressources</span>
        <button type="button" className="btn !px-2 !py-1" onClick={() => reload.mutate()} disabled={reload.isPending || state?.running}
          title={`Recharger l’XP des ressources (${state?.sourceName ?? ''})${state?.at ? ` · lu le ${dateTimeFr(state.at)}` : ''}`}><RefreshCw size={13} className={cx((reload.isPending || state?.running) && 'animate-spin')} /></button>
      </div>

      {d && !rows.length && !state?.running && <Empty>Aucune ressource pour ces filtres.</Empty>}
      {rows.length > 0 && (
        <Panel className="!px-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-line">
                <tr>
                  <Th className="w-14 pl-4" />
                  <Th className="!text-left">Ressource</Th>
                  <Th onSort={() => sortBy('niveau')} sorted={sort === 'niveau' ? 'desc' : null} title="Trier par niveau (le plus haut d'abord)">Niveau</Th>
                  <Th onSort={() => sortBy('xp')} sorted={sort === 'xp' ? 'desc' : null} title="XP donnée au familier par unité (clic : la plus forte d'abord)">XP / unité</Th>
                  <Th title="Unités pour monter du niveau 1 au niveau 100 avec cette seule ressource">Pour le niv. 100</Th>
                  <Th className="!text-hud" title="Au-dessus de ce prix unitaire, la Croquette enrichie (ou ton budget) revient moins cher">Prix max / unité</Th>
                  <Th title="Prix HDV actuel (saisi)">Prix HDV</Th>
                  <Th className="pr-4" onSort={() => sortBy('cout')} sorted={sort === 'cout' ? 'asc' : null} title="Coût du niveau 1 au niveau 100 au prix HDV (clic : du moins cher au plus cher, prix inconnus en dernier)">Coût du niv. 100</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {shown.map((f) => {
                  const off = hidden.has(f.name);
                  const hdv = f.item ? d!.prices[f.item.id]?.price ?? null : null;
                  const ok = hdv != null ? hdv <= f.price.max : null;
                  const n = unitsTo100(f.xp);
                  return (
                    <tr key={f.name} className="hover:bg-hud/[0.03]">
                      <Td className="pl-4">
                        <span className="flex items-center gap-1.5">
                        <button type="button" onClick={() => toggleFav(f.name)} title={favs.has(f.name) ? 'Retirer des favoris' : 'Mettre en favori (en tête de liste)'}
                          className={cx('transition', favs.has(f.name) ? 'text-gold' : 'text-faint hover:text-gold')}><Star size={14} fill={favs.has(f.name) ? 'currentColor' : 'none'} /></button>
                        <button type="button" onClick={() => toggleHidden(f.name)} title={off ? 'Réafficher cette ressource' : 'Cacher cette ressource (jamais rentable)'}
                          className="text-faint transition hover:text-hud">{off ? <Eye size={14} /> : <EyeOff size={14} />}</button>
                        </span>
                      </Td>
                      <Td className="!text-left">
                        <span className="flex items-center gap-2 font-sans">
                          {f.item ? <ItemIcon src={f.item.img} size={24} /> : <span className="w-6" />}
                          <span className="min-w-0">
                            <span className="block max-w-72 truncate text-text">{f.name}</span>
                            <span className="block text-[11px] text-faint">{f.item?.typeName}</span>
                          </span>
                        </span>
                      </Td>
                      <Td className="text-muted">{f.item?.level ?? '—'}</Td>
                      <Td>{fmt(f.xp, f.xp < 1 ? 3 : 2)}</Td>
                      <Td className="text-muted">{Number.isFinite(n) ? fmt(n) : '—'}</Td>
                      <Td className="font-semibold text-hud" title={`Croquette : ${unit(f.price.byCroquette)}${f.price.byBudget != null ? ` · budget : ${unit(f.price.byBudget)}` : ''}`}>{unit(f.price.max)}</Td>
                      <Td className="w-32">{f.item
                        ? <span className="flex items-center gap-0.5"><NumInput value={hdv} placeholder="—" title={priceOrigin(d!.prices[f.item.id])} className={cx(ok === true && '!border-good/60', ok === false && '!border-bad/50')} onCommit={(v) => savePrice(f.item!.id, { price: v })} /><HuzButton itemId={f.item.id} price={d!.prices[f.item.id]} /></span>
                        : <span className="text-faint">—</span>}</Td>
                      <Td className={cx('pr-4', ok === true ? 'text-good' : ok === false ? 'text-bad' : 'text-faint')}>{hdv != null && Number.isFinite(n) ? kamas(hdv * n) : '—'}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!everything && rows.length > limit && (
            <div className="px-4 pt-3"><button type="button" className="btn w-full justify-center" onClick={() => setLimit((l) => l + PAGE * 2)}>Afficher plus ({fmt(rows.length - limit)} restantes)</button></div>
          )}
        </Panel>
      )}
      {state?.source && <p className="text-[12px] text-faint">XP des ressources : <a href={state.source} target="_blank" rel="noreferrer" className="underline hover:text-hud">{state.sourceName}</a> (seules les ressources retrouvées dans le jeu sont listées).</p>}
    </div>
  );
}
