import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAccessToken, useLogin } from '../api/hooks';
import './SignInPage.css';

/** Connexion, sur les mêmes comptes que les applications mobiles. */
export function SignInPage() {
  const navigate = useNavigate();
  const login = useLogin();
  const connecte = useAccessToken() !== null;

  // Déjà connecté : demander de se connecter n'a aucun sens, et le bandeau
  // afficherait le compte pendant que la page prétend l'inverse. On renvoie à
  // l'accueil — en remplaçant l'entrée d'historique, sinon le bouton « retour »
  // ramènerait aussitôt ici.
  useEffect(() => {
    if (connecte) navigate('/', { replace: true });
  }, [connecte, navigate]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    login.mutate(
      { email: email.trim(), password },
      {
        onSuccess: () => navigate('/'),
        onError: (cause) =>
          setError(
            cause instanceof ApiError
              ? cause.message
              : 'La connexion n’a pas abouti. Réessayez.',
          ),
      },
    );
  };

  if (connecte) return null;

  return (
    <div className="signin">
      <form className="signin__card card" onSubmit={submit}>
        <img src="/logo.png" alt="Doc Autiste" className="signin__logo" />
        <h1 className="signin__title">Connexion</h1>
        <p className="signin__lead">
          Le même compte que sur l’application : parent, praticien ou
          administrateur.
        </p>

        <label className="signin__label" htmlFor="email">
          Adresse e-mail
        </label>
        <input
          id="email"
          className="field"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <label className="signin__label" htmlFor="password">
          Mot de passe
        </label>
        <input
          id="password"
          className="field"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        {error ? (
          <p className="signin__error" role="alert">
            {error}
          </p>
        ) : null}

        <button type="submit" className="btn signin__submit" disabled={login.isPending}>
          {login.isPending ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </div>
  );
}
