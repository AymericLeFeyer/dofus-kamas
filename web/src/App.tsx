import { Navigate, Route, Routes, useParams } from 'react-router';
import { Layout } from './components/Layout';
import { Zones } from './pages/Zones';
import { Zone } from './pages/Zone';
import { Ranking } from './pages/Ranking';
import { Prices } from './pages/Prices';
import { Live } from './pages/Live';
import { SettingsPage } from './pages/SettingsPage';
import { HistoryPage } from './pages/HistoryPage';
import { Breaking } from './pages/Breaking';
import { Pets } from './pages/Pets';
import { PetCandidatesPage } from './pages/PetCandidates';
import { OnSale } from './pages/OnSale';
import { SalesHistory } from './pages/SalesHistory';
import { CharactersPage } from './pages/CharactersPage';

/** Anciennes adresses (avant les sections Farm / Équipements / Divers). */
function OldZone() { return <Navigate to={`/farm/zones/${useParams().id}`} replace />; }

export function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/farm/zones" replace />} />
        <Route path="/farm" element={<Navigate to="/farm/zones" replace />} />
        <Route path="/farm/zones" element={<Zones />} />
        <Route path="/farm/zones/:id" element={<Zone />} />
        <Route path="/farm/classement" element={<Ranking />} />
        <Route path="/farm/historique" element={<HistoryPage />} />
        <Route path="/farm/session" element={<Live />} />
        <Route path="/equipements" element={<Navigate to="/equipements/brisage" replace />} />
        <Route path="/equipements/brisage" element={<Breaking />} />
        <Route path="/familiers" element={<Navigate to="/familiers/nourriture" replace />} />
        <Route path="/familiers/nourriture" element={<Pets />} />
        <Route path="/familiers/candidats" element={<PetCandidatesPage />} />
        <Route path="/equipements/familiers" element={<Navigate to="/familiers/nourriture" replace />} />
        <Route path="/hdv" element={<Navigate to="/hdv/marche" replace />} />
        <Route path="/hdv/marche" element={<Prices />} />
        <Route path="/hdv/en-vente" element={<OnSale />} />
        <Route path="/hdv/ventes" element={<SalesHistory />} />
        <Route path="/divers" element={<Navigate to="/divers/personnages" replace />} />
        <Route path="/divers/personnages" element={<CharactersPage />} />
        <Route path="/divers/prix" element={<Navigate to="/hdv/marche" replace />} />
        <Route path="/reglages" element={<SettingsPage />} />
        <Route path="/zones/:id" element={<OldZone />} />
        <Route path="/classement" element={<Navigate to="/farm/classement" replace />} />
        <Route path="/historique" element={<Navigate to="/farm/historique" replace />} />
        <Route path="/session" element={<Navigate to="/farm/session" replace />} />
        <Route path="/prix" element={<Navigate to="/hdv/marche" replace />} />
        <Route path="*" element={<Navigate to="/farm/zones" replace />} />
      </Routes>
    </Layout>
  );
}
