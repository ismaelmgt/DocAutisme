import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  APPOINTMENT_PURPOSE_LABELS,
  CONSULTATION_TYPE_LABELS,
  type AppointmentSummaryDto,
} from '@paps/shared';
import { useAccessToken, useAgenda, useCancelAppointment } from '../api/hooks';
import { formatLongDateTime } from '../format';
import './AgendaPage.css';

/** L'état d'un rendez-vous, dit en français plutôt qu'en majuscules d'enum. */
const STATUS_LABELS: Record<string, string> = {
  PENDING: 'En attente de confirmation',
  CONFIRMED: 'Confirmé',
  CANCELLED_BY_PARENT: 'Annulé par vous',
  CANCELLED_BY_PRO: 'Annulé par le praticien',
  DECLINED: 'Refusé',
  COMPLETED: 'Terminé',
  NO_SHOW: 'Absence notée',
};

function AppointmentCard({
  appointment,
  onCancel,
}: {
  appointment: AppointmentSummaryDto;
  onCancel?: () => void;
}) {
  const live = appointment.status === 'PENDING' || appointment.status === 'CONFIRMED';

  return (
    <article className={`appt card ${live ? '' : 'appt--past'}`}>
      <header className="appt__head">
        <div>
          <h3 className="appt__when">{formatLongDateTime(appointment.startsAt)}</h3>
          <p className="appt__who">
            {appointment.specialist.displayName} · {appointment.specialist.city}
          </p>
        </div>
        <span
          className={`appt__status ${
            appointment.status === 'CONFIRMED' ? 'is-ok' : live ? 'is-wait' : 'is-off'
          }`}
        >
          {STATUS_LABELS[appointment.status] ?? appointment.status}
        </span>
      </header>

      <p className="appt__meta">
        {APPOINTMENT_PURPOSE_LABELS[appointment.purpose]} ·{' '}
        {CONSULTATION_TYPE_LABELS[appointment.consultationType]} ·{' '}
        {appointment.durationMinutes} min
      </p>

      {appointment.parentNote ? (
        <p className="appt__note">« {appointment.parentNote} »</p>
      ) : null}

      {appointment.cancelReason ? (
        <p className="appt__reason">Motif : {appointment.cancelReason}</p>
      ) : null}

      {onCancel && appointment.cancellable ? (
        <button type="button" className="btn btn--ghost appt__cancel" onClick={onCancel}>
          Annuler ce rendez-vous
        </button>
      ) : null}

      {onCancel && live && !appointment.cancellable ? (
        <p className="appt__late">
          Moins de 24 h : écrivez au praticien pour tout changement.
        </p>
      ) : null}
    </article>
  );
}

/**
 * Les rendez-vous du parent.
 *
 * Même source que l'application mobile : ce qui est réservé ici apparaît
 * là-bas, et inversement.
 */
export function AgendaPage() {
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const { data, isLoading } = useAgenda(connected);
  const cancel = useCancelAppointment();

  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');

  if (!connected) {
    return (
      <p className="agenda__empty">
        Connectez-vous pour retrouver vos rendez-vous.{' '}
        <button type="button" className="agenda__link" onClick={() => navigate('/connexion')}>
          Se connecter
        </button>
      </p>
    );
  }

  const upcoming = data?.upcoming ?? [];
  const past = data?.past ?? [];
  const shown = tab === 'upcoming' ? upcoming : past;

  return (
    <div className="agenda">
      <h1 className="agenda__title">Mes rendez-vous</h1>

      {upcoming.length > 0 ? (
        <section className="agenda__next">
          <p className="label">Prochain rendez-vous</p>
          <strong>{formatLongDateTime(upcoming[0].startsAt)}</strong>
          <span>
            {upcoming[0].specialist.displayName} · {upcoming[0].specialist.title}
          </span>
        </section>
      ) : null}

      <nav className="agenda__tabs">
        <button
          type="button"
          className={`agenda__tab ${tab === 'upcoming' ? 'is-on' : ''}`}
          onClick={() => setTab('upcoming')}
        >
          À venir ({upcoming.length})
        </button>
        <button
          type="button"
          className={`agenda__tab ${tab === 'past' ? 'is-on' : ''}`}
          onClick={() => setTab('past')}
        >
          Passés ({past.length})
        </button>
      </nav>

      {isLoading ? <p className="agenda__empty">Chargement…</p> : null}

      {!isLoading && shown.length === 0 ? (
        <p className="agenda__empty">
          {tab === 'upcoming'
            ? 'Aucun rendez-vous prévu. Trouvez un praticien dans l’annuaire.'
            : 'Aucun rendez-vous passé.'}
        </p>
      ) : null}

      <div className="agenda__list">
        {shown.map((appointment) => (
          <AppointmentCard
            key={appointment.id}
            appointment={appointment}
            onCancel={
              tab === 'upcoming'
                ? () => {
                    const reason = window.prompt(
                      'Motif de l’annulation (facultatif) — le praticien en sera informé.',
                    );
                    if (reason === null) return;
                    cancel.mutate({ id: appointment.id, reason: reason.trim() || undefined });
                  }
                : undefined
            }
          />
        ))}
      </div>
    </div>
  );
}
