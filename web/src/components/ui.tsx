// Petites briques propres à l'app : champ numérique enregistré à la sortie, icône d'objet, barre de simulation.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FlaskConical, X } from 'lucide-react';
import { Segmented, cx } from 'vibe-design';
import { useMeta, useSaveSettings } from '@/lib/queries';
import type { Settings } from '@shared/types.ts';

/** Nombre affiché dans un champ : chiffres groupés par trois (« 849 998 »), virgule décimale. */
const show = (v: number | null | undefined) => (v == null ? '' : v.toLocaleString('fr-FR', { maximumFractionDigits: 6 }));

/** Champ numérique : on tape librement, la valeur part à la sortie du champ (ou Entrée) si elle a changé. */
export function NumInput({ value, onCommit, placeholder, className, min = 0, step, title, disabled }: {
  value: number | null | undefined; onCommit: (v: number | null) => void; placeholder?: string; className?: string;
  min?: number; step?: number; title?: string; disabled?: boolean;
}) {
  const [draft, setDraft] = useState(show(value));
  const focused = useRef(false);
  const v0 = value ?? null;
  // un rechargement des données ne doit pas effacer ce qu'on est en train de taper
  useEffect(() => { if (!focused.current) setDraft(show(v0)); }, [v0]);
  const commit = () => {
    const t = draft.trim().replace(/\s/g, '').replace(',', '.');
    const v = t === '' ? null : Number(t);
    if (v !== null && (!Number.isFinite(v) || v < min)) { setDraft(show(value)); return; }
    if (v !== (value ?? null)) onCommit(v); else setDraft(show(value));
  };
  return (
    <input type="text" inputMode="decimal" value={draft} placeholder={placeholder} title={title} disabled={disabled} step={step}
      onChange={(e) => setDraft(e.target.value)} onBlur={() => { focused.current = false; commit(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setDraft(show(value)); } }}
      onFocus={(e) => { focused.current = true; e.target.select(); }}
      className={cx('cell', className)} />
  );
}

export function ItemIcon({ src, size = 28 }: { src: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken || src.includes('undefined')) return <span className="inline-block shrink-0 rounded bg-panel-2" style={{ width: size, height: size }} />;
  return <img src={src} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
}

/** Valeur mesurée / simulée côte à côte. */
export function Dual({ a, b, show }: { a: ReactNode; b: ReactNode; show: boolean }) {
  if (!show) return <>{a}</>;
  return <span className="inline-flex flex-col items-end leading-tight"><span>{a}</span><span className="text-sim text-[11px]">{b}</span></span>;
}

/**
 * Barre de simulation : taille de la team (B1 à B8) et prospection de chaque personnage.
 * Les réglages sont gardés côté serveur : la simulation est la même sur toutes les pages.
 */
export function SimBar() {
  const meta = useMeta();
  const save = useSaveSettings();
  const s = meta.data?.settings;
  if (!s) return null;
  const set = (sim: Settings['sim']) => save.mutate({ sim });
  const size = s.sim.pps.length;
  const resize = (n: number) => {
    const pps = Array.from({ length: n }, (_, i) => s.sim.pps[i] ?? s.sim.pps[s.sim.pps.length - 1] ?? 100);
    set({ ...s.sim, pps });
  };
  const all = (pp: number) => set({ ...s.sim, pps: s.sim.pps.map(() => pp) });

  return (
    <div className={cx('panel flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-2.5', s.sim.enabled && '!border-sim/50')}>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={s.sim.enabled} onChange={(e) => set({ ...s.sim, enabled: e.target.checked })} className="accent-[var(--sim)]" />
        <FlaskConical size={15} className={s.sim.enabled ? 'text-sim' : 'text-muted'} />
        <span className={s.sim.enabled ? 'text-sim' : 'text-muted'}>Simuler une team</span>
      </label>
      {s.sim.enabled && (
        <>
          <Segmented label="Taille de la team" value={size} onChange={resize}
            options={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: n, label: `B${n}` }))} />
          <div className="flex items-center gap-1.5">
            <span className="label">PP</span>
            {s.sim.pps.map((pp, i) => (
              <NumInput key={i} value={pp} className="!w-14" title={`Prospection du personnage ${i + 1}`}
                onCommit={(v) => set({ ...s.sim, pps: s.sim.pps.map((x, j) => (j === i ? v ?? 0 : x)) })} />
            ))}
          </div>
          <div className="flex items-center gap-1">
            <span className="label mr-1">Tous à</span>
            {[100, 200, 300, 400].map((pp) => <button key={pp} type="button" className="btn !px-2 !py-0.5 num text-[11px]" onClick={() => all(pp)}>{pp}</button>)}
          </div>
        </>
      )}
    </div>
  );
}

/** En-tête de colonne ; avec `onSort`, un clic trie sur cette colonne (`sorted` : flèche du tri actif). */
export function Th({ children, className, title, onSort, sorted }: {
  children?: ReactNode; className?: string; title?: string; onSort?: () => void; sorted?: 'asc' | 'desc' | null;
}) {
  return (
    <th title={title} aria-sort={sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined}
      className={cx('label whitespace-nowrap px-2 py-2 text-right font-normal first:text-left', className)}>
      {onSort ? (
        <button type="button" onClick={onSort} className={cx('label inline-flex items-center gap-1 hover:text-hud', sorted && '!text-hud')}>
          {children}<span className={cx('text-[10px]', !sorted && 'opacity-30')}>{sorted === 'asc' ? '▲' : '▼'}</span>
        </button>
      ) : children}
    </th>
  );
}
export function Td({ children, className, onClick, title }: { children?: ReactNode; className?: string; onClick?: (e: React.MouseEvent) => void; title?: string }) {
  return <td onClick={onClick} title={title} className={cx('num whitespace-nowrap px-2 py-1.5 text-right text-[13px] first:text-left', className)}>{children}</td>;
}

/** Fenêtre centrée, fermée par Échap ou un clic à côté. */
export function Modal({ title, icon, onClose, children }: { title: string; icon?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  // posée à la racine : un panneau (flou, défilement) ne la coince pas
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel w-full max-w-lg !bg-panel p-5" role="dialog" aria-modal="true" aria-label={title}>
        <div className="mb-4 flex items-center gap-3">
          {icon && <ItemIcon src={icon} size={40} />}
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" className="btn ml-auto !px-2 !py-1" onClick={onClose} title="Fermer (Échap)"><X size={14} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
