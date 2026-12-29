import { useNavigate } from 'react-router-dom';
import { useAccess, useAccessToken, useFavorites, useToggleFavorite } from '../api/hooks';
import { SpecialistCard } from '../components/SpecialistCard';
import './FavoritesPage.css';

/** Les praticiens mis de côté, sur la même liste que l'application mobile. */
export function FavoritesPage() {
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;

  const { data, isLoading } = useFavorites(connected);
  const { data: access } = useAccess(connected);
  const toggleFavorite = useToggleFavorite();

  const unlockedFor = (id: string): boolean | null => {
    if (!connected) return false;
    if (!access) return null;
    return access.subscribed || access.unlockedSpecialistIds.includes(id);
  };

  if (!connected) {
    return (
      <p className="favorites__empty">
        Connectez-vous pour retrouver vos praticiens favoris.{' '}
        <button type="button" className="favorites__link" onClick={() => navigate('/connexion')}>
          Se connecter
        </button>
      </p>
    );
  }

  return (
    <div className="favorites">
      <h1 className="favorites__title">Mes favoris</h1>
      <p className="favorites__lead">
        Les praticiens que vous avez mis de côté. Cette liste n’est visible que
        de vous.
      </p>

      {isLoading ? <p className="favorites__empty">Chargement…</p> : null}

      {!isLoading && (data ?? []).length === 0 ? (
        <p className="favorites__empty">
          Aucun favori pour le moment. Touchez le cœur sur une fiche pour
          l’ajouter ici.
        </p>
      ) : null}

      <div className="favorites__grid">
        {(data ?? []).map((specialist) => (
          <SpecialistCard
            key={specialist.id}
            specialist={specialist}
            unlocked={unlockedFor(specialist.id)}
            onOpen={() => navigate(`/praticien/${specialist.id}`)}
            onToggleFavorite={() =>
              toggleFavorite.mutate({ id: specialist.id, isFavorite: specialist.isFavorite })
            }
          />
        ))}
      </div>
    </div>
  );
}
