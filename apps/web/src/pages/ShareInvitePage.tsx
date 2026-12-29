import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAcceptShare, useAccessToken, useDeclineShare, useSharePreview } from '../api/hooks';
import './Relay.css';

/**
 * Invitation à recevoir les rendez-vous d'un enfant.
 *
 * L'aperçu est lisible sans compte : demander une inscription pour seulement
 * savoir de quoi il s'agit est le meilleur moyen que personne n'accepte jamais.
 * Accepter, en revanche, suppose un compte — il faut bien un agenda où écrire.
 */
export function ShareInvitePage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const { data: preview, isPending, error } = useSharePreview(token);
  const accept = useAcceptShare(token);
  const decline = useDeclineShare(token);
  const [declined, setDeclined] = useState(false);

  if (isPending) {
    return (
      <div className="relay card">
        <h1>Invitation</h1>
        <p>Chargement…</p>
      </div>
    );
  }

  if (error || !preview) {
    return (
      <div className="relay card">
        <h1>Invitation indisponible</h1>
        <p>{error instanceof ApiError ? error.message : 'Ce lien n’est plus valable.'}</p>
        <div className="relay__actions">
          <Link className="btn" to="/">Aller à l’annuaire</Link>
        </div>
      </div>
    );
  }

  if (declined) {
    return (
      <div className="relay card">
        <h1>Invitation refusée</h1>
        <p>Rien ne sera partagé. {preview.inviterName} en est informé.</p>
        <div className="relay__actions">
          <Link className="btn" to="/">Aller à l’annuaire</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relay card">
      <h1>Agenda de {preview.childFirstName}</h1>
      <p>
        {preview.inviterName} souhaite que les rendez-vous de {preview.childFirstName} apparaissent
        dans votre agenda.
      </p>
      <p>
        Vous verrez la date, le praticien et le type de consultation — rien d’autre du dossier de
        l’enfant. Vous pourrez retirer ce partage à tout moment.
      </p>

      {connected ? (
        <>
          <div className="relay__actions">
            <button
              type="button"
              className="btn"
              disabled={accept.isPending}
              onClick={() =>
                accept.mutate(undefined, {
                  onSuccess: () => navigate('/parametres', { replace: true }),
                })
              }
            >
              {accept.isPending ? 'Enregistrement…' : 'Accepter'}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={decline.isPending}
              onClick={() => decline.mutate(undefined, { onSuccess: () => setDeclined(true) })}
            >
              Refuser
            </button>
          </div>
          {accept.isError ? (
            <p className="set__err">
              {accept.error instanceof ApiError ? accept.error.message : 'Impossible d’accepter.'}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p>
            Connectez-vous avec l’adresse <strong>{preview.invitedEmail}</strong> pour accepter. Vous
            pouvez refuser sans compte.
          </p>
          <div className="relay__actions">
            <Link className="btn" to="/connexion">Se connecter</Link>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={decline.isPending}
              onClick={() => decline.mutate(undefined, { onSuccess: () => setDeclined(true) })}
            >
              Refuser
            </button>
          </div>
        </>
      )}
    </div>
  );
}
