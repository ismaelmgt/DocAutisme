import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  APPROACHES,
  APPROACH_LABELS,
  CONSULTATION_TYPES,
  CONSULTATION_TYPE_LABELS,
  SORT_OPTIONS,
  SORT_OPTION_LABELS,
  SPECIALIZATIONS,
  SPECIALIZATION_LABELS,
} from '@paps/shared';
import {
  useAccess,
  useAccessToken,
  useSpecialists,
  useToggleFavorite,
  type DirectoryFilters,
  useMe,
} from '../api/hooks';
import { SpecialistCard } from '../components/SpecialistCard';
import './DirectoryPage.css';
import { Icone } from '../components/Icone';

/**
 * L'annuaire.
 *
 * Reprend la structure du site en production : bandeau, double champ de
 * recherche, filtres rapides, panneau latéral, résultats. Les données viennent
 * de l'API réelle, et la mise en avant payée est annoncée — libellé du tri,
 * badge sur la carte et mention au-dessus des résultats.
 */
export function DirectoryPage() {
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const { data: user } = useMe(connected);
  // Mettre un confrère de côté n'a pas de sens pour un praticien, et aucune
  // page ne lui permettrait de relire cette liste.
  const peutMettreEnFavori = connected && user?.role === 'PARENT';

  const [filters, setFilters] = useState<DirectoryFilters>({ sortBy: 'PREMIUM', page: 1 });
  // Le panneau est permanent sur le site : le bouton « Filtres » le replie,
  // il ne le fait pas apparaître.
  const [panelOpen, setPanelOpen] = useState(true);

  const { data, isLoading, isError } = useSpecialists(filters);
  const { data: access } = useAccess(connected);
  const toggleFavorite = useToggleFavorite();

  const update = (patch: Partial<DirectoryFilters>) =>
    setFilters((current) => ({ ...current, ...patch, page: 1 }));

  /** Nul si l'on ne sait pas encore : mieux vaut se taire qu'annoncer à tort. */
  const unlockedFor = (id: string): boolean | null => {
    if (!connected) return false;
    if (!access) return null;
    return access.subscribed || access.unlockedSpecialistIds.includes(id);
  };

  return (
    <div className="directory">
      <section className="hero">
        <p className="hero__eyebrow">
          <Icone nom="etincelle" /> Plateforme Doc Autiste — autisme enfant
        </p>
        <h1 className="hero__title">
          Trouvez le bon spécialiste autisme près de chez vous
        </h1>
        <p className="hero__lead">
          Recherchez parmi nos praticiens qualifiés (orthophonistes,
          psychomotriciens, ergothérapeutes, éducateurs ABA/PECS,
          pédopsychiatres) géolocalisés en France.
        </p>
        <ul className="hero__features">
          <li>
            <Icone nom="coche" /> Qualifications vérifiées
          </li>
          <li>
            <Icone nom="position" /> Géolocalisation précise
          </li>
          <li>
            <Icone nom="etincelle" /> Approches ABA / PECS / ESDM
          </li>
        </ul>
      </section>

      <section className="searchCard" aria-label="Recherche">
        <div className="search">
        <input
          className="field"
          type="search"
          placeholder="Praticien, méthode (PECS, ABA)…"
          value={filters.q ?? ''}
          onChange={(event) => update({ q: event.target.value || undefined })}
        />
        <input
          className="field"
          type="search"
          placeholder="Ville ou code postal"
          value={filters.location ?? ''}
          onChange={(event) => update({ location: event.target.value || undefined })}
        />
        <select
          className="field"
          value={filters.specialization ?? ''}
          onChange={(event) => update({ specialization: event.target.value || undefined })}
          aria-label="Spécialité"
        >
          <option value="">Toutes spécialités</option>
          {SPECIALIZATIONS.map((value) => (
            <option key={value} value={value}>
              {SPECIALIZATION_LABELS[value]}
            </option>
          ))}
        </select>
          <button
            type="button"
            className="btn btn--ghost search__filters"
            onClick={() => setPanelOpen((open) => !open)}
            aria-expanded={panelOpen}
          >
            Filtres
          </button>
        </div>

        <div className="quick" aria-label="Filtres rapides">
          <span className="quick__label">Filtres rapides :</span>
          {SPECIALIZATIONS.map((value) => (
            <button
              key={value}
              type="button"
              className={`chip ${filters.specialization === value ? 'chip--on' : ''}`}
              onClick={() =>
                update({
                  specialization: filters.specialization === value ? undefined : value,
                })
              }
            >
              {SPECIALIZATION_LABELS[value]}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`chip chip--premium quick__premium ${
            filters.onlyPremium ? 'chip--on' : ''
          }`}
          onClick={() => update({ onlyPremium: filters.onlyPremium ? undefined : true })}
        >
          <Icone nom="etincelle" /> Praticiens Premium uniquement
        </button>
      </section>

      <div className="directory__body">
        {panelOpen ? (
          <aside className="panel card" aria-label="Filtres de recherche">
            <div className="panel__head">
              <h2 className="panel__title">Filtres de recherche</h2>
              <button
                type="button"
                className="panel__reset"
                onClick={() => setFilters({ sortBy: 'PREMIUM', page: 1 })}
              >
                Réinitialiser
              </button>
            </div>

            <fieldset className="panel__group">
              <legend className="panel__legend">Trier par</legend>
              <select
                className="field"
                value={filters.sortBy ?? 'PREMIUM'}
                onChange={(event) => update({ sortBy: event.target.value })}
                aria-label="Ordre d’affichage"
              >
                {SORT_OPTIONS.filter((value) => value !== 'DISTANCE').map((value) => (
                  <option key={value} value={value}>
                    {SORT_OPTION_LABELS[value]}
                  </option>
                ))}
              </select>
            </fieldset>

            {/* Encart de classement : c'est ici que la mise en avant payée est
                nommée, et c'est ce qui la rend licite. */}
            <label className="panel__premium">
              <Icone nom="etincelle" className="panel__premiumIcon" />
              <span className="panel__premiumText">
                <strong>Annonces Premium</strong>
                Priorité de mise en avant
              </span>
              <input
                type="checkbox"
                checked={filters.onlyPremium === true}
                onChange={(event) =>
                  update({ onlyPremium: event.target.checked ? true : undefined })
                }
              />
            </label>

            <fieldset className="panel__group">
              <legend className="panel__legend">Mode de consultation</legend>
              {CONSULTATION_TYPES.map((value) => (
                <label key={value} className="panel__radio">
                  <input
                    type="radio"
                    name="mode"
                    checked={filters.consultationType === value}
                    onChange={() => update({ consultationType: value })}
                    onClick={() =>
                      filters.consultationType === value &&
                      update({ consultationType: undefined })
                    }
                  />
                  <span>{CONSULTATION_TYPE_LABELS[value]}</span>
                </label>
              ))}
            </fieldset>

            <fieldset className="panel__group">
              <legend className="panel__legend">Approches et méthodes</legend>
              <div className="panel__chips">
                {APPROACHES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`chip ${filters.approach === value ? 'chip--on' : ''}`}
                    onClick={() =>
                      update({ approach: filters.approach === value ? undefined : value })
                    }
                  >
                    {APPROACH_LABELS[value]}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="panel__toggle">
              <span className="panel__toggleText">
                <strong>Disponible pour un premier rendez-vous</strong>
                Masque les praticiens en liste d’attente
              </span>
              <input
                type="checkbox"
                role="switch"
                className="panel__switch"
                checked={filters.acceptingOnly === true}
                onChange={(event) =>
                  update({ acceptingOnly: event.target.checked ? true : undefined })
                }
              />
            </label>
          </aside>
        ) : null}

        <section className="results" aria-live="polite">
          <header className="results__head">
            <h2 className="results__count">
              {isLoading ? 'Recherche…' : `${data?.total ?? 0} praticiens disponibles`}
            </h2>
            {filters.sortBy === 'PREMIUM' ? (
              <p className="results__disclosure">
                Priorité aux spécialistes <strong>Premium</strong>
              </p>
            ) : null}
          </header>

          {isError ? (
            <p className="results__empty">
              L’annuaire n’a pas répondu. Vérifiez votre connexion et réessayez.
            </p>
          ) : null}

          {!isLoading && data?.items.length === 0 ? (
            <p className="results__empty">
              Aucun praticien ne correspond. Élargissez la zone ou retirez un filtre.
            </p>
          ) : null}

          <div className="results__grid">
            {(data?.items ?? []).map((specialist) => (
              <SpecialistCard
                key={specialist.id}
                specialist={specialist}
                unlocked={unlockedFor(specialist.id)}
                onOpen={() => navigate(`/praticien/${specialist.id}`)}
                onToggleFavorite={
                  // Le serveur refuse déjà un praticien ; l'interface ne doit
                  // pas lui proposer un geste qui échouerait, ni un favori
                  // qu'aucune page ne lui permettrait de relire.
                  peutMettreEnFavori
                    ? () =>
                        toggleFavorite.mutate({
                          id: specialist.id,
                          isFavorite: specialist.isFavorite,
                        })
                    : undefined
                }
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
