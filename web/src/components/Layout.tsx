// Mise en page : le cadre commun de Vibe Design (AppShell).
import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Map, Trophy, Coins, Timer, Settings, History } from 'lucide-react';
import { AppShell, SidebarSection, StatusRow, type NavItem } from 'vibe-design';
import { useMeta } from '@/lib/queries';

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const meta = useMeta();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const live = meta.data?.live;
  const sync = meta.data?.sync;

  const nav: NavItem[] = [
    { to: '/', label: 'Zones', icon: Map, end: true },
    { to: '/classement', label: 'Classement', icon: Trophy },
    { to: '/prix', label: 'Prix HDV', icon: Coins },
    { to: '/historique', label: 'Historique', icon: History, mobile: 'more' },
    { to: '/session', label: live ? `Session · ${live.fights} combats` : 'Session', short: 'Session', icon: Timer },
    { to: '/reglages', label: 'Réglages', icon: Settings, mobile: 'more', bottom: true },
  ];

  const status = (
    <SidebarSection title="État">
      <StatusRow label="Session" value={live ? `${live.fights} combats` : 'aucune'} tone={live ? (live.runningSince ? 'good' : 'warn') : 'off'} pulse={!!live?.runningSince} />
      <StatusRow label="DofusDB" value={sync?.running ? 'synchro…' : sync?.error ? 'erreur' : `${sync?.zones ?? 0} zones`} tone={sync?.error ? 'bad' : sync?.running ? 'warn' : 'good'} />
    </SidebarSection>
  );

  return (
    <AppShell brand={{ name: 'Dofus Farm', tagline: 'kamas par heure', icon: '/farm.svg' }} nav={nav} sidebar={status}>
      {children}
    </AppShell>
  );
}
