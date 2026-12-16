// Mise en page : le cadre commun de Vibe Design (AppShell).
import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Map, Trophy, Coins, Timer, Settings, History, Hammer, PawPrint, Bone, Tags, ChartColumn, Users } from 'lucide-react';
import { AppShell, SidebarSection, StatusRow, type NavItem } from 'vibe-design';
import { useMeta } from '@/lib/queries';

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const meta = useMeta();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const live = meta.data?.live;
  const sync = meta.data?.sync;

  // menu en familles (titre de section devant la première entrée de chaque famille), comme Creator Studio
  const nav: NavItem[] = [
    { to: '/farm/zones', label: 'Zones', icon: Map, group: 'Farm' },
    { to: '/farm/classement', label: 'Classement', icon: Trophy, group: 'Farm' },
    { to: '/farm/historique', label: 'Historique', icon: History, group: 'Farm', mobile: 'more' },
    { to: '/farm/session', label: live ? `Session · ${live.fights} combats` : 'Session', short: 'Session', icon: Timer, group: 'Farm', mobile: live ? 'bar' : 'more' },
    { to: '/equipements/brisage', label: 'Brisage', icon: Hammer, group: 'Équipements' },
    // Craft FM Revente (pages/CraftFm.tsx) : retiré du menu le temps de revoir son fonctionnement
    { to: '/familiers/nourriture', label: 'Nourriture', icon: Bone, group: 'Familiers' },
    { to: '/familiers/candidats', label: 'Candidats', icon: PawPrint, group: 'Familiers' },
    { to: '/hdv/marche', label: 'Marché', icon: Coins, group: 'Hôtel des ventes', mobile: 'more' },
    { to: '/hdv/en-vente', label: 'En vente', icon: Tags, group: 'Hôtel des ventes', mobile: 'more' },
    { to: '/hdv/ventes', label: 'Historique des ventes', short: 'Ventes', icon: ChartColumn, group: 'Hôtel des ventes', mobile: 'more' },
    { to: '/divers/personnages', label: 'Mes personnages', short: 'Persos', icon: Users, group: 'Divers', mobile: 'more' },
    { to: '/reglages', label: 'Réglages', icon: Settings, mobile: 'more', bottom: true },
  ];  const status = (
    <SidebarSection title="État">
      <StatusRow label="Session" value={live ? `${live.fights} combats` : 'aucune'} tone={live ? (live.runningSince ? 'good' : 'warn') : 'off'} pulse={!!live?.runningSince} />
      <StatusRow label="DofusDB" value={sync?.running ? 'synchro…' : sync?.error ? 'erreur' : `${sync?.zones ?? 0} zones`} tone={sync?.error ? 'bad' : sync?.running ? 'warn' : 'good'} />
    </SidebarSection>
  );

  return (
    <AppShell brand={{ name: 'Dofus Kamas', tagline: 'farm · brisage · craft', icon: '/farm.svg' }} nav={nav} sidebar={status}>
      {children}
    </AppShell>
  );
}
