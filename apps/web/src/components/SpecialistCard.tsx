import {
  APPROACH_LABELS,
  SPECIALIZATION_LABELS,
  type SpecialistSummary,
} from '@paps/shared';
import './SpecialistCard.css';
import { Icone } from './Icone';

interface Props {
  specialist: SpecialistSummary;
  /** Nul tant qu'on ne sait pas : on n'annonce pas un droit qu'on ignore. */
  unlocked: boolean | null;
  onOpen: () => void;
  onToggleFavorite?: () => void;
}

function initials(name: string): string {
  return name
    .replace(/^(Dr|Mme|M)\.?\s+/i, '')
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** L'API sert « 13 - Bouches-du-Rhône » ; la carte n'affiche que le numéro. */
function departmentCode(department: string): string {
  return department.split(/[\s-]/)[0];
}

/** « Dispo : mardi 26 août », ou l'état réel quand rien n'est publié. */
function availability(specialist: SpecialistSummary): string {
  if (specialist.nextAvailableAt) {
    return new Date(specialist.nextAvailableAt).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }
  return specialist.acceptingNewPatients ? 'aucun créneau publié' : 'liste d’attente';
}

export function SpecialistCard({ specialist, unlocked, onOpen, onToggleFavorite }: Props) {
  const premium = specialist.isPremium;

  return (
    <article className={`sc ${premium ? 'sc--premium' : ''}`}>
      <header className="sc__head">
        <div className="sc__avatar">
          {initials(specialist.displayName)}
          {specialist.acceptingNewPatients ? <span className="sc__dot" /> : null}
        </div>

        <div className="sc__identity">
          <div className="sc__nameRow">
            <h3 className="sc__name">{specialist.displayName}</h3>
            {premium ? (
              <span className="sc__premium">
                <Icone nom="couronne" /> Premium
              </span>
            ) : null}
          </div>
          <p className="sc__job">{SPECIALIZATION_LABELS[specialist.specialization]}</p>
        </div>

        {onToggleFavorite ? (
          <button
            type="button"
            className={`sc__fav ${specialist.isFavorite ? 'is-on' : ''}`}
            onClick={onToggleFavorite}
            aria-label={specialist.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            aria-pressed={specialist.isFavorite}
          >
            {specialist.isFavorite ? '♥' : '♡'}
          </button>
        ) : null}
      </header>

      <p className="sc__bio">« {specialist.bio} »</p>

      <p className="sc__line">
        <Icone nom="position" className="sc__ico" />
        {specialist.city} ({departmentCode(specialist.department)})
      </p>
      <p className="sc__line">
        <Icone nom="horloge" className="sc__ico" />
        Dispo : {availability(specialist)}
      </p>

      <div className="sc__tags">
        {specialist.approaches.map((value) => (
          <span key={value} className="sc__tag">
            {APPROACH_LABELS[value]}
          </span>
        ))}
      </div>

      <footer className="sc__foot">
        <div className="sc__money">
          <p className="sc__rating">
            {specialist.rating === null ? (
              <span className="sc__noRating">Pas encore d’avis</span>
            ) : (
              <>
                <Icone nom="etoile" className="sc__star" />
                <strong>{specialist.rating.toFixed(1)}</strong>
                <span className="sc__count">({specialist.reviewCount} avis)</span>
              </>
            )}
          </p>
          <p className="sc__price">
            <strong>{Math.round(specialist.hourlyRateCents / 100)}€</strong>
            <span> / heure</span>
          </p>
        </div>

        <div className="sc__actions">
          <button
            type="button"
            className={`sc__cta ${unlocked === false ? 'sc__cta--locked' : ''}`}
            onClick={onOpen}
          >
            {unlocked === false ? (
              <>
                <Icone nom="cadenas" /> Coordonnées
              </>
            ) : (
              <>
                <Icone nom="enveloppe" /> Contacter
              </>
            )}
          </button>
          <button
            type="button"
            className="sc__more"
            onClick={onOpen}
            aria-label={`Voir la fiche de ${specialist.displayName}`}
          >
            ›
          </button>
        </div>
      </footer>
    </article>
  );
}
