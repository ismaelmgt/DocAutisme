import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { AuthUser } from '@paps/shared';
import { useLogout } from '../api/hooks';
import './Header.css';

interface Entree {
  to: string;
  label: string;
}

/** Les entrées visibles pour ce compte, définies une fois pour les deux rendus. */
function entreesPour(user: AuthUser | null): Entree[] {
  if (!user) return [];
  const entrees: Entree[] = [{ to: '/', label: 'Annuaire' }];

  entrees.push({ to: '/messages', label: 'Échanges' });
  // Les favoris n'ont de sens que pour une famille qui cherche un praticien :
  // un praticien n'a personne à mettre de côté dans l'annuaire.
  if (user.role === 'PARENT') {
    entrees.push(
      { to: '/favoris', label: 'Favoris' },
      { to: '/rendez-vous', label: 'Rendez-vous' },
    );
  }
  if (user.role === 'PRO') {
    entrees.push(
      { to: '/praticien/agenda', label: 'Mon agenda' },
      { to: '/praticien/patients', label: 'Patients' },
      { to: '/praticien/disponibilites', label: 'Disponibilités' },
      { to: '/praticien/fiche', label: 'Ma fiche' },
    );
  }
  entrees.push({ to: '/parametres', label: 'Paramètres' });
  return entrees;
}

/**
 * Bandeau de navigation.
 *
 * Le menu est déroulant à **toute largeur**, jamais en ligne. Un praticien a
 * sept entrées plus son nom et un bouton de déconnexion : en ligne, l'ensemble
 * déborde ou se chevauche selon la largeur, et il faudrait maintenir deux
 * rendus du même contenu. Un seul chemin, identique partout, se comporte pareil
 * sur un téléphone et sur un grand écran.
 *
 * Le rôle vient du compte, jamais d'un sélecteur : on ne choisit pas d'être
 * administrateur.
 */
export function Header({ user }: { user: AuthUser | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const logout = useLogout();
  const [ouvert, setOuvert] = useState(false);
  const panneau = useRef<HTMLDivElement>(null);

  const entrees = entreesPour(user);

  // Le panneau se referme quand on arrive sur une autre page : le laisser
  // ouvert masquerait ce qu'on vient d'ouvrir.
  useEffect(() => setOuvert(false), [location.pathname]);

  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOuvert(false);
    };
    const surClic = (event: MouseEvent) => {
      if (!panneau.current?.contains(event.target as Node)) setOuvert(false);
    };
    document.addEventListener('keydown', surTouche);
    document.addEventListener('mousedown', surClic);
    return () => {
      document.removeEventListener('keydown', surTouche);
      document.removeEventListener('mousedown', surClic);
    };
  }, [ouvert]);

  const seDeconnecter = () =>
    // Rester sur une page réservée après s'être déconnecté n'afficherait qu'une
    // invitation à se reconnecter : on revient à l'annuaire, qui est public.
    logout.mutate(undefined, { onSuccess: () => navigate('/') });

  return (
    <header className="topbar" ref={panneau}>
      <div className="topbar__inner">
        <Link to="/" className="topbar__brand" aria-label="Doc Autiste — accueil">
          <img src="/logo.png" alt="" className="topbar__logo" />
        </Link>

        {/*
          Un visiteur n'a qu'une destination — l'annuaire, où le logo mène déjà.
          Un menu ne cacherait donc qu'un bouton de connexion, qu'autant montrer.
        */}
        {user ? (
          <button
            type="button"
            className="topbar__burger"
            aria-expanded={ouvert}
            aria-controls="menu-principal"
            aria-label={ouvert ? 'Fermer le menu' : 'Ouvrir le menu'}
            onClick={() => setOuvert(value => !value)}
          >
            <span className={`topbar__trait ${ouvert ? 'is-on' : ''}`} />
            <span className={`topbar__trait ${ouvert ? 'is-on' : ''}`} />
            <span className={`topbar__trait ${ouvert ? 'is-on' : ''}`} />
          </button>
        ) : (
          <Link to="/connexion" className="btn topbar__connexion">
            Se connecter
          </Link>
        )}
      </div>

      {ouvert && user ? (
        <div className="topbar__panneau" id="menu-principal">
          <nav className="topbar__panneau-nav" aria-label="Navigation">
            {entrees.map(entree => (
              <NavLink
                key={entree.to}
                to={entree.to}
                end={entree.to === '/'}
                className="topbar__panneau-lien"
              >
                {entree.label}
              </NavLink>
            ))}
          </nav>

          <div className="topbar__panneau-compte">
            {user ? (
              <>
                <span className="topbar__panneau-nom">
                  {user.displayName}
                  <span className="topbar__role">{user.role}</span>
                </span>
                <button type="button" className="btn btn--ghost" onClick={seDeconnecter}>
                  Se déconnecter
                </button>
              </>
            ) : (
              <Link to="/connexion" className="btn">
                Se connecter
              </Link>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
