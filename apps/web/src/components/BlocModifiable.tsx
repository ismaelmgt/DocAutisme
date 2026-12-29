import { useState, type FormEvent, type ReactNode } from 'react';

/**
 * Une section de réglages : lecture par défaut, modification à la demande.
 *
 * Le bloc est lui-même la carte, et non une carte dans une carte. Le bouton
 * vit en tête, sur la ligne du titre : posé sous le titre, il se lisait comme
 * un bouton flottant sans rattachement, et repoussait les valeurs plus bas que
 * le sous-titre qui les annonce.
 *
 * L'état normal est la lecture — les valeurs sont visibles mais inertes — et la
 * modification est un acte : on la demande, on l'enregistre ou on l'abandonne.
 */
export function BlocModifiable({
  titre,
  chapeau,
  quoi,
  lecture,
  edition,
  onEnregistrer,
  peutEnregistrer = true,
  actionsSupplementaires,
}: {
  titre: string;
  chapeau?: string;
  /** Complément du bouton : « mon adresse », « la fiche de Léa ». */
  quoi: string;
  lecture: ReactNode;
  edition: ReactNode;
  /**
   * Enregistre et rend la main. Une promesse tenue referme le bloc ; une
   * promesse rompue le laisse ouvert et affiche le motif — on ne fait jamais
   * disparaître un formulaire dont la saisie n'est pas partie.
   */
  onEnregistrer: () => Promise<unknown>;
  peutEnregistrer?: boolean;
  actionsSupplementaires?: ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [fait, setFait] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const soumettre = async (event: FormEvent) => {
    event.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      await onEnregistrer();
      setOuvert(false);
      setFait(true);
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : 'L’enregistrement a échoué.');
    } finally {
      setEnCours(false);
    }
  };

  const entete = (
    <header className="set__entete">
      <div className="set__entete__texte">
        <h2 className="set__h2">{titre}</h2>
        {chapeau ? <p className="set__muted">{chapeau}</p> : null}
      </div>
      {ouvert ? null : (
        <div className="set__entete__actions">
          {actionsSupplementaires}
          <button
            type="button"
            className="btn btn--ghost btn--petit"
            onClick={() => {
              setFait(false);
              setOuvert(true);
            }}
          >
            Modifier {quoi}
          </button>
        </div>
      )}
    </header>
  );

  if (!ouvert) {
    return (
      <section className="set__block card">
        {entete}
        <div className="champs">{lecture}</div>
        {fait ? <p className="set__ok">Enregistré.</p> : null}
      </section>
    );
  }

  return (
    <form className="set__block card" onSubmit={soumettre}>
      {entete}
      <div className="set__form">{edition}</div>
      <div className="set__actions">
        <button type="submit" className="btn" disabled={enCours || !peutEnregistrer}>
          {enCours ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => setOuvert(false)} disabled={enCours}>
          Annuler
        </button>
        {erreur ? <span className="set__err">{erreur}</span> : null}
      </div>
    </form>
  );
}

/**
 * Valeur en lecture seule.
 *
 * Libellé au-dessus, valeur en dessous — et non aux deux extrémités d'une
 * ligne : sur une carte large, le `space-between` creusait un vide de plusieurs
 * centimètres entre l'étiquette et ce qu'elle désigne. La même typographie que
 * les libellés de saisie, pour que passer en modification ne change pas de
 * langue visuelle.
 */
export function Champ({ libelle, valeur }: { libelle: string; valeur: ReactNode }) {
  return (
    <div className="champ">
      <span className="label">{libelle}</span>
      <span className="champ__valeur">
        {valeur || <em className="champ__vide">Non renseigné</em>}
      </span>
    </div>
  );
}
