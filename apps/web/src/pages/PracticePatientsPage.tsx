import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  APPOINTMENT_PURPOSE_LABELS,
  CHILD_NEED_LABELS,
  CONSULTATION_TYPE_LABELS,
  DIAGNOSIS_STATUS_LABELS,
  type PatientSummaryDto,
} from '@paps/shared';
import { useAccessToken, useMe, usePatient, usePatients } from '../api/hooks';
import { formatLongDateTime, formatDateFr } from '../format';
import './PracticeAgendaPage.css';
import './PracticePatientsPage.css';

function dateCourte(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Fiche détaillée, ouverte depuis la liste. */
function Fiche({ parentId, onClose }: { parentId: string; onClose: () => void }) {
  const { data: patient, isPending } = usePatient(parentId);

  if (isPending || !patient) return <p className="pr-vide">Chargement…</p>;

  const profil = patient.profile;

  return (
    <div className="pa-fiche">
      <header className="pa-fiche__tete">
        <div>
          <h2 className="pa-fiche__nom">
            {profil ? `${profil.firstName} ${profil.lastName}` : patient.displayName}
          </h2>
          <p className="pa-fiche__contact">
            {patient.email}
            {patient.phone ? ` · ${patient.phone}` : ''}
          </p>
          {profil?.addressLine ? (
            <p className="pa-fiche__contact">
              {profil.addressLine}, {profil.postalCode} {profil.city}
            </p>
          ) : profil ? (
            <p className="pa-fiche__contact pa-gris">
              {profil.city} · adresse visible seulement pour un rendez-vous à domicile
            </p>
          ) : null}
        </div>
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          Fermer
        </button>
      </header>

      {patient.children.length > 0 ? (
        <section className="pa-bloc">
          <h3 className="pa-bloc__titre">Enfants</h3>
          <div className="pa-enfants">
            {patient.children.map(enfant => (
              <article className="pa-enfant" key={enfant.id}>
                <p className="pa-enfant__nom">
                  {enfant.firstName} <span className="pa-gris">· {enfant.ageLabel}</span>
                </p>
                <p className="pa-gris">Né(e) le {formatDateFr(enfant.birthDate)}</p>
                <p className="pa-gris">{DIAGNOSIS_STATUS_LABELS[enfant.diagnosisStatus]}</p>
                {enfant.needs.length > 0 ? (
                  <p className="pa-gris">
                    {enfant.needs.map(besoin => CHILD_NEED_LABELS[besoin]).join(', ')}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {patient.pathways.length > 0 ? (
        <section className="pa-bloc">
          <h3 className="pa-bloc__titre">Prises en charge</h3>
          <ul className="pa-liste">
            {patient.pathways.map(parcours => (
              <li className="pa-ligne" key={parcours.id}>
                <span>{parcours.child.firstName}</span>
                <span className="pa-gris">{APPOINTMENT_PURPOSE_LABELS[parcours.purpose]}</span>
                <span className="pa-etat">{parcours.statusLabel}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="pa-bloc">
        <h3 className="pa-bloc__titre">Historique des rendez-vous</h3>
        {patient.appointments.length > 0 ? (
          <ul className="pa-liste">
            {patient.appointments.map(rdv => (
              <li className="pa-ligne" key={rdv.id}>
                <span>{formatLongDateTime(rdv.startsAt)}</span>
                <span className="pa-gris">
                  {CONSULTATION_TYPE_LABELS[rdv.consultationType]}
                  {rdv.child ? ` · ${rdv.child.firstName}` : ''}
                </span>
                <span className="pa-etat">{rdv.status}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pa-gris">Aucun rendez-vous enregistré.</p>
        )}
      </section>
    </div>
  );
}

function Carte({ patient, onOpen }: { patient: PatientSummaryDto; onOpen: () => void }) {
  return (
    <article className="pa-carte">
      <div className="pa-carte__corps">
        <p className="pa-carte__nom">{patient.fullName ?? patient.displayName}</p>
        <p className="pa-gris">
          {patient.childrenNames.length > 0
            ? patient.childrenNames.join(', ')
            : 'Aucune fiche enfant'}
          {patient.city ? ` · ${patient.city}` : ''}
        </p>
        <p className="pa-gris">
          {patient.appointmentCount} rendez-vous · {patient.honoredCount} honoré(s) · suivi depuis{' '}
          {dateCourte(patient.firstSeenAt)}
        </p>
        {patient.nextAppointmentAt ? (
          <p className="pa-prochain">Prochain : {formatLongDateTime(patient.nextAppointmentAt)}</p>
        ) : null}
      </div>
      <button type="button" className="btn btn--ghost" onClick={onOpen}>
        Ouvrir
      </button>
    </article>
  );
}

/**
 * Annuaire des patients du praticien.
 *
 * Il ne liste que les familles avec qui un rendez-vous existe : c'est le
 * serveur qui en décide, l'écran n'a aucun filtre à appliquer.
 */
export function PracticePatientsPage() {
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const { data: user } = useMe(connected);
  const estPraticien = user?.role === 'PRO';
  const { data: patients, isPending } = usePatients(estPraticien);
  const [ouvert, setOuvert] = useState<string | null>(null);

  useEffect(() => {
    if (!connected) navigate('/', { replace: true });
  }, [connected, navigate]);

  if (!connected) return null;
  if (user && !estPraticien) {
    return <p className="pr-vide">Cet espace est réservé aux praticiens.</p>;
  }
  if (isPending || !patients) return <p className="pr-vide">Chargement…</p>;

  return (
    <div className="pr">
      <h1 className="pr__titre">Patients</h1>

      {ouvert ? (
        <Fiche parentId={ouvert} onClose={() => setOuvert(null)} />
      ) : patients.length > 0 ? (
        <div className="pa-grille">
          {patients.map(patient => (
            <Carte
              key={patient.parentId}
              patient={patient}
              onOpen={() => setOuvert(patient.parentId)}
            />
          ))}
        </div>
      ) : (
        <p className="pr-vide">
          Aucune famille pour l’instant. Un patient apparaît ici dès qu’un rendez-vous est pris.
        </p>
      )}
    </div>
  );
}
