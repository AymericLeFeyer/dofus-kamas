// Mise en page : le cadre commun de Vibe Design (AppShell).
import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Map, Trophy, Coins, Timer, Settings, History, Hammer, Sparkles } from 'lucide-react';
import { AppShell, SidebarSection, StatusRow, type NavItem } from 'vibe-design';
import { useMeta } from '@/lib/queries';

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const meta = useMeta();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const live = meta.data?.live;
  const sync = meta.data?.sync;

  const nav: NavItem[] = [
    { to: '/farm', label: 'Farm', icon: Map, children: [
      { to: '/farm/zones', label: 'Zones', icon: Map },
      { to: '/farm/classement', label: 'Classement', icon: Trophy },
      { to: '/farm/historique', label: 'Historique', icon: History },
      { to: '/farm/session', label: live ? `Session · ${live.fights} combats` : 'Session', icon: Timer },
    ] },
    { to: '/equipements', label: 'Équipements', short: 'Équip.', icon: Hammer, children: [
      { to: '/equipements/brisage', label: 'Brisage', icon: Hammer },
      { to: '/equipements/craft-fm', label: 'Craft FM Revente', icon: Sparkles },
    ] },
    { to: '/divers', label: 'Divers', icon: Coins, children: [
      { to: '/divers/prix', label: 'Prix HDV', icon: Coins },
    ] },
    // raccourci direct vers la session en cours
    ...(live ? [{ to: '/farm/session', label: `Session · ${live.fights} combats`, short: 'Session', icon: Timer, mobile: 'header' as const }] : []),
    { to: '/reglages', label: 'Réglages', icon: Settings, mobile: 'more', bottom: true },
  ];
  const status = (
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
