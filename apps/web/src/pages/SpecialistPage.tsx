import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  APPROACH_LABELS,
  CONSULTATION_TYPE_LABELS,
  SPECIALIZATION_LABELS,
} from '@paps/shared';
import { useAccessToken, useMe, useSpecialist, useToggleFavorite } from '../api/hooks';
import { BookingFlow } from '../components/BookingFlow';
import './SpecialistPage.css';
import { Icone } from '../components/Icone';

const price = (cents: number) => `${Math.round(cents / 100)} € / heure`;

/**
 * Fiche d'un praticien.
 *
 * Tout y est ouvert — présentation, méthodes, lieux, avis, tarif. Seules les
 * coordonnées manquent tant que le parent n'a rien débloqué, et elles ne sont
 * pas masquées : le serveur ne les envoie pas.
 */
export function SpecialistPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;

  const { data: user } = useMe(connected);
  const { data: specialist, isLoading } = useSpecialist(id);
  const toggleFavorite = useToggleFavorite();

  const [tab, setTab] = useState<'about' | 'reviews'>('about');
  const [booking, setBooking] = useState(false);
  const [booked, setBooked] = useState<string | null>(null);

  if (isLoading) return <p className="spec__loading">Chargement…</p>;
  if (!specialist) return <p className="spec__loading">Cette fiche est introuvable.</p>;

  const contact = specialist.contact;
  // Le serveur garde la réservation par `@Roles('PARENT', 'ADMIN')`. On s'aligne
  // dessus plutôt que d'offrir un bouton qui finirait en 403 : un praticien qui
  // consulte la fiche d'un confrère n'a rien à y réserver.
  const peutReserver = !connected || user?.role === 'PARENT' || user?.role === 'ADMIN';

  const locked = specialist.contactLocked;

  return (
    <div className="spec">
      <button type="button" className="spec__back" onClick={() => navigate('/')}>
        ‹ Retour à l’annuaire
      </button>

      <header className="spec__hero">
        <div className="spec__heroTop">
          <h1 className="spec__name">{specialist.displayName}</h1>
          {specialist.isPremium ? <span className="badge-premium">Premium</span> : null}
        </div>
        <p className="spec__job">{specialist.title}</p>
        <p className="spec__meta">
          {specialist.rating === null
            ? 'Pas encore d’avis'
            : `${specialist.rating.toFixed(1)} · ${specialist.reviewCount} avis`}
          {' · '}
          {specialist.city} ({specialist.department})
          {' · '}
          {price(specialist.hourlyRateCents)}
        </p>
        {specialist.verifiedAt ? (
          <p className="spec__verified">Qualification vérifiée</p>
        ) : null}
      </header>

      {booked ? (
        <p className="spec__booked" role="status">
          {booked}
        </p>
      ) : null}

      <section className="spec__cta card">
        <div>
          <p className="label">Prochaine disponibilité</p>
          <strong className="spec__next">
            {specialist.nextAvailableAt
              ? new Date(specialist.nextAvailableAt).toLocaleString('fr-FR', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Aucun créneau publié'}
          </strong>
        </div>

        <div className="spec__ctaButtons">
          {connected && user?.role === 'PARENT' ? (
            <button
              type="button"
              className={`btn btn--ghost ${specialist.isFavorite ? 'is-fav' : ''}`}
              onClick={() =>
                toggleFavorite.mutate({
                  id: specialist.id,
                  isFavorite: specialist.isFavorite,
                })
              }
            >
              {specialist.isFavorite ? '♥ En favori' : '♡ Mettre en favori'}
            </button>
          ) : null}

          {peutReserver ? (
            <button
              type="button"
              className={`btn ${locked ? 'btn--locked' : ''}`}
              disabled={!locked && !specialist.nextAvailableAt}
              onClick={() => {
                if (!connected) navigate('/connexion');
                else if (!locked) setBooking(true);
              }}
            >
              {!connected
                ? 'Se connecter pour réserver'
                : locked
                  ? 'Débloquer pour réserver'
                  : 'Prendre rendez-vous'}
            </button>
          ) : (
            <p className="detail__note">
              La prise de rendez-vous est réservée aux familles.
            </p>
          )}
        </div>
      </section>

      {booking ? (
        <BookingFlow
          specialistId={specialist.id}
          specialistName={specialist.displayName}
          onClose={() => setBooking(false)}
          onBooked={() => {
            setBooking(false);
            setBooked(
              `Rendez-vous enregistré avec ${specialist.displayName}. Vous le retrouvez dans vos rendez-vous.`,
            );
          }}
        />
      ) : null}

      <nav className="spec__tabs" aria-label="Sections de la fiche">
        <button
          type="button"
          className={`spec__tab ${tab === 'about' ? 'is-on' : ''}`}
          onClick={() => setTab('about')}
        >
          Présentation
        </button>
        <button
          type="button"
          className={`spec__tab ${tab === 'reviews' ? 'is-on' : ''}`}
          onClick={() => setTab('reviews')}
        >
          Avis des parents ({specialist.reviewCount})
        </button>
      </nav>

      {tab === 'about' ? (
        <div className="spec__grid">
          <article className="card spec__block">
            <p className="label">À propos</p>
            <p className="spec__bio">{specialist.bio}</p>
            <p className="spec__years">
              {specialist.experienceYears} ans d’expérience ·{' '}
              {SPECIALIZATION_LABELS[specialist.specialization]}
            </p>
          </article>

          <article className="card spec__block">
            <p className="label">Méthodes &amp; outils</p>
            <div className="spec__chips">
              {specialist.approaches.map((value) => (
                <span key={value} className="chip chip--on chip--static">
                  {APPROACH_LABELS[value]}
                </span>
              ))}
            </div>
          </article>

          <article className="card spec__block">
            <p className="label">Lieux d’intervention</p>
            <div className="spec__chips">
              {specialist.consultationTypes.map((value) => {
                // Un mode déclaré sans plage ouverte ne se réserve pas : le
                // dire vaut mieux que de promettre un rendez-vous impossible.
                const bookable = specialist.bookableConsultationTypes.includes(value);
                return (
                  <span
                    key={value}
                    className={`chip chip--static ${bookable ? '' : 'chip--muted'}`}
                    title={bookable ? undefined : 'Aucun créneau publié pour ce mode'}
                  >
                    {CONSULTATION_TYPE_LABELS[value]}
                    {bookable ? null : <span className="spec__noSlot"> · sur demande</span>}
                  </span>
                );
              })}
            </div>
            <p className="spec__accepting">
              {specialist.acceptingNewPatients
                ? 'Accepte de nouveaux patients'
                : 'Liste d’attente'}
            </p>
          </article>

          {contact === null ? (
            <article className="card spec__locked">
              <p className="label">Coordonnées</p>
              <strong className="spec__lockedTitle">Coordonnées à débloquer</strong>
              <p className="spec__lockedBody">
                Téléphone, adresse et e-mail de {specialist.displayName}. Le
                déblocage ouvre aussi la prise de rendez-vous. Le reste de
                l’annuaire vous reste accessible librement.
              </p>
            </article>
          ) : (
            <article className="card spec__block">
              <p className="label">Coordonnées</p>
              <p className="spec__contact">
                {contact.phone ? (
                  <a href={`tel:${contact.phone}`}>{contact.phone}</a>
                ) : null}
                {contact.mobile ? (
                  <a href={`tel:${contact.mobile}`}>{contact.mobile}</a>
                ) : null}
              </p>
              <p className="spec__contact">{contact.email}</p>
              <p className="spec__contact">
                {contact.addressLine}, {contact.postalCode} {specialist.city}
              </p>
            </article>
          )}
        </div>
      ) : (
        <div className="spec__reviews">
          {specialist.reviews.length === 0 ? (
            <p className="spec__loading">Aucun avis publié pour le moment.</p>
          ) : (
            specialist.reviews.map((review) => (
              <article key={review.id} className="card spec__review">
                <p className="spec__reviewHead">
                  <Icone nom="etoile" /> {review.rating} · {review.authorDisplayName}
                </p>
                <p className="spec__reviewBody">{review.comment}</p>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}
