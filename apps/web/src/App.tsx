import { Navigate, Route, Routes, Link } from 'react-router-dom';
import { Header } from './components/Header';
import { DirectoryPage } from './pages/DirectoryPage';
import { SignInPage } from './pages/SignInPage';
import { SpecialistPage } from './pages/SpecialistPage';
import { AgendaPage } from './pages/AgendaPage';
import { FavoritesPage } from './pages/FavoritesPage';
import { SettingsPage } from './pages/SettingsPage';
import { PracticeAgendaPage } from './pages/PracticeAgendaPage';
import { PracticePatientsPage } from './pages/PracticePatientsPage';
import { PracticeAvailabilityPage } from './pages/PracticeAvailabilityPage';
import { PracticeProfilePage } from './pages/PracticeProfilePage';
import { MessagesPage } from './pages/MessagesPage';
import { GoogleReturnPage } from './pages/GoogleReturnPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ShareInvitePage } from './pages/ShareInvitePage';
import { useAccessToken, useMe } from './api/hooks';
import './App.css';

/**
 * Coquille du site.
 *
 * Le bandeau de navigation connaît l'identité ; les pages se contentent de
 * leur sujet. Aucune route n'est fermée à un visiteur : l'annuaire se
 * consulte sans compte, ce sont les coordonnées et la réservation qui
 * demandent un droit.
 */
export function App() {
  const connected = useAccessToken() !== null;
  const { data: user } = useMe(connected);

  return (
    <div className="shell">
      <Header user={user ?? null} />

      <main className="shell__main">
        <Routes>
          <Route path="/" element={<DirectoryPage />} />
          <Route path="/praticien/:id" element={<SpecialistPage />} />
          <Route path="/favoris" element={<FavoritesPage />} />
          <Route path="/rendez-vous" element={<AgendaPage />} />
          <Route path="/connexion" element={<SignInPage />} />
          <Route path="/parametres" element={<SettingsPage />} />
          <Route path="/praticien/agenda" element={<PracticeAgendaPage />} />
          <Route path="/praticien/patients" element={<PracticePatientsPage />} />
          <Route path="/praticien/disponibilites" element={<PracticeAvailabilityPage />} />
          <Route path="/praticien/fiche" element={<PracticeProfilePage />} />
          <Route path="/messages" element={<MessagesPage />} />
          <Route path="/messages/:id" element={<MessagesPage />} />
          <Route path="/retour-google" element={<GoogleReturnPage />} />
          <Route path="/confidentialite" element={<PrivacyPage />} />
          <Route path="/partage-agenda/:token" element={<ShareInvitePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <footer className="shell__foot">
        <p>
          Doc Autiste — annuaire de praticiens spécialisés dans l’accompagnement
          des enfants avec un trouble du spectre de l’autisme.
        </p>
        <p className="shell__legal">
          Classement : les praticiens abonnés Premium apparaissent en premier
          dans l’ordre d’affichage recommandé.
        </p>
        <p className="legal__liens">
          <Link to="/confidentialite">Politique de confidentialité</Link>
        </p>
      </footer>

    </div>
  );
}
