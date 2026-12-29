import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CONSULTATION_TYPES,
  CONSULTATION_TYPE_LABELS,
  SLOT_DURATIONS,
  WEEKDAY_LABELS,
  type ConsultationType,
} from '@paps/shared';
import { ApiError } from '../api/client';
import {
  useAccessToken,
  useAvailability,
  useAvailabilityExceptions,
  useCreateAvailability,
  useCreateException,
  useDeleteAvailability,
  useDeleteException,
  useMe,
} from '../api/hooks';
import './PracticeAgendaPage.css';
import './PracticeAvailabilityPage.css';

const JOURS = [1, 2, 3, 4, 5, 6, 7] as const;

/** « 09:00 » → 540. Rend null si l'heure est incomplète. */
function enMinutes(heure: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(heure);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function message(cause: unknown): string {
  return cause instanceof ApiError ? cause.message : 'L’enregistrement a échoué.';
}

/**
 * Disponibilités du praticien.
 *
 * Deux objets distincts, et c'est volontaire : une **plage** se répète chaque
 * semaine, une **exception** vise une date précise — une fermeture le plus
 * souvent, une ouverture ponctuelle parfois. Les créneaux ne sont jamais
 * stockés : le serveur les calcule à partir des plages, moins les exceptions et
 * les rendez-vous déjà pris.
 */
export function PracticeAvailabilityPage() {
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const { data: user } = useMe(connected);
  const estPraticien = user?.role === 'PRO';

  const { data: regles } = useAvailability(estPraticien);
  const { data: exceptions } = useAvailabilityExceptions(estPraticien);
  const creerRegle = useCreateAvailability();
  const supprimerRegle = useDeleteAvailability();
  const creerException = useCreateException();
  const supprimerException = useDeleteException();

  const [jour, setJour] = useState<number>(1);
  const [debut, setDebut] = useState('09:00');
  const [fin, setFin] = useState('12:00');
  const [mode, setMode] = useState<ConsultationType>('CABINET');
  const [duree, setDuree] = useState<number>(45);
  const [pause, setPause] = useState<number>(0);
  const [erreur, setErreur] = useState<string | null>(null);

  const [forme, setForme] = useState<'journee' | 'periode' | 'chaqueSemaine'>('journee');
  const [dateFermeture, setDateFermeture] = useState('');
  const [dateFin, setDateFin] = useState('');
  const [joursFermes, setJoursFermes] = useState<number[]>([]);
  const [motif, setMotif] = useState('');
  const [erreurException, setErreurException] = useState<string | null>(null);

  useEffect(() => {
    if (!connected) navigate('/', { replace: true });
  }, [connected, navigate]);

  if (!connected) return null;
  if (user && !estPraticien) {
    return <p className="pr-vide">Cet espace est réservé aux praticiens.</p>;
  }

  const ajouterPlage = (event: FormEvent) => {
    event.preventDefault();
    setErreur(null);
    const startMinute = enMinutes(debut);
    const endMinute = enMinutes(fin);
    if (startMinute === null || endMinute === null) {
      setErreur('Heures attendues au format HH:MM.');
      return;
    }
    creerRegle.mutate(
      { weekday: jour, startMinute, endMinute, consultationType: mode, slotMinutes: duree, breakMinutes: pause },
      { onError: cause => setErreur(message(cause)) },
    );
  };

  const fermer = (event: FormEvent) => {
    event.preventDefault();
    setErreurException(null);
    if (!dateFermeture) {
      setErreurException('Choisissez une date de début.');
      return;
    }
    if (forme !== 'journee' && !dateFin) {
      setErreurException('Indiquez jusqu’à quand.');
      return;
    }
    if (forme === 'chaqueSemaine' && joursFermes.length === 0) {
      setErreurException('Choisissez au moins un jour de la semaine.');
      return;
    }

    creerException.mutate(
      {
        date: dateFermeture,
        isOpening: false,
        reason: motif.trim() || undefined,
        ...(forme !== 'journee' ? { until: dateFin } : {}),
        ...(forme === 'chaqueSemaine' ? { weekdays: joursFermes } : {}),
      },
      {
        onSuccess: () => {
          setDateFermeture('');
          setDateFin('');
          setJoursFermes([]);
          setMotif('');
        },
        onError: cause => setErreurException(message(cause)),
      },
    );
  };

  const basculerJour = (jour: number) =>
    setJoursFermes(precedent =>
      precedent.includes(jour) ? precedent.filter(j => j !== jour) : [...precedent, jour],
    );

  const creneauxParSemaine = (regles ?? []).reduce((total, r) => total + r.slotsPerWeek, 0);

  return (
    <div className="pr">
      <h1 className="pr__titre">Disponibilités</h1>
      <p className="pr__aide">
        Une plage se répète chaque semaine. Les créneaux en sont déduits, moins vos fermetures et
        les rendez-vous déjà pris — rien n’est figé à l’avance.
      </p>

      <section className="pr__bloc">
        <h2 className="pr__h2">
          Mes plages hebdomadaires
          {regles && regles.length > 0 ? (
            <span className="pr__compte">{creneauxParSemaine} créneaux / semaine</span>
          ) : null}
        </h2>

        {regles && regles.length > 0 ? (
          <ul className="dispo__grille">
            {regles.map(regle => (
              <li className="dispo__carte" key={regle.id}>
                <div className="dispo__carte-tete">
                  <span className="dispo__jour">{regle.weekdayLabel}</span>
                  <button
                    type="button"
                    className="dispo__retirer"
                    onClick={() => supprimerRegle.mutate(regle.id)}
                  >
                    Retirer
                  </button>
                </div>
                <span className="dispo__plage">{regle.rangeLabel}</span>
                <span className="dispo__mode">
                  {CONSULTATION_TYPE_LABELS[regle.consultationType]}
                </span>
                <span className="dispo__detail">
                  {regle.slotMinutes} min
                  {regle.breakMinutes > 0 ? ` + ${regle.breakMinutes} min de pause` : ''} ·{' '}
                  {regle.slotsPerWeek} créneaux par semaine
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pr-vide">
            Aucune plage. Tant qu’il n’y en a pas, aucun créneau n’est proposé aux familles.
          </p>
        )}

        <form className="dispo__form" onSubmit={ajouterPlage}>
          <h3 className="dispo__form-titre">Ajouter une plage</h3>
          <div className="dispo__champs">
            <label className="dispo__champ">
              <span className="label">Jour</span>
              <select className="field" value={jour} onChange={e => setJour(Number(e.target.value))}>
                {JOURS.map(j => (
                  <option key={j} value={j}>
                    {WEEKDAY_LABELS[j]}
                  </option>
                ))}
              </select>
            </label>
            <label className="dispo__champ dispo__champ--court">
              <span className="label">De</span>
              <input className="field" type="time" value={debut} onChange={e => setDebut(e.target.value)} />
            </label>
            <label className="dispo__champ dispo__champ--court">
              <span className="label">À</span>
              <input className="field" type="time" value={fin} onChange={e => setFin(e.target.value)} />
            </label>
            <label className="dispo__champ">
              <span className="label">Lieu</span>
              <select
                className="field"
                value={mode}
                onChange={e => setMode(e.target.value as ConsultationType)}
              >
                {CONSULTATION_TYPES.map(type => (
                  <option key={type} value={type}>
                    {CONSULTATION_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </label>
            <label className="dispo__champ">
              <span className="label">Durée</span>
              <select className="field" value={duree} onChange={e => setDuree(Number(e.target.value))}>
                {SLOT_DURATIONS.map(d => (
                  <option key={d} value={d}>
                    {d} min
                  </option>
                ))}
              </select>
            </label>
            <label className="dispo__champ">
              <span className="label">Pause entre deux</span>
              <select className="field" value={pause} onChange={e => setPause(Number(e.target.value))}>
                {[0, 5, 10, 15, 30].map(p => (
                  <option key={p} value={p}>
                    {p === 0 ? 'Aucune' : `${p} min`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="dispo__actions">
            <button type="submit" className="btn" disabled={creerRegle.isPending}>
              {creerRegle.isPending ? 'Ajout…' : 'Ajouter'}
            </button>
            {erreur ? <span className="pr-err">{erreur}</span> : null}
          </div>
        </form>
      </section>

      <section className="pr__bloc">
        <h2 className="pr__h2">Fermetures exceptionnelles</h2>
        <p className="pr__aide">
          Congés, formation, jour férié : la date est retirée de vos créneaux sans toucher à vos
          plages.
        </p>

        {exceptions && exceptions.length > 0 ? (
          <ul className="dispo__grille">
            {exceptions.map(exception => (
              <li className="dispo__carte" key={exception.id}>
                <div className="dispo__carte-tete">
                  <span className="dispo__jour">{exception.label}</span>
                  <button
                    type="button"
                    className="dispo__retirer"
                    onClick={() => supprimerException.mutate(exception.id)}
                  >
                    Retirer
                  </button>
                </div>
                <span className={`dispo__mode ${exception.isOpening ? '' : 'dispo__mode--ferme'}`}>
                  {exception.isOpening ? 'Ouverture' : 'Fermeture'}
                </span>
                {exception.dayCount > 1 ? (
                  <span className="dispo__detail">{exception.dayCount} journées</span>
                ) : null}
                {exception.reason ? (
                  <span className="dispo__detail">{exception.reason}</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="pr-vide">Aucune fermeture enregistrée.</p>
        )}

        <form className="dispo__form" onSubmit={fermer}>
          <h3 className="dispo__form-titre">Fermer</h3>

          <div className="dispo__formes">
            {([
              ['journee', 'Une journée'],
              ['periode', 'Une période'],
              ['chaqueSemaine', 'Chaque semaine'],
            ] as const).map(([valeur, libelle]) => (
              <button
                key={valeur}
                type="button"
                className={`chip ${forme === valeur ? 'chip--on' : ''}`}
                onClick={() => {
                  setForme(valeur);
                  setErreurException(null);
                }}
              >
                {libelle}
              </button>
            ))}
          </div>

          <div className="dispo__champs">
            <label className="dispo__champ">
              <span className="label">{forme === 'journee' ? 'Date' : 'À partir du'}</span>
              <input
                className="field"
                type="date"
                value={dateFermeture}
                onChange={e => setDateFermeture(e.target.value)}
              />
            </label>
            {forme !== 'journee' ? (
              <label className="dispo__champ">
                <span className="label">Jusqu’au</span>
                <input
                  className="field"
                  type="date"
                  value={dateFin}
                  onChange={e => setDateFin(e.target.value)}
                />
              </label>
            ) : null}
            <label className="dispo__champ dispo__champ--large">
              <span className="label">Motif (facultatif)</span>
              <input
                className="field"
                type="text"
                value={motif}
                onChange={e => setMotif(e.target.value)}
                placeholder="Congés"
              />
            </label>
          </div>

          {forme === 'chaqueSemaine' ? (
            <div className="dispo__jours">
              <span className="label">Jours concernés</span>
              <div className="dispo__jours-choix">
                {JOURS.map(j => (
                  <button
                    key={j}
                    type="button"
                    className={`chip ${joursFermes.includes(j) ? 'chip--on' : ''}`}
                    onClick={() => basculerJour(j)}
                  >
                    {WEEKDAY_LABELS[j]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <p className="pr__aide">
            {forme === 'journee'
              ? 'Cette journée est retirée de vos créneaux.'
              : forme === 'periode'
                ? 'Toutes les journées de l’intervalle sont retirées — des congés, par exemple.'
                : 'Seuls les jours cochés sont retirés, chaque semaine jusqu’à la date de fin.'}
          </p>
          <div className="dispo__actions">
            <button type="submit" className="btn" disabled={creerException.isPending}>
              {creerException.isPending
                ? 'Enregistrement…'
                : forme === 'journee'
                  ? 'Fermer cette journée'
                  : 'Enregistrer la fermeture'}
            </button>
            {erreurException ? <span className="pr-err">{erreurException}</span> : null}
          </div>
        </form>
      </section>
    </div>
  );
}
