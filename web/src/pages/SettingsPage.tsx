// Réglages : ta team, la formule de prospection, l'écoulement, DofusDB, et le raccourci clavier du compteur.
import { useState } from 'react';
import { Plus, RefreshCw, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader, Panel, Segmented, ThemePicker, cx, fmt } from 'vibe-design';
import { useAction, useMeta, useSaveSettings } from '@/lib/queries';
import { api } from '@/lib/api';
import { multiplier, teamTotal } from '@shared/farm.ts';
import { HUZ_SERVERS } from '@shared/types.ts';
import { NumInput } from '@/components/ui';
import { dateTimeFr } from '@/lib/format';

export function SettingsPage() {
  const meta = useMeta();
  const save = useSaveSettings();
  const sync = useAction(() => api('/api/sync', 'POST'), 'Zones synchronisées avec DofusDB');
  const s = meta.data?.settings;
  if (!s) return null;
  const team = s.team;
  const setTeam = (t: typeof team) => save.mutate({ team: t });
  const url = `${location.origin}/api/live/fight`;

  return (
    <div className="space-y-4">
      <PageHeader title="Réglages" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Ma team actuelle" right={<span className="text-[12px] text-muted">base de toutes les estimations</span>}>
          <div className="mb-3 flex items-baseline gap-3 rounded-lg border border-line bg-panel-2 px-3 py-2">
            <span className="label">Prospection totale</span>
            <span className="num text-xl font-semibold text-hud">{fmt(teamTotal(team.map((m) => m.pp)))}</span>
            <span className="text-[12px] text-muted">{team.length} perso{team.length > 1 ? 's' : ''} · {fmt(teamTotal(team.map((m) => m.pp)) / team.length)} PP en moyenne</span>
          </div>
          <div className="space-y-1.5">
            {team.map((m, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="num w-5 text-[11px] text-faint">{i + 1}</span>
                <input defaultValue={m.name} key={m.name} className="!py-1 min-w-0 flex-1 text-[13px]" maxLength={40}
                  onBlur={(e) => e.target.value !== m.name && setTeam(team.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <span className="label">PP</span>
                <NumInput value={m.pp} className="!w-20" onCommit={(v) => setTeam(team.map((x, j) => (j === i ? { ...x, pp: v ?? 0 } : x)))} />
                <span className="num w-14 text-right text-[11px] text-muted" title="Multiplicateur de drop">×{fmt(multiplier(m.pp, s.formula), 2)}</span>
                <button type="button" className="btn !px-1.5 !py-0.5 text-[11px]" disabled={team.length <= 1} onClick={() => setTeam(team.filter((_, j) => j !== i))} title="Retirer">−</button>
              </div>
            ))}
            {team.length < 8 && <button type="button" className="btn mt-1" onClick={() => setTeam([...team, { name: `Perso ${team.length + 1}`, pp: team.at(-1)?.pp ?? 100 }])}><Plus size={13} />Ajouter un personnage</button>}
          </div>
        </Panel>

        <Panel title="Calculs">
          <div className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <div className="label">Formule de prospection</div>
              <Segmented label="Formule" size="md" value={s.formula} onChange={(formula) => save.mutate({ formula })}
                options={[{ value: 'community', label: 'Communautaire' }, { value: 'linear', label: 'PP / 100' }]} />
              <p className="text-[12px] text-muted">{s.formula === 'community'
                ? 'm(PP) = 0,74 + 1,755 / (1 + e^((150 − PP) / 85)), au moins 1×, au plus ≈ 2,5×. Formule communautaire, non officielle.'
                : 'Taux × PP / 100 : la règle historique du jeu (100 PP = taux de base).'}</p>
            </div>
            <div className="space-y-1.5">
              <div className="label">Écoulement</div>
              <div className="flex items-center gap-2">
                <NumInput value={Math.round(s.marketShare * 100)} className="!w-20" onCommit={(v) => v && save.mutate({ marketShare: v / 100 })} />
                <span className="text-muted">% des ventes quotidiennes captables</span>
              </div>
              <p className="text-[12px] text-muted">« Écoulable / heure » plafonne chaque ressource à (ventes 30 j ÷ 30) × ce pourcentage : une heure de farm par jour ne vend pas plus que ce que le marché absorbe.</p>
            </div>
            <div className="space-y-1.5">
              <div className="label">Taxe HDV</div>
              <div className="flex items-center gap-2">
                <NumInput value={Math.round(s.hdvTax * 1000) / 10} step={0.5} className="!w-20" onCommit={(v) => v != null && save.mutate({ hdvTax: v / 100 })} />
                <span className="text-muted">% retenus à la vente (brisage et craft FM revente)</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="label">Serveur</div>
              <input defaultValue={s.server} placeholder="ex. Brial" className="!py-1 text-[13px]" maxLength={40} onBlur={(e) => e.target.value !== s.server && save.mutate({ server: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <div className="label">Serveur Huzounet</div>
              <select value={s.huzServer} className="!py-1 text-[13px]" title="HDV communautaire Huzounet lu par les boutons de prix" onChange={(e) => save.mutate({ huzServer: Number(e.target.value) })}>
                {Object.entries(HUZ_SERVERS).sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5"><div className="label">Thème</div><ThemePicker /></div>
          </div>
        </Panel>

        <Panel title="Compteur de combats en jeu">
          <div className="space-y-3 text-sm">
            <p className="text-muted">Pendant une session chrono, chaque appel à cette adresse compte un combat, sans quitter le jeu :</p>
            <div className="flex items-center gap-2">
              <code className="num min-w-0 flex-1 truncate rounded border border-line bg-panel-2 px-2 py-1.5 text-[12px]">POST {url}</code>
              <button type="button" className="btn !px-2" onClick={() => navigator.clipboard.writeText(`curl -s -X POST ${url}`).then(() => toast.success('Commande copiée'))} title="Copier la commande curl"><Copy size={13} /></button>
            </div>
            <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-text/85">
              <li><b>Raccourcis</b> (macOS) : nouveau raccourci → action « Obtenir le contenu de l’URL », adresse ci-dessus, méthode <b>POST</b>.</li>
              <li>Dans les détails du raccourci : « Ajouter un raccourci clavier » (par ex. ⌃⌥ Espace), une touche que Dofus n’utilise pas.</li>
              <li>En jeu, appuie dessus à chaque fin de combat. Le compteur de la page Session suit en direct.</li>
            </ol>
            <p className="text-[12px] text-muted">Autres options : Raycast / Alfred / Hammerspoon (<code className="num">curl -s -X POST {url}</code>), un bouton de Stream Deck, ou le téléphone posé à côté sur la page Session. Pour corriger : POST avec <code className="num">{'{"delta":-1}'}</code>.</p>
          </div>
        </Panel>

        <Panel title="DofusDB" right={<button type="button" className="btn !py-1" onClick={() => sync.mutate()} disabled={sync.isPending}><RefreshCw size={13} className={cx(sync.isPending && 'animate-spin')} />Resynchroniser les zones</button>}>
          <div className="space-y-1 text-sm text-muted">
            <p>{meta.data?.sync.zones ?? 0} zones avec monstres. Dernière synchro : {meta.data?.sync.at ? dateTimeFr(meta.data.sync.at) : 'jamais'}.</p>
            {meta.data?.sync.error && <p className="text-bad">Dernière erreur : {meta.data.sync.error}</p>}
            <p className="text-[12px]">Monstres et drops d’une zone sont chargés à sa première ouverture ; le bouton ↻ d’une zone les recharge après une mise à jour du jeu.</p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
