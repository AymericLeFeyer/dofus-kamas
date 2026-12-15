import { Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { Zones } from './pages/Zones';
import { Zone } from './pages/Zone';
import { Ranking } from './pages/Ranking';
import { Prices } from './pages/Prices';
import { Live } from './pages/Live';
import { SettingsPage } from './pages/SettingsPage';
import { HistoryPage } from './pages/HistoryPage';

export function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Zones />} />
        <Route path="/zones/:id" element={<Zone />} />
        <Route path="/classement" element={<Ranking />} />
        <Route path="/prix" element={<Prices />} />
        <Route path="/historique" element={<HistoryPage />} />
        <Route path="/session" element={<Live />} />
        <Route path="/reglages" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
