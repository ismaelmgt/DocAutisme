import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  APPROACHES,
  APPROACH_LABELS,
  CONSULTATION_TYPES,
  CONSULTATION_TYPE_LABELS,
  SPECIALIZATIONS,
  SPECIALIZATION_LABELS,
  type Approach,
  type ConsultationType,
  type Specialization,
} from '@paps/shared';
import { ApiError } from '../api/client';
import {
  useAccessToken,
  useAvailability,
  useMe,
  useMySpecialist,
  useUpdateSpecialist,
} from '../api/hooks';
import './PracticeAgendaPage.css';
import './PracticeAvailabilityPage.css';
import './PracticeProfilePage.css';

function bascule<T>(liste: readonly T[], valeur: T): T[] {
  return liste.includes(valeur) ? liste.filter(v => v !== valeur) : [...liste, valeur];
}

/**
 * Fiche publique du praticien.
 *
 * L'interrupteur « J'accepte de nouveaux patients » enregistre au premier clic,
 * sans bouton : c'est un état, pas une saisie. Le reste est un formulaire, avec
 * un enregistrement explicite.
 */
export function PracticeProfilePage() {
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const { data: user } = useMe(connected);
  const estPraticien = user?.role === 'PRO';

  const { data: fiche, isPending, aucuneFiche } = useMySpecialist(estPraticien);
  const { data: regles } = useAvailability(estPraticien);
  const modifier = useUpdateSpecialist(fiche?.id);

  const [valeurs, setValeurs] = useState({
    displayName: '',
    title: '',
    specialization: 'ORTHOPHONISTE' as Specialization,
    bio: '',
    experienceYears: 0,
    hourlyRate: 0,
    addressLine: '',
    city: '',
    postalCode: '',
    phone: '',
    mobile: '',
    contactEmail: '',
  });
  const [modes, setModes] = useState<ConsultationType[]>([]);
  const [approches, setApproches] = useState<Approach[]>([]);
  const [accepte, setAccepte] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);

  // La fiche arrive après le premier rendu : on remplit le formulaire à
  // l'arrivée, une fois, sans écraser une saisie en cours.
  const [rempli, setRempli] = useState(false);
  useEffect(() => {
    if (!fiche || rempli) return;
    setValeurs({
      displayName: fiche.displayName,
      title: fiche.title,
      specialization: fiche.specialization,
      bio: fiche.bio,
      experienceYears: fiche.experienceYears,
      hourlyRate: Math.round(fiche.hourlyRateCents / 100),
      addressLine: fiche.contact?.addressLine ?? '',
      city: fiche.city,
      postalCode: fiche.contact?.postalCode ?? '',
      phone: fiche.contact?.phone ?? '',
      mobile: fiche.contact?.mobile ?? '',
      contactEmail: fiche.contact?.email ?? '',
    });
    setModes([...fiche.consultationTypes]);
    setApproches([...fiche.approaches]);
    setAccepte(fiche.acceptingNewPatients);
    setRempli(true);
  }, [fiche, rempli]);

  useEffect(() => {
    if (!connected) navigate('/', { replace: true });
  }, [connected, navigate]);

  if (!connected) return null;
  if (user && !estPraticien) {
    return <p className="pr-vide">Cet espace est réservé aux praticiens.</p>;
  }
  if (isPending) return <p className="pr-vide">Chargement…</p>;
  if (aucuneFiche || !fiche) {
    return (
      <p className="pr-vide">
        Aucune fiche n’est rattachée à votre compte. Votre dossier de vérification doit être
        validé avant qu’elle existe.
      </p>
    );
  }

  const set = <K extends keyof typeof valeurs>(clef: K, valeur: (typeof valeurs)[K]) =>
    setValeurs(precedent => ({ ...precedent, [clef]: valeur }));

  // Modes déclarés mais sans aucune plage ouverte : la fiche les annonce, et
  // pourtant aucun créneau n'existe. Le praticien doit le savoir.
  const modesOuverts = new Set((regles ?? []).map(regle => regle.consultationType));
  const modesSansCreneau = modes.filter(mode => !modesOuverts.has(mode));

  const enregistrer = (event: FormEvent) => {
    event.preventDefault();
    setErreur(null);
    setEnregistre(false);
    modifier.mutate(
      {
        displayName: valeurs.displayName,
        title: valeurs.title,
        specialization: valeurs.specialization,
        bio: valeurs.bio,
        experienceYears: valeurs.experienceYears,
        hourlyRateCents: Math.round(valeurs.hourlyRate * 100),
        consultationTypes: modes,
        approaches: approches,
        addressLine: valeurs.addressLine,
        city: valeurs.city,
        postalCode: valeurs.postalCode,
        phone: valeurs.phone,
        mobile: valeurs.mobile,
        contactEmail: valeurs.contactEmail,
      },
      {
        onSuccess: () => setEnregistre(true),
        onError: cause =>
          setErreur(cause instanceof ApiError ? cause.message : 'L’enregistrement a échoué.'),
      },
    );
  };

  return (
    <div className="pr">
      <h1 className="pr__titre">Ma fiche</h1>
      <p className="pr__aide">
        C’est ce que les familles voient dans l’annuaire. Vos coordonnées ne leur sont servies
        qu’une fois le praticien débloqué.
      </p>

      <section className="fiche__bloc">
        <label className="fiche__bascule">
          <input
            type="checkbox"
            checked={accepte}
            disabled={modifier.isPending}
            onChange={event => {
              const valeur = event.target.checked;
              setAccepte(valeur);
              modifier.mutate(
                { acceptingNewPatients: valeur },
                {
                  // Revenir à l'état réel plutôt que de laisser croire
                  // qu'un changement refusé a été pris.
                  onError: cause => {
                    setAccepte(!valeur);
                    setErreur(
                      cause instanceof ApiError ? cause.message : 'Changement impossible.',
                    );
                  },
                },
              );
            }}
          />
          <span>J’accepte de nouveaux patients</span>
        </label>
        <p className="pr__aide">
          Décoché, votre fiche reste visible mais signale que vous ne prenez plus de nouvelle
          famille.
        </p>
      </section>

      {modesSansCreneau.length > 0 ? (
        <p className="fiche__alerte">
          Vous annoncez{' '}
          {modesSansCreneau.map(mode => CONSULTATION_TYPE_LABELS[mode].toLowerCase()).join(' et ')}{' '}
          sans aucune plage ouverte pour ce mode. Les familles le voient sur votre fiche mais ne
          peuvent pas réserver — ajoutez une plage dans «&nbsp;Disponibilités&nbsp;».
        </p>
      ) : null}

      <form className="fiche__form" onSubmit={enregistrer}>
        <div className="dispo__champs">
          <label className="dispo__champ dispo__champ--large">
            <span className="label">Nom affiché</span>
            <input
              className="field"
              value={valeurs.displayName}
              onChange={e => set('displayName', e.target.value)}
            />
          </label>
          <label className="dispo__champ">
            <span className="label">Spécialité</span>
            <select
              className="field"
              value={valeurs.specialization}
              onChange={e => set('specialization', e.target.value as Specialization)}
            >
              {SPECIALIZATIONS.map(s => (
                <option key={s} value={s}>
                  {SPECIALIZATION_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="dispo__champ">
          <span className="label">Intitulé</span>
          <input
            className="field"
            value={valeurs.title}
            onChange={e => set('title', e.target.value)}
            placeholder="Orthophoniste spécialisée dans les troubles du spectre autistique"
          />
        </label>

        <label className="dispo__champ">
          <span className="label">Présentation</span>
          <textarea
            className="field fiche__bio"
            value={valeurs.bio}
            onChange={e => set('bio', e.target.value)}
            rows={6}
          />
          <span className="fiche__compteur">{valeurs.bio.length} caractères — 80 minimum</span>
        </label>

        <div className="dispo__champs">
          <label className="dispo__champ">
            <span className="label">Années d’expérience</span>
            <input
              className="field"
              type="number"
              min={0}
              max={60}
              value={valeurs.experienceYears}
              onChange={e => set('experienceYears', Number(e.target.value))}
            />
          </label>
          <label className="dispo__champ">
            <span className="label">Tarif horaire (€)</span>
            <input
              className="field"
              type="number"
              min={0}
              value={valeurs.hourlyRate}
              onChange={e => set('hourlyRate', Number(e.target.value))}
            />
          </label>
        </div>

        <fieldset className="fiche__groupe">
          <legend className="label">Modes de consultation</legend>
          <div className="fiche__choix">
            {CONSULTATION_TYPES.map(type => (
              <button
                key={type}
                type="button"
                className={`chip ${modes.includes(type) ? 'chip--on' : ''}`}
                onClick={() => setModes(bascule(modes, type))}
              >
                {CONSULTATION_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="fiche__groupe">
          <legend className="label">Approches</legend>
          <div className="fiche__choix">
            {APPROACHES.map(approche => (
              <button
                key={approche}
                type="button"
                className={`chip ${approches.includes(approche) ? 'chip--on' : ''}`}
                onClick={() => setApproches(bascule(approches, approche))}
              >
                {APPROACH_LABELS[approche]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="dispo__champs">
          <label className="dispo__champ dispo__champ--large">
            <span className="label">Adresse</span>
            <input
              className="field"
              value={valeurs.addressLine}
              onChange={e => set('addressLine', e.target.value)}
            />
          </label>
          <label className="dispo__champ">
            <span className="label">Code postal</span>
            <input
              className="field"
              value={valeurs.postalCode}
              onChange={e => set('postalCode', e.target.value)}
            />
          </label>
          <label className="dispo__champ">
            <span className="label">Ville</span>
            <input className="field" value={valeurs.city} onChange={e => set('city', e.target.value)} />
          </label>
        </div>

        <div className="dispo__champs">
          <label className="dispo__champ">
            <span className="label">Téléphone fixe</span>
            <input
              className="field"
              value={valeurs.phone}
              onChange={e => set('phone', e.target.value)}
              placeholder="01 23 45 67 89"
            />
          </label>
          <label className="dispo__champ">
            <span className="label">Portable</span>
            <input
              className="field"
              value={valeurs.mobile}
              onChange={e => set('mobile', e.target.value)}
              placeholder="06 12 34 56 78"
            />
          </label>
          <p className="dispo__aide">
            Fixe, portable, ou les deux — au moins un des deux est nécessaire pour qu’une famille
            puisse vous joindre.
          </p>
          <label className="dispo__champ dispo__champ--large">
            <span className="label">Adresse de contact</span>
            <input
              className="field"
              type="email"
              value={valeurs.contactEmail}
              onChange={e => set('contactEmail', e.target.value)}
            />
          </label>
        </div>

        <div className="dispo__actions">
          <button type="submit" className="btn" disabled={modifier.isPending}>
            {modifier.isPending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {enregistre ? <span className="fiche__ok">Fiche mise à jour.</span> : null}
          {erreur ? <span className="pr-err">{erreur}</span> : null}
        </div>
      </form>
    </div>
  );
}
