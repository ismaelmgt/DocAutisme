import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  APPOINTMENT_PURPOSE_LABELS,
  CONSULTATION_TYPE_LABELS,
  type PracticeAppointmentDto,
} from '@paps/shared';
import { ApiError } from '../api/client';
import {
  PRACTICE_WINDOW_DAYS,
  useAccessToken,
  useAppointmentOutcome,
  useConfirmAppointment,
  useDeclineAppointment,
  useMe,
  usePracticeAgenda,
  useSetAutoConfirm,
} from '../api/hooks';
import { formatLongDateTime } from '../format';
import './PracticeAgendaPage.css';

function heure(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function jourIso(decalage: number): string {
  const date = new Date();
  date.setDate(date.getDate() + decalage);
  return date.toISOString().slice(0, 10);
}

/** Ce que le praticien doit savoir d'un rendez-vous, sans ouvrir la fiche. */
function Ligne({
  rdv,
  children,
}: {
  rdv: PracticeAppointmentDto;
  children?: React.ReactNode;
}) {
  return (
    <article className="pr-rdv">
      <div className="pr-rdv__corps">
        <p className="pr-rdv__quand">{formatLongDateTime(rdv.startsAt)}</p>
        <p className="pr-rdv__qui">
          {rdv.parent.displayName}
          {rdv.child ? ` · ${rdv.child.firstName}, ${rdv.child.ageLabel}` : ''}
        </p>
        <p className="pr-rdv__quoi">
          {APPOINTMENT_PURPOSE_LABELS[rdv.purpose]} ·{' '}
          {CONSULTATION_TYPE_LABELS[rdv.consultationType]} · {rdv.durationMinutes} min
        </p>
        {rdv.parentNote ? <p className="pr-rdv__note">« {rdv.parentNote} »</p> : null}
      </div>
      {children ? <div className="pr-rdv__gestes">{children}</div> : null}
    </article>
  );
}

/**
 * Agenda du praticien.
 *
 * Trois blocs, dans l'ordre de ce qui réclame une action : les demandes à
 * confirmer, les séances passées dont l'issue n'a pas été constatée, puis les
 * journées à venir. C'est le serveur qui fait ce tri — l'écran n'invente rien.
 */
export function PracticeAgendaPage() {
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const { data: user } = useMe(connected);

  const [from, to] = useMemo(() => [jourIso(0), jourIso(PRACTICE_WINDOW_DAYS)], []);
  const estPraticien = user?.role === 'PRO';
  const { data: agenda, isPending } = usePracticeAgenda(estPraticien, from, to);

  const confirmer = useConfirmAppointment();
  const refuser = useDeclineAppointment();
  const qualifier = useAppointmentOutcome();
  const autoConfirm = useSetAutoConfirm();
  const [erreur, setErreur] = useState<string | null>(null);
  // Rendez-vous dont l'annulation est en cours de saisie, et son motif : le
  // parent reçoit ce motif dans sa notification, il ne s'invente pas.
  const [annulation, setAnnulation] = useState<string | null>(null);
  const [motif, setMotif] = useState('');

  useEffect(() => {
    if (!connected) navigate('/', { replace: true });
  }, [connected, navigate]);

  if (!connected) return null;
  if (user && !estPraticien) {
    return <p className="pr-vide">Cet espace est réservé aux praticiens.</p>;
  }
  if (isPending || !agenda) return <p className="pr-vide">Chargement…</p>;

  const auMoinsUnJour = agenda.days.some(jour => jour.appointments.length > 0);
  const echec = (cause: unknown) =>
    setErreur(cause instanceof ApiError ? cause.message : 'Le geste n’a pas abouti.');

  return (
    <div className="pr">
      <header className="pr__tete">
        <h1 className="pr__titre">Agenda</h1>
        <label className="pr__bascule">
          <input
            type="checkbox"
            checked={agenda.autoConfirm}
            disabled={autoConfirm.isPending}
            onChange={event => autoConfirm.mutate(event.target.checked)}
          />
          <span>Confirmer automatiquement</span>
        </label>
      </header>

      {erreur ? <p className="pr-err">{erreur}</p> : null}

      {agenda.pending.length > 0 ? (
        <section className="pr__bloc">
          <h2 className="pr__h2">
            À confirmer <span className="pr__compte">{agenda.pending.length}</span>
          </h2>
          {agenda.pending.map(rdv => (
            <Ligne key={rdv.id} rdv={rdv}>
              <button
                type="button"
                className="btn"
                disabled={confirmer.isPending}
                onClick={() => confirmer.mutate(rdv.id, { onError: echec })}
              >
                Confirmer
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                disabled={refuser.isPending}
                onClick={() => refuser.mutate({ id: rdv.id }, { onError: echec })}
              >
                Refuser
              </button>
            </Ligne>
          ))}
        </section>
      ) : null}

      {agenda.toQualify.length > 0 ? (
        <section className="pr__bloc">
          <h2 className="pr__h2">
            Séances à constater <span className="pr__compte">{agenda.toQualify.length}</span>
          </h2>
          <p className="pr__aide">
            L’heure est passée. Dire ce qui s’est produit clôt la séance et met à jour le suivi.
          </p>
          {agenda.toQualify.map(rdv => (
            <Ligne key={rdv.id} rdv={rdv}>
              <button
                type="button"
                className="btn"
                disabled={qualifier.isPending}
                onClick={() =>
                  qualifier.mutate({ id: rdv.id, outcome: 'HONORED' }, { onError: echec })
                }
              >
                Séance faite
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                disabled={qualifier.isPending}
                onClick={() =>
                  qualifier.mutate({ id: rdv.id, outcome: 'NO_SHOW' }, { onError: echec })
                }
              >
                Absent
              </button>
            </Ligne>
          ))}
        </section>
      ) : null}

      <section className="pr__bloc">
        <h2 className="pr__h2">Les {PRACTICE_WINDOW_DAYS} prochains jours</h2>
        {auMoinsUnJour ? (
          agenda.days
            .filter(jour => jour.appointments.length > 0)
            .map(jour => (
              <div className="pr-jour" key={jour.date}>
                <h3 className="pr-jour__titre">{jour.label}</h3>
                <ul className="pr-jour__liste">
                  {jour.appointments.map(rdv => (
                    <li className="pr-jour__ligne" key={rdv.id}>
                      <div className="pr-jour__haut">
                        <span className="pr-jour__heure">{heure(rdv.startsAt)}</span>
                        <span className="pr-jour__qui">
                          {rdv.parent.displayName}
                          {rdv.child ? ` · ${rdv.child.firstName}` : ''}
                        </span>
                        <span className="pr-jour__mode">
                          {CONSULTATION_TYPE_LABELS[rdv.consultationType]}
                        </span>
                        {rdv.status === 'PENDING' || rdv.status === 'CONFIRMED' ? (
                          <button
                            type="button"
                            className="pr-jour__annuler"
                            onClick={() => {
                              setMotif('');
                              setAnnulation(annulation === rdv.id ? null : rdv.id);
                            }}
                          >
                            {annulation === rdv.id ? 'Fermer' : 'Annuler'}
                          </button>
                        ) : null}
                      </div>

                      {annulation === rdv.id ? (
                        <div className="pr-annul">
                          <p className="pr-annul__avis">
                            {rdv.parent.displayName} en sera prévenu par notification et par
                            courriel, avec le motif que vous indiquez.
                          </p>
                          <label className="pr-annul__champ">
                            <span className="label">Motif (facultatif)</span>
                            <input
                              className="field"
                              type="text"
                              value={motif}
                              onChange={event => setMotif(event.target.value)}
                              placeholder="Empêchement de dernière minute"
                            />
                          </label>
                          <button
                            type="button"
                            className="btn btn--danger"
                            disabled={refuser.isPending}
                            onClick={() =>
                              refuser.mutate(
                                { id: rdv.id, reason: motif.trim() || undefined },
                                { onSuccess: () => setAnnulation(null), onError: echec },
                              )
                            }
                          >
                            {refuser.isPending ? 'Annulation…' : 'Confirmer l’annulation'}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))
        ) : (
          <p className="pr-vide">
            Aucun rendez-vous sur cette période. Vos créneaux se règlent dans
            «&nbsp;Disponibilités&nbsp;».
          </p>
        )}
      </section>
    </div>
  );
}
