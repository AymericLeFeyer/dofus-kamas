// Mes personnages : avatar (skin glissé, sinon pastille de la classe) et données partagées entre les pages.
import { useQuery } from '@tanstack/react-query';
import { cx } from 'vibe-design';
import { api } from '@/lib/api';
import { BREEDS, type Character, type Characters } from '@shared/types.ts';

export const useCharacters = () => useQuery({ queryKey: ['characters'], queryFn: () => api<Characters>('/api/characters') });

/** Teinte propre à chaque classe (pastille quand il n'y a pas de skin). */
const hue = (breed: string) => {
  const i = (BREEDS as readonly string[]).indexOf(breed);
  return i < 0 ? null : Math.round((i * 360) / BREEDS.length);
};
const initials = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').slice(0, 2).toUpperCase();

/** Avatar d'un personnage : son skin s'il en a un, sinon une pastille aux initiales de sa classe (ou de son nom). */
export function CharAvatar({ c, size = 40, className }: { c: Pick<Character, 'name' | 'breed' | 'skin'>; size?: number; className?: string }) {
  if (c.skin) return <img src={c.skin} alt="" width={size} height={size} draggable={false} className={cx('shrink-0 rounded-md bg-panel-2 object-contain', className)} style={{ width: size, height: size }} />;
  const h = hue(c.breed);
  return (
    <span className={cx('num inline-flex shrink-0 items-center justify-center rounded-md font-semibold', className)} title={c.breed || 'Classe non renseignée'}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36), color: h == null ? 'var(--muted)' : `hsl(${h} 70% 82%)`,
        background: h == null ? 'var(--panel-2)' : `linear-gradient(135deg, hsl(${h} 45% 32%), hsl(${h} 50% 20%))` }}>
      {initials(c.breed || c.name)}
    </span>
  );
}

/** Image déposée → data URL WebP réduite à 160 px (le skin reste léger en base). */
export async function shrinkImage(file: Blob, max = 160): Promise<string> {
  // lue en data: (la politique de sécurité du site refuse les images blob:)
  const url = await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(new Error('Image illisible')); r.readAsDataURL(file); });
  const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Image illisible')); i.src = url; });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * k)); canvas.height = Math.max(1, Math.round(img.height * k));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.88);
}
