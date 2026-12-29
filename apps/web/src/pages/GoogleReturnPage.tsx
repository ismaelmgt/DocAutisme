import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAccessToken, useCompleteCalendarLink, useGoogleSignIn } from '../api/hooks';
import './Relay.css';

/**
 * Retour du consentement Google.
 *
 * La même adresse sert aux deux parcours, et c'est la session qui les
 * distingue : connecté, on relie un agenda ; déconnecté, on se connecte. Deux
 * adresses de retour auraient demandé deux déclarations dans la console Google
 * pour le même geste vu de l'utilisateur.
 */
export function GoogleReturnPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const completeLink = useCompleteCalendarLink();
  const signIn = useGoogleSignIn();
  const [error, setError] = useState<string | null>(null);
  // React monte deux fois en mode strict ; un code d'autorisation ne s'échange
  // qu'une seule fois, et le second essai échouerait.
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;

    const refus = params.get('error');
    if (refus) {
      setError(
        refus === 'access_denied'
          ? 'Vous avez refusé l’autorisation. Rien n’a été modifié.'
          : 'Google a interrompu l’autorisation.',
      );
      return;
    }

    const code = params.get('code');
    const state = params.get('state');
    if (!code) {
      setError('Retour Google incomplet.');
      return;
    }

    const onError = (cause: unknown) =>
      setError(cause instanceof ApiError ? cause.message : 'L’autorisation n’a pas abouti.');

    if (connected) {
      if (!state) {
        setError('Retour Google incomplet.');
        return;
      }
      completeLink.mutate(
        { code, state },
        { onSuccess: () => navigate('/parametres', { replace: true }), onError },
      );
    } else {
      signIn.mutate({ code }, { onSuccess: () => navigate('/', { replace: true }), onError });
    }
    // Volontairement sans dépendances : ce parcours ne se rejoue pas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relay card">
      {error ? (
        <>
          <h1>Autorisation interrompue</h1>
          <p>{error}</p>
          <div className="relay__actions">
            <Link className="btn" to={connected ? '/parametres' : '/connexion'}>
              Revenir
            </Link>
          </div>
        </>
      ) : (
        <>
          <h1>{connected ? 'Liaison de votre agenda…' : 'Connexion…'}</h1>
          <p>Un instant, nous terminons avec Google.</p>
        </>
      )}
    </div>
  );
}
