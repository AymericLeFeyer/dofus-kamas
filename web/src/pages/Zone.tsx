// Une zone : ses monstres, ses sessions de farm, et le tableau des ressources (taux, PP pour 100 %, drops, prix, ventes).
import { useMemo, useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Play, Plus, RefreshCw, Search, AlertTriangle, Eye, EyeOff, Pickaxe, Globe, Zap, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader, Panel, Stat, Empty, Notice, cx, fmt } from 'vibe-design';
import { useAction, useMeta, useRefresh, useSaveSettings, useZone } from '@/lib/queries';
import { api } from '@/lib/api';
import { currentTeam, evaluate, ppFor100, teamRate, teamTotal, zoneRates } from '@shared/farm.ts';
import type { DropKind, Item, Session } from '@shared/types.ts';
import { NumInput, ItemIcon, Th, Td, Dual } from '@/components/ui';
import { SessionHistory } from '@/components/History';
import { SessionModal } from '@/components/SessionModal';
import { SellButton } from '@/components/Hdv';
import { HuzAllButton, HuzButton, priceOrigin } from '@/components/Huz';
import { basePct, dateTimeFr, daysSince, kamas, rate } from '@/lib/format';

type Sel = 'all' | number;

const KIND_ORDER: Record<DropKind, number> = { base: 0, job: 1, global: 2, anomaly: 3 };
const KIND_STYLE: Record<DropKind, string> = { base: '', job: 'border-gold/50 text-gold', global: 'border-hud/40 text-hud', anomaly: 'border-bad/40 text-bad' };
/** Icône d'une ressource conditionnée (métier, globale, anomalie). */
const KIND_ICON: Record<DropKind, LucideIcon | null> = { base: null, job: Pickaxe, global: Globe, anomaly: Zap };
const KIND_TIP: Record<DropKind, string> = {
  base: '',
  job: 'Drop réservé aux personnages qui ont ce métier (ex. les viandes : Chasseur avec une arme de chasse)',
  global: 'Drop global : possible sur tous les monstres de la zone',
  anomaly: 'Seulement quand la zone est sous anomalie temporelle',
};

export function Zone() {
  const zid = Number(useParams().id);
  const nav = useNavigate();
  const refresh = useRefresh();
  const zone = useZone(zid);
  const meta = useMeta();
  const [sel, setSel] = useState<Sel | null>(null);
  const [extra, setExtra] = useState<Item[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const saveSettings = useSaveSettings();
  const settings = meta.data?.settings;
  const d = zone.data;

  useEffect(() => { setSel(null); setExtra([]); }, [zid]);
  const selected: Sel = sel ?? d?.sessions[0]?.id ?? 'all';
  const session = typeof selected === 'number' ? d?.sessions.find((s) => s.id === selected) : undefined;
  const scope = session ? [session] : d?.sessions ?? [];

  const rates = useMemo(() => (d ? zoneRates(d.monsters) : {}), [d]);
  // toutes les estimations sont projetées sur la team actuelle (Réglages, ou team simulée)
  const team = useMemo(() => (settings ? currentTeam(settings) : []), [settings]);
  const ev = useMemo(() => settings && d ? evaluate(scope, rates, d.prices, { formula: settings.formula, sim: team, marketShare: settings.marketShare }) : null,
    [scope, rates, d, settings, team]);

  const items = useMemo(() => {
    if (!d) return [];
    const byId = new Map<number, Item>([...d.items, ...extra].map((i) => [i.id, i]));
    // ordre stable pendant la saisie : drops normaux, de métier, globaux, d'anomalie ; puis taux décroissant et nom
    const top = (id: number) => Math.max(-1, ...(rates[id] ?? []));
    const rank = (id: number) => KIND_ORDER[d.info[id]?.kind ?? 'base'];
    return [...byId.values()].sort((a, b) => rank(a.id) - rank(b.id) || top(b.id) - top(a.id) || a.name.localeCompare(b.name, 'fr'));
  }, [d, extra, rates]);
  const hidden = useMemo(() => new Set(settings?.hidden ?? []), [settings?.hidden]);
  const hiddenCount = items.filter((i) => hidden.has(i.id)).length;
  const shown = showHidden ? items : items.filter((i) => !hidden.has(i.id));
  /** Masquer / réafficher une ressource, dans toutes les zones. */
  const toggleHidden = (id: number) => saveSettings.mutate({ hidden: hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id] });

  const newSession = useAction(() => api<{ id: number }>('/api/sessions', 'POST', {
    subareaId: zid, startedAt: new Date().toISOString(), durationMin: 60, fights: 0,
    team: settings!.team.map((m) => m.pp), kamas: 0, note: '', drops: {},
  }), 'Session ajoutée');
  const startLive = useAction(() => api('/api/live/start', 'POST', { subareaId: zid }));
  const reload = useAction(() => api(`/api/zones/${zid}?refresh=1`), 'Zone rechargée depuis DofusDB');

  const saveDrop = async (itemId: number, qty: number) => {
    if (!session) return;
    try { await api(`/api/sessions/${session.id}/drops/${itemId}`, 'PUT', { qty }); refresh(); } catch (e) { toast.error((e as Error).message); }
  };
  const savePrice = async (itemId: number, patch: { price?: number | null; sales30?: number | null }) => {
    try { await api(`/api/prices/${itemId}`, 'PUT', patch); refresh(); } catch (e) { toast.error((e as Error).message); }
  };

  if (zone.isPending || !settings) return <p className="text-muted">Chargement de la zone (DofusDB)…</p>;
  if (zone.isError || !d || !ev) return <Notice tone="warn">Zone introuvable : {(zone.error as Error)?.message}</Notice>;

  const live = meta.data?.live;
  const pp = fmt(teamTotal(team));
  const editSession = d.sessions.find((x) => x.id === editing);
  /** « à 1 228 PP » pour la mesure : la PP de la session, ou rien si plusieurs sessions de PP différentes. */
  const measuredPP = new Set(scope.map((x) => teamTotal(x.team))).size === 1 ? ` à ${fmt(teamTotal(scope[0]!.team))} PP` : '';

  return (
    <div className="space-y-4">
      <Link to="/farm/zones" className="inline-flex items-center gap-1 text-sm text-muted hover:text-hud"><ArrowLeft size={14} />Zones</Link>
      <PageHeader kicker={`${d.zone.areaName} · niveau ${d.zone.level}${d.zone.dungeon ? ' · donjon' : ''}`} title={d.zone.name} right={<>
        <button type="button" className="btn" onClick={() => reload.mutate()} disabled={reload.isPending} title="Recharger monstres et drops depuis DofusDB"><RefreshCw size={14} className={cx(reload.isPending && 'animate-spin')} /></button>
        <button type="button" className="btn" onClick={() => newSession.mutateAsync().then((r) => { setSel(r.id); setEditing(r.id); })}><Plus size={14} />Saisir une session</button>
        {live?.subareaId === zid
          ? <button type="button" className="btn btn-primary" onClick={() => nav('/farm/session')}><Play size={14} />Session en cours</button>
          : <button type="button" className="btn btn-primary" disabled={!!live} title={live ? 'Une session est déjà en cours ailleurs' : 'Chrono et compteur de combats'}
              onClick={() => startLive.mutateAsync().then(() => nav('/farm/session'))}><Play size={14} />Démarrer le chrono</button>}
      </>} />

      <div className="flex flex-wrap gap-2">
        {d.monsters.map((m) => (
          <span key={m.id} className={cx('chip !gap-2 !rounded-lg border-line !py-1 !pl-1 !pr-2.5 !text-[12px] !font-sans', m.boss && !m.drops.length && 'opacity-50')} title={m.boss && !m.drops.length ? 'Ignoré dans les taux (archimonstre, quête ou caché)' : undefined}>
            <ItemIcon src={m.img} size={26} /><span className="text-text">{m.name}</span><span className="num text-faint">{m.levelMin}{m.levelMax !== m.levelMin && `–${m.levelMax}`}</span>
          </span>
        ))}
      </div>

      {d.sessions.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={`Kamas / heure · ${pp} PP`} value={kamas(ev.kphSim)} color="var(--hud)" sub={`mesuré : ${kamas(ev.kph)}${measuredPP}`} />
          <Stat label={`Kamas / combat · ${pp} PP`} value={kamas(ev.kpiSim)} sub={`mesuré : ${kamas(ev.kpi)}${measuredPP}`} />
          <Stat label="Combats / heure" value={fmt(ev.fightsPerHour, 1)} sub={`${fmt(ev.fights)} combats en ${fmt(ev.hours * 60)} min`} />
          <Stat label="Écoulable / heure" value={kamas(ev.kphSellable)} color="var(--good)" sub="plafonné par les ventes 30 j" />
        </div>
      )}
      {ev.missingPrices > 0 && <Notice tone="warn">{ev.missingPrices} ressource(s) droppée(s) sans prix HDV : elles comptent pour 0.</Notice>}

      {/* historique : un clic sur une ligne affiche ses drops ci-dessous, le crayon ouvre la modification */}
      {d.sessions.length ? (
        <Panel title={`Historique · ${d.sessions.length} session${d.sessions.length > 1 ? 's' : ''}`} className="!px-0 [&>header]:px-4">
          <SessionHistory rows={d.sessions.map((session) => ({ session }))} rates={{ [zid]: rates }} prices={d.prices} settings={settings}
            selected={selected} onSelect={setSel} onEdit={(x) => setEditing(x.id)} total />
        </Panel>
      ) : <p className="text-sm text-muted">Aucune session : démarre le chrono en jeu, ou saisis une session à la main.</p>}

      {editSession && <SessionModal key={editSession.id} session={editSession} title={`Session du ${dateTimeFr(editSession.startedAt)}`}
        onClose={() => setEditing(null)} onDeleted={() => setSel(null)} />}

      <Panel title="Ressources" right={<div className="flex items-center gap-3">
        {hiddenCount > 0 && (
          <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-muted">
            <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />Afficher les masquées ({hiddenCount})
          </label>
        )}
        <HuzAllButton ids={shown.map((i) => i.id)} label="Prix" />
        {session && <AddItem onAdd={(i) => setExtra((x) => (x.some((y) => y.id === i.id) ? x : [...x, i]))} />}
      </div>} className="!px-0 [&>header]:px-4">
        {!shown.length ? <Empty>{items.length ? 'Toutes les ressources sont masquées.' : 'Aucun drop connu pour cette zone.'}</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-line">
                <tr>
                  <Th className="pl-4">Ressource</Th>
                  <Th title="Taux de base DofusDB (moyenne des grades ; plusieurs valeurs si plusieurs monstres)">Taux base</Th>
                  <Th title={`Taux moyen par perso avec ta team actuelle (${pp} PP)`}>Taux team</Th>
                  <Th title={`Prospection pour 100 % (formule ${settings.formula === 'community' ? 'communautaire' : 'PP/100'})`}>PP 100 %</Th>
                  <Th title={session ? 'Quantité droppée pendant la session' : 'Total des sessions'}>Drops</Th>
                  <Th className="!text-sim" title={`Drops estimés avec ta team actuelle (${pp} PP) : chaque ressource suit son propre taux, plafonné à 100 %`}>À {pp} PP</Th>
                  <Th title={`Prix unitaire HDV${settings.server ? ` (${settings.server})` : ''}`}>Prix HDV</Th>
                  <Th>Valeur lot</Th>
                  <Th title="Ventes sur 30 jours à l'HDV">Ventes 30 j</Th>
                  <Th>K / combat</Th>
                  <Th className="pr-4" title="Jours de ventes pour écouler une heure de farm">Écoulement</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {shown.map((it) => {
                  const r = rates[it.id] ?? [];
                  const base = r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
                  const e = ev.items.find((x) => x.itemId === it.id);
                  const p = d.prices[it.id];
                  const pp = base != null ? ppFor100(base, settings.formula) : null;
                  const distinct = [...new Set([...r].sort((a, b) => a - b).map(basePct))];
                  const qty = session ? session.drops[it.id] ?? null : e?.qty ?? 0;
                  const stale = p && daysSince(p.observedAt ?? p.at) > 14;
                  const info = d.info[it.id];
                  const KindIcon = info ? KIND_ICON[info.kind] : null;
                  const isHidden = hidden.has(it.id);
                  return (
                    <tr key={it.id} className={cx('group hover:bg-hud/[0.03]', isHidden && 'opacity-45')}>
                      <Td className="pl-4">
                        <span className="flex items-center gap-2 font-sans">
                          <ItemIcon src={it.img} />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5"><span className="max-w-56 truncate text-text">{it.name}</span>
                              {info && <span className={cx('chip !py-0 !text-[10px]', KIND_STYLE[info.kind])} title={KIND_TIP[info.kind]}>{KindIcon && <KindIcon size={10} />}{info.label}</span>}
                              <SellButton item={it} className="opacity-0 group-hover:opacity-100 focus:opacity-100" />
                              <button type="button" onClick={() => toggleHidden(it.id)} title={isHidden ? 'Réafficher cette ressource' : 'Masquer cette ressource (dans toutes les zones)'}
                                className={cx('ml-0.5 text-faint transition hover:text-hud', !isHidden && 'opacity-0 group-hover:opacity-100 focus:opacity-100')}>
                                {isHidden ? <Eye size={13} /> : <EyeOff size={13} />}
                              </button>
                            </span>
                            <span className="block text-[11px] text-faint">{it.typeName} · niv. {it.level}</span>
                          </span>
                        </span>
                      </Td>
                      <Td className="text-muted">{distinct.length ? distinct.join(' / ') : info?.kind === 'global' ? 'variable' : '—'}</Td>
                      <Td>{base != null ? rate(teamRate(base, team, settings.formula)) : '—'}</Td>
                      <Td className={cx(pp == null && 'text-faint')}>{base == null ? '—' : pp == null ? 'impossible' : fmt(pp)}</Td>
                      <Td className="w-24">{session
                        ? <NumInput value={qty} placeholder="0" onCommit={(v) => saveDrop(it.id, Math.round(v ?? 0))} />
                        : fmt(qty)}</Td>
                      <Td className="text-sim">{e ? fmt(e.qtySim, 1) : '—'}</Td>
                      <Td className="w-32"><span className="flex items-center gap-0.5"><NumInput value={p?.price} placeholder="—" onCommit={(v) => savePrice(it.id, { price: v })} title={priceOrigin(p)} className={cx(stale && '!border-warn/50')} /><HuzButton itemId={it.id} price={p} /></span></Td>
                      <Td><Dual show a={e && e.price != null ? kamas(e.value) : '—'} b={e && e.price != null ? kamas(e.valueSim) : '—'} /></Td>
                      <Td className="w-28"><NumInput value={p?.sales30} placeholder="—" onCommit={(v) => savePrice(it.id, { sales30: v == null ? null : Math.round(v) })} /></Td>
                      <Td><Dual show a={e && e.price != null ? kamas(e.perFight * e.price) : '—'} b={e && e.price != null ? kamas(e.perFightSim * e.price) : '—'} /></Td>
                      <Td className="pr-4">{e?.daysToSell != null
                        ? <span className={cx(e.daysToSell > 1 ? 'text-warn' : 'text-good')} title={`${fmt(e.perHourSim, 1)} / h farmés · ${fmt((e.sales30 ?? 0) / 30, 1)} vendus / jour`}>
                            {e.daysToSell > 1 && <AlertTriangle size={11} className="mr-1 inline" />}{fmt(e.daysToSell, 1)} j
                          </span>
                        : '—'}</Td>
                    </tr>
                  );
                })}
              </tbody>
              {ev.kamas > 0 && (
                <tfoot className="border-t border-line"><tr><Td className="pl-4 font-sans text-muted">Kamas de combat</Td><Td /><Td /><Td /><Td /><Td /><Td /><Td>{kamas(ev.kamas)}</Td><Td /><Td>{kamas(ev.fights ? ev.kamas / ev.fights : 0)}</Td><Td className="pr-4" /></tr></tfoot>
              )}
            </table>
          </div>
        )}
      </Panel>
      <p className="text-[12px] text-faint">
        Taux team : chaque personnage tire ses drops séparément, avec un taux de base × multiplicateur de prospection, plafonné à 100 %.
        Estimation à {pp} PP : drops comptés × (drops attendus de ta team actuelle ÷ ceux de la team de la session), ressource par ressource ;
        un drop déjà proche de 100 % ne progresse presque plus. Même rythme de combats que pendant la mesure. Un prix encadré en orange date de plus de 14 jours.
      </p>
    </div>
  );
}


/** Ajoute une ressource absente des drops connus (Éklâme, drop de zone…). */
function AddItem({ onAdd }: { onAdd: (i: Item) => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Item[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => { api<Item[]>(`/api/items/search?q=${encodeURIComponent(q.trim())}`).then(setRes).catch(() => setRes([])); }, 300);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="relative">
      <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-faint" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ajouter une ressource…" className="!w-56 !py-1 !pl-7 text-[13px]" />
      {res.length > 0 && (
        <ul className="panel absolute right-0 z-20 mt-1 max-h-72 w-72 overflow-auto !bg-panel p-1">
          {res.map((i) => (
            <li key={i.id}>
              <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-hud/10" onClick={() => { onAdd(i); setQ(''); }}>
                <ItemIcon src={i.img} size={22} /><span className="truncate">{i.name}</span><span className="ml-auto text-[11px] text-faint">{i.typeName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
