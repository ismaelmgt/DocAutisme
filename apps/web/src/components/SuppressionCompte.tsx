import { useState } from 'react';
import { formatDateFr } from '../format';
import { useDeleteAccount, useDeletionNotice } from '../api/hooks';

/**
 * Suppression de compte (RGPD art. 17), dite avant d'être faite.
 *
 * Ce bloc n'affiche pas un avertissement générique mais l'état réel du compte :
 * combien de fiches enfant partent, combien de rendez-vous sont annulés sur-le-
 * champ, ce qui subsiste malgré tout et pourquoi, et quels droits payés
 * reviendront à une nouvelle inscription. Demander de confirmer une suppression
 * sans dire ce qu'elle emporte n'est pas un consentement éclairé.
 */
export function SuppressionCompte({ onSupprime }: { onSupprime: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const { data: avis, isPending } = useDeletionNotice(ouvert);
  const supprimer = useDeleteAccount();
  const [confirmEmail, setConfirmEmail] = useState('');
  const [password, setPassword] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  if (!ouvert) {
    return (
      <button type="button" className="set__link set__link--danger" onClick={() => setOuvert(true)}>
        Supprimer mon compte
      </button>
    );
  }

  if (isPending || !avis) return <p className="set__muted">Chargement…</p>;

  const adresseOk = confirmEmail.trim().toLowerCase() === avis.adresseDeReclamation.toLowerCase();
  const pretAConfirmer = adresseOk && (!avis.motDePasseRequis || password.length > 0);

  return (
    <div className="suppr">
      <h3 className="suppr__titre">Ce que la suppression va faire</h3>

      <section className="suppr__section">
        <h4 className="suppr__soustitre">Vous avez {avis.joursDeGrace} jours pour revenir</h4>
        <p className="suppr__texte">
          Votre compte se ferme immédiatement, mais rien n’est détruit avant le{' '}
          <strong>{formatDateFr(avis.effacementLe)}</strong>. Vous reconnecter avec les mêmes
          identifiants avant cette date rétablit tout : fiches enfant, historique, réglages.
          {avis.rendezVousAnnules > 0 ? (
            <>
              {' '}
              À une exception près : les {avis.rendezVousAnnules} rendez-vous annulés ne reviennent
              pas, le praticien ayant pu replacer le créneau.
            </>
          ) : null}
        </p>
      </section>

      {avis.restitue.length > 0 ? (
        <section className="suppr__section suppr__section--credit">
          <h4 className="suppr__soustitre">Ce que vous avez payé vous reste dû</h4>
          <ul className="suppr__liste">
            {avis.restitue.map((droit) => (
              <li key={droit.libelle}>
                <strong>{droit.libelle}</strong> — {droit.detail}
              </li>
            ))}
          </ul>
          <p className="suppr__texte">
            Jusqu’au <strong>{formatDateFr(avis.reclamableJusquAu)}</strong>, soit{' '}
            {avis.anneesDeReclamation} ans, recréer un compte avec l’adresse{' '}
            <strong>{avis.adresseDeReclamation}</strong> vous rend ces droits automatiquement.
          </p>
          <p className="suppr__note">
            Pour que ce soit possible, une empreinte chiffrée de cette adresse est conservée après
            l’effacement — elle ne permet ni de retrouver votre adresse, ni de vous écrire, et elle
            est détruite à cette même date.
          </p>
        </section>
      ) : null}

      {avis.supprime.length > 0 ? (
        <section className="suppr__section">
          <h4 className="suppr__soustitre">Ce qui disparaît</h4>
          <ul className="suppr__liste">
            {avis.supprime.map((item) => (
              <li key={item.libelle}>
                {item.libelle}
                {item.nombre > 1 ? <span className="suppr__nb"> × {item.nombre}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {avis.conserve.length > 0 ? (
        <section className="suppr__section">
          <h4 className="suppr__soustitre">Ce qui reste, et pourquoi</h4>
          <ul className="suppr__liste">
            {avis.conserve.map((item) => (
              <li key={item.libelle}>
                <strong>{item.libelle}</strong> — {item.motif}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form
        className="suppr__form"
        onSubmit={async (event) => {
          event.preventDefault();
          setErreur(null);
          try {
            await supprimer.mutateAsync({
              confirmEmail: confirmEmail.trim(),
              ...(avis.motDePasseRequis ? { password } : {}),
            });
            onSupprime();
          } catch (cause) {
            setErreur(cause instanceof Error ? cause.message : 'La suppression a échoué.');
          }
        }}
      >
        <label className="set__field">
          <span className="label">
            Retapez <strong>{avis.adresseDeReclamation}</strong> pour confirmer
          </span>
          <input
            className="field"
            type="email"
            autoComplete="off"
            value={confirmEmail}
            onChange={(event) => setConfirmEmail(event.target.value)}
            required
          />
        </label>

        {avis.motDePasseRequis ? (
          <label className="set__field">
            <span className="label">Mot de passe</span>
            <input
              className="field"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
        ) : null}

        <div className="set__actions">
          <button
            type="submit"
            className="btn btn--danger"
            disabled={supprimer.isPending || !pretAConfirmer}
          >
            {supprimer.isPending ? 'Suppression…' : 'Supprimer mon compte'}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setOuvert(false)}
            disabled={supprimer.isPending}
          >
            Annuler
          </button>
          {erreur ? <span className="set__err">{erreur}</span> : null}
        </div>
      </form>
    </div>
  );
}
