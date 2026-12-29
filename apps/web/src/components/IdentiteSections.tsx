import { useEffect, useMemo, useState } from 'react';
import {
  APPROACHES,
  APPROACH_LABELS,
  CHILD_NEEDS,
  CHILD_NEED_LABELS,
  DIAGNOSIS_STATUSES,
  DIAGNOSIS_STATUS_LABELS,
  PARENT_RELATIONSHIPS,
  PARENT_RELATIONSHIP_LABELS,
  type Approach,
  type AuthUser,
  type ChildDto,
  type ChildNeed,
  type DiagnosisStatus,
  type ParentRelationship,
} from '@paps/shared';
import { formatDateFr } from '../format';
import {
  useChildren,
  useCreateChild,
  useDeleteChild,
  useParentProfile,
  useSaveParentProfile,
  useUpdateChild,
  useUpdateIdentity,
} from '../api/hooks';
import { BlocModifiable, Champ } from './BlocModifiable';

function bascule<T>(liste: readonly T[], valeur: T): T[] {
  return liste.includes(valeur) ? liste.filter(v => v !== valeur) : [...liste, valeur];
}

/**
 * Nom affiché et téléphone.
 *
 * Le nom affiché est ce que voient les praticiens et les familles : il doit
 * pouvoir être corrigé sans passer par un support (RGPD art. 16).
 */
export function SectionNom({ user }: { user: AuthUser }) {
  const modifier = useUpdateIdentity();
  // Un praticien porte son nom sur sa fiche publique, et c'est celui-là que
  // voient les familles. Le proposer aussi ici offrait deux points d'entrée
  // pour une seule identité, donc deux façons de la laisser diverger.
  const nomSurLaFiche = user.role === 'PRO';
  const [nom, setNom] = useState(user.displayName);
  const [telephone, setTelephone] = useState(user.phone ?? '');

  useEffect(() => {
    setNom(user.displayName);
    setTelephone(user.phone ?? '');
  }, [user.displayName, user.phone]);

  return (
    <BlocModifiable
      titre="Identité"
      chapeau="Ce que voient les praticiens et les familles."
      quoi={nomSurLaFiche ? 'mon téléphone' : 'mon nom'}
      peutEnregistrer={nom.trim().length >= 2}
      onEnregistrer={() =>
        modifier.mutateAsync({
          displayName: nom.trim(),
          ...(telephone.trim() ? { phone: telephone.trim() } : {}),
        })
      }
      lecture={
        <>
          <Champ
            libelle="Nom affiché"
            valeur={
              nomSurLaFiche ? (
                <>
                  {user.displayName}
                  <span className="champ__ailleurs">se modifie dans « Ma fiche »</span>
                </>
              ) : (
                user.displayName
              )
            }
          />
          <Champ libelle="Téléphone" valeur={user.phone} />
          <Champ libelle="Adresse e-mail" valeur={user.email} />
        </>
      }
      edition={
        <>
          {nomSurLaFiche ? null : (
            <label className="set__field">
              <span className="label">Nom affiché</span>
              <input
                className="field"
                value={nom}
                onChange={e => setNom(e.target.value)}
                required
              />
            </label>
          )}
          <label className="set__field">
            <span className="label">Téléphone</span>
            <input
              className="field"
              value={telephone}
              onChange={e => setTelephone(e.target.value)}
              placeholder="0612345678"
            />
          </label>
        </>
      }
    />
  );
}

/** Identité civile du titulaire : ce que la loi rattache au compte. */
export function SectionProfilParent() {
  const { data: profil } = useParentProfile(true);
  const enregistrer = useSaveParentProfile();

  const vide = {
    firstName: '',
    lastName: '',
    birthDate: '',
    relationship: 'MOTHER' as ParentRelationship,
    addressLine: '',
    postalCode: '',
    city: '',
  };
  const [valeurs, setValeurs] = useState(vide);

  // On recopie à chaque arrivée du profil : l'édition part toujours de ce qui
  // est enregistré, jamais d'une saisie abandonnée plus tôt.
  useEffect(() => {
    if (!profil) return;
    setValeurs({
      firstName: profil.firstName,
      lastName: profil.lastName,
      birthDate: profil.birthDate.slice(0, 10),
      relationship: profil.relationship,
      addressLine: profil.addressLine,
      postalCode: profil.postalCode,
      city: profil.city,
    });
  }, [profil]);

  const set = <K extends keyof typeof valeurs>(clef: K, valeur: (typeof valeurs)[K]) =>
    setValeurs(precedent => ({ ...precedent, [clef]: valeur }));

  return (
    <BlocModifiable
      titre="Identité civile"
      chapeau="Ce que la loi rattache au titulaire du compte. Corrigible à tout moment."
      quoi="mes informations"
      onEnregistrer={() => enregistrer.mutateAsync(valeurs)}
      lecture={
        <>
          <Champ libelle="Prénom" valeur={profil?.firstName} />
          <Champ libelle="Nom" valeur={profil?.lastName} />
          <Champ
            libelle="Date de naissance"
            valeur={profil?.birthDate ? formatDateFr(profil.birthDate) : null}
          />
          <Champ
            libelle="Lien avec l’enfant"
            valeur={profil ? PARENT_RELATIONSHIP_LABELS[profil.relationship] : null}
          />
          <Champ libelle="Adresse" valeur={profil?.addressLine} />
          <Champ
            libelle="Ville"
            valeur={profil ? `${profil.postalCode} ${profil.city}` : null}
          />
        </>
      }
      edition={
        <>
          <div className="set__duo">
            <label className="set__field">
              <span className="label">Prénom</span>
              <input
                className="field"
                value={valeurs.firstName}
                onChange={e => set('firstName', e.target.value)}
              />
            </label>
            <label className="set__field">
              <span className="label">Nom</span>
              <input
                className="field"
                value={valeurs.lastName}
                onChange={e => set('lastName', e.target.value)}
              />
            </label>
          </div>
          <div className="set__duo">
            <label className="set__field">
              <span className="label">Date de naissance</span>
              <input
                className="field"
                type="date"
                value={valeurs.birthDate}
                onChange={e => set('birthDate', e.target.value)}
              />
            </label>
            <label className="set__field">
              <span className="label">Lien avec l’enfant</span>
              <select
                className="field"
                value={valeurs.relationship}
                onChange={e => set('relationship', e.target.value as ParentRelationship)}
              >
                {PARENT_RELATIONSHIPS.map(r => (
                  <option key={r} value={r}>
                    {PARENT_RELATIONSHIP_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="set__field">
            <span className="label">Adresse</span>
            <input
              className="field"
              value={valeurs.addressLine}
              onChange={e => set('addressLine', e.target.value)}
            />
          </label>
          <div className="set__duo">
            <label className="set__field">
              <span className="label">Code postal</span>
              <input
                className="field"
                value={valeurs.postalCode}
                onChange={e => set('postalCode', e.target.value)}
              />
            </label>
            <label className="set__field">
              <span className="label">Ville</span>
              <input
                className="field"
                value={valeurs.city}
                onChange={e => set('city', e.target.value)}
              />
            </label>
          </div>
        </>
      }
    />
  );
}

// ── Enfants ──────────────────────────────────────────────────────────────────

interface SaisieEnfant {
  firstName: string;
  birthDate: string;
  diagnosisStatus: DiagnosisStatus;
  needs: ChildNeed[];
  approachesTried: Approach[];
  notes: string;
}

const ENFANT_VIDE: SaisieEnfant = {
  firstName: '',
  birthDate: '',
  diagnosisStatus: 'ASSESSMENT_IN_PROGRESS',
  needs: [],
  approachesTried: [],
  notes: '',
};

/**
 * Les champs d'une fiche enfant, partagés par l'ajout et la modification.
 *
 * La fiche porte tout ce qui sert à orienter : le diagnostic situe la famille
 * dans son parcours, les besoins déterminent les spécialités pertinentes, et
 * les approches déjà tentées évitent qu'on reproposse ce qui a échoué.
 */
function ChampsEnfant({
  valeurs,
  onChange,
}: {
  valeurs: SaisieEnfant;
  onChange: (suite: SaisieEnfant) => void;
}) {
  const set = <K extends keyof SaisieEnfant>(clef: K, valeur: SaisieEnfant[K]) =>
    onChange({ ...valeurs, [clef]: valeur });

  return (
    <>
      <div className="set__duo">
        <label className="set__field">
          <span className="label">Prénom</span>
          <input
            className="field"
            value={valeurs.firstName}
            onChange={e => set('firstName', e.target.value)}
            required
          />
        </label>
        <label className="set__field">
          <span className="label">Date de naissance</span>
          <input
            className="field"
            type="date"
            value={valeurs.birthDate}
            onChange={e => set('birthDate', e.target.value)}
            max={new Date().toISOString().slice(0, 10)}
            required
          />
        </label>
      </div>
      <label className="set__field">
        <span className="label">Où en êtes-vous ?</span>
        <select
          className="field"
          value={valeurs.diagnosisStatus}
          onChange={e => set('diagnosisStatus', e.target.value as DiagnosisStatus)}
        >
          {DIAGNOSIS_STATUSES.map(s => (
            <option key={s} value={s}>
              {DIAGNOSIS_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="fiche__groupe">
        <legend className="label">Besoins prioritaires</legend>
        <div className="fiche__choix">
          {CHILD_NEEDS.map(besoin => (
            <button
              key={besoin}
              type="button"
              className={`chip ${valeurs.needs.includes(besoin) ? 'chip--on' : ''}`}
              onClick={() => set('needs', bascule(valeurs.needs, besoin))}
            >
              {CHILD_NEED_LABELS[besoin]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="fiche__groupe">
        <legend className="label">Approches déjà suivies</legend>
        <div className="fiche__choix">
          {APPROACHES.map(approche => (
            <button
              key={approche}
              type="button"
              className={`chip ${valeurs.approachesTried.includes(approche) ? 'chip--on' : ''}`}
              onClick={() => set('approachesTried', bascule(valeurs.approachesTried, approche))}
            >
              {APPROACH_LABELS[approche]}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="set__field set__field--large">
        <span className="label">Notes</span>
        <textarea
          className="field"
          rows={3}
          value={valeurs.notes}
          onChange={e => set('notes', e.target.value)}
        />
      </label>
    </>
  );
}

function corps(valeurs: SaisieEnfant) {
  return {
    firstName: valeurs.firstName.trim(),
    birthDate: valeurs.birthDate,
    diagnosisStatus: valeurs.diagnosisStatus,
    needs: valeurs.needs,
    approachesTried: valeurs.approachesTried,
    notes: valeurs.notes.trim() || undefined,
  };
}

/** Fiche d'un enfant, modifiable par son représentant légal. */
function FicheEnfant({ enfant }: { enfant: ChildDto }) {
  const modifier = useUpdateChild();
  const retirer = useDeleteChild();
  const [valeurs, setValeurs] = useState<SaisieEnfant>(ENFANT_VIDE);
  const [confirme, setConfirme] = useState(false);

  useEffect(() => {
    setValeurs({
      firstName: enfant.firstName,
      birthDate: enfant.birthDate.slice(0, 10),
      diagnosisStatus: enfant.diagnosisStatus,
      needs: enfant.needs,
      approachesTried: enfant.approachesTried,
      notes: enfant.notes ?? '',
    });
  }, [enfant]);

  return (
    <BlocModifiable
        titre={enfant.firstName}
        quoi={`la fiche de ${enfant.firstName}`}
        peutEnregistrer={valeurs.firstName.trim().length >= 2 && valeurs.needs.length > 0}
        onEnregistrer={() => modifier.mutateAsync({ id: enfant.id, ...corps(valeurs) })}
        actionsSupplementaires={
          confirme ? (
            <span className="bloc__confirme">
              Supprimer la fiche&nbsp;?
              <button
                type="button"
                className="btn btn--danger"
                disabled={retirer.isPending}
                onClick={() => retirer.mutate(enfant.id)}
              >
                Oui, supprimer
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirme(false)}>
                Non
              </button>
            </span>
          ) : (
            <button type="button" className="set__link" onClick={() => setConfirme(true)}>
              Supprimer
            </button>
          )
        }
        lecture={
          <>
            <Champ libelle="Date de naissance" valeur={formatDateFr(enfant.birthDate)} />
            <Champ libelle="Âge" valeur={enfant.ageLabel} />
            <Champ
              libelle="Diagnostic"
              valeur={DIAGNOSIS_STATUS_LABELS[enfant.diagnosisStatus]}
            />
            <Champ
              libelle="Besoins"
              valeur={enfant.needs.map(b => CHILD_NEED_LABELS[b]).join(', ')}
            />
            <Champ
              libelle="Approches suivies"
              valeur={enfant.approachesTried.map(a => APPROACH_LABELS[a]).join(', ')}
            />
            <Champ libelle="Notes" valeur={enfant.notes} />
          </>
        }
        edition={<ChampsEnfant valeurs={valeurs} onChange={setValeurs} />}
      />
  );
}

/** Ajout d'une fiche enfant : le formulaire ne s'ouvre que si on le demande. */
function AjoutEnfant() {
  const creer = useCreateChild();
  const [ouvert, setOuvert] = useState(false);
  const [valeurs, setValeurs] = useState<SaisieEnfant>(ENFANT_VIDE);
  const [accord, setAccord] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const complet =
    valeurs.firstName.trim().length >= 2 &&
    valeurs.birthDate !== '' &&
    valeurs.needs.length > 0 &&
    accord;

  if (!ouvert) {
    return (
      <button type="button" className="btn set__ajout" onClick={() => setOuvert(true)}>
        Ajouter un enfant
      </button>
    );
  }

  return (
    <form
      className="set__block card"
      onSubmit={async event => {
        event.preventDefault();
        setErreur(null);
        try {
          await creer.mutateAsync({ ...corps(valeurs), healthConsent: true });
          setValeurs(ENFANT_VIDE);
          setAccord(false);
          setOuvert(false);
        } catch (cause) {
          setErreur(cause instanceof Error ? cause.message : 'L’enregistrement a échoué.');
        }
      }}
    >
      <header className="set__entete">
        <div className="set__entete__texte">
          <h2 className="set__h2">Nouvel enfant</h2>
          <p className="set__muted">
            C’est cette fiche qui détermine les spécialités proposées et les créneaux adaptés.
          </p>
        </div>
      </header>
      <div className="set__form">
        <ChampsEnfant valeurs={valeurs} onChange={setValeurs} />
      </div>
      <div className="set__actions">
        <button type="submit" className="btn" disabled={creer.isPending || !complet}>
          {creer.isPending ? 'Enregistrement…' : 'Ajouter'}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => setOuvert(false)}
          disabled={creer.isPending}
        >
          Annuler
        </button>
        {erreur ? <span className="set__err">{erreur}</span> : null}
      </div>
    </form>
  );
}

export function SectionEnfants() {
  const { data: enfants } = useChildren(true);
  const liste = useMemo(() => enfants ?? [], [enfants]);

  // Pas d'enveloppe : chaque fiche est déjà une carte, et une carte dans une
  // carte fait perdre le niveau de lecture.
  return (
    <>
      {liste.length === 0 ? (
        <section className="set__block card">
          <header className="set__entete">
            <div className="set__entete__texte">
              <h2 className="set__h2">Mes enfants</h2>
              <p className="set__muted">
                Aucune fiche pour l’instant. C’est elle qui détermine les spécialités proposées et
                les créneaux adaptés : sans elle, l’annuaire ne peut rien orienter.
              </p>
            </div>
          </header>
        </section>
      ) : (
        liste.map(enfant => <FicheEnfant key={enfant.id} enfant={enfant} />)
      )}
      <AjoutEnfant />
    </>
  );
}
