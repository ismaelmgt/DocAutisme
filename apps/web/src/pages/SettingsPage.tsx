import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { RELATIVE_ROLES, RELATIVE_ROLE_LABELS, type RelativeRole } from '@paps/shared';
import { ApiError } from '../api/client';
import {
  useAccessToken,
  useCalendar,
  useChangeEmail,
  useChangePassword,
  useChildren,
  useChildShares,
  useIdentity,
  useInviteShare,
  useMe,
  useReceivedShares,
  useResyncCalendar,
  useRevokeShare,
  useStartCalendarLink,
  useToggleCalendarSync,
  useUnlinkCalendar,
  useUnlinkGoogleIdentity,
  type ShareDto,
  useLogout,
} from '../api/hooks';
import { SectionEnfants, SectionNom, SectionProfilParent } from '../components/IdentiteSections';
import { BlocModifiable, Champ } from '../components/BlocModifiable';
import { SuppressionCompte } from '../components/SuppressionCompte';
import { formatLongDateTime } from '../format';
import './SettingsPage.css';

/** Âge du consentement numérique en France (RGPD art. 8, LIL art. 45). */
const DIGITAL_CONSENT_AGE = 15;

function message(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Une erreur est survenue.';
}

function ageFrom(birthDate: string): number {
  const born = new Date(birthDate);
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  const month = now.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < born.getDate())) age -= 1;
  return age;
}

// ─── Connexion ────────────────────────────────────────────────────────────────

function PasswordBlock({ hasPassword }: { hasPassword: boolean }) {
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [done, setDone] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    change.mutate(
      { ...(hasPassword ? { currentPassword: current } : {}), newPassword: next },
      {
        onSuccess: () => {
          setCurrent('');
          setNext('');
          setDone(true);
        },
      },
    );
  }

  return (
    <form className="set__form" onSubmit={submit}>
      {hasPassword ? (
        <label className="set__field">
          <span className="label">Mot de passe actuel</span>
          <input className="field"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            required
          />
        </label>
      ) : null}

      <label className="set__field">
        <span className="label">{hasPassword ? 'Nouveau mot de passe' : 'Mot de passe'}</span>
        <input className="field"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          required
        />
      </label>

      <div className="set__actions">
        <button type="submit" className="btn" disabled={change.isPending}>
          {change.isPending ? 'Enregistrement…' : hasPassword ? 'Changer' : 'Définir'}
        </button>
        {done ? <span className="set__ok">Enregistré. Vos autres sessions ont été fermées.</span> : null}
        {change.isError ? <span className="set__err">{message(change.error)}</span> : null}
      </div>
    </form>
  );
}

function EmailBlock({ hasPassword, current }: { hasPassword: boolean; current: string }) {
  const change = useChangeEmail();
  const [email, setEmail] = useState(current);
  const [password, setPassword] = useState('');

  useEffect(() => setEmail(current), [current]);

  return (
    <BlocModifiable
      titre="Adresse électronique"
      chapeau="Elle sert à vous connecter et à vous écrire."
      quoi="mon adresse"
      peutEnregistrer={email !== current && (!hasPassword || password.length > 0)}
      onEnregistrer={async () => {
        await change.mutateAsync({ ...(hasPassword ? { currentPassword: password } : {}), email });
        setPassword('');
      }}
      lecture={<Champ libelle="Adresse électronique" valeur={current} />}
      edition={
        <>
          <label className="set__field">
            <span className="label">Adresse électronique</span>
            <input
              className="field"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>

          {hasPassword ? (
            <label className="set__field">
              <span className="label">Mot de passe, pour confirmer</span>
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
        </>
      }
    />
  );
}

// ─── Agenda ───────────────────────────────────────────────────────────────────

function CalendarSection() {
  const { data: status, isPending } = useCalendar(true);
  const start = useStartCalendarLink();
  const unlink = useUnlinkCalendar();
  const toggle = useToggleCalendarSync();
  const resync = useResyncCalendar();
  const [confirming, setConfirming] = useState(false);

  if (isPending) return <p className="set__muted">Chargement…</p>;
  if (!status) return null;

  if (!status.configured) {
    return (
      <>
        <p className="set__muted">
          Une fois activée, chaque rendez-vous — pris, confirmé, déplacé ou annulé — se posera tout
          seul dans un agenda dédié « Doc Autiste » de votre compte Google. Vous pourrez en retirer
          un rendez-vous précis, suspendre la synchronisation, ou tout dissocier.
        </p>
        <p className="set__note">
          Pas encore activée sur ce serveur : elle attend des identifiants Google.
        </p>
      </>
    );
  }

  if (!status.linked) {
    return (
      <>
        <p className="set__muted">
          Vos rendez-vous apparaîtront dans un agenda dédié « Doc Autiste », créé dans votre compte
          Google. L’application n’écrit jamais dans vos autres agendas et ne les lit pas.
        </p>
        <div className="set__actions">
          <button
            type="button"
            className="btn"
            disabled={start.isPending}
            onClick={() =>
              start.mutate(undefined, {
                onSuccess: ({ url }) => {
                  window.location.href = url;
                },
              })
            }
          >
            {start.isPending ? 'Ouverture…' : 'Relier un compte Google'}
          </button>
          {start.isError ? <span className="set__err">{message(start.error)}</span> : null}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="set__row">
        <div>
          <strong className="set__strong">{status.googleEmail}</strong>
          <p className="set__muted">
            {status.syncedCount} rendez-vous dans l’agenda
            {status.lastSyncedAt ? ` · dernière mise à jour ${formatLongDateTime(status.lastSyncedAt)}` : ''}
          </p>
        </div>
        <label className="set__switch">
          <input
            type="checkbox"
            checked={status.syncEnabled}
            disabled={toggle.isPending}
            onChange={(event) => toggle.mutate(event.target.checked)}
          />
          <span>Synchroniser</span>
        </label>
      </div>

      {status.lastSyncError ? (
        <p className="set__err">Dernière erreur : {status.lastSyncError}</p>
      ) : null}

      <div className="set__actions">
        <button
          type="button"
          className="btn btn--ghost"
          disabled={resync.isPending || !status.syncEnabled}
          onClick={() => resync.mutate()}
        >
          {resync.isPending ? 'Mise à jour…' : 'Resynchroniser maintenant'}
        </button>

        {confirming ? (
          <>
            <span className="set__warn">
              L’agenda « Doc Autiste » sera supprimé de votre compte Google, avec les rendez-vous
              qu’il contient. Vos rendez-vous eux-mêmes ne sont pas annulés.
            </span>
            <button
              type="button"
              className="btn btn--danger"
              disabled={unlink.isPending}
              onClick={() => unlink.mutate(undefined, { onSuccess: () => setConfirming(false) })}
            >
              {unlink.isPending ? 'Dissociation…' : 'Confirmer la dissociation'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setConfirming(false)}>
              Annuler
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--ghost" onClick={() => setConfirming(true)}>
            Dissocier l’agenda
          </button>
        )}
      </div>
    </>
  );
}

// ─── Partage de l'agenda d'un enfant ──────────────────────────────────────────

const SHARE_LABELS: Record<string, string> = {
  PENDING: 'Invitation envoyée',
  ACCEPTED: 'Reçoit les rendez-vous',
  DECLINED: 'Refusée',
  REVOKED: 'Retirée',
  EXPIRED: 'Expirée',
};

function ShareRow({ share, onRevoke }: { share: ShareDto; onRevoke: () => void }) {
  return (
    <li className="share">
      <div>
        <strong className="set__strong">
          {share.invitedName ?? share.invitedEmail}
          {share.invitedRole ? (
            <span className="share__role">{RELATIVE_ROLE_LABELS[share.invitedRole]}</span>
          ) : null}
        </strong>
        {share.invitedName ? <p className="set__muted">{share.invitedEmail}</p> : null}
        {share.invitedPhone ? <p className="set__muted">{share.invitedPhone}</p> : null}
        {share.status === 'ACCEPTED' && !share.recipientHasCalendar ? (
          <p className="set__muted">
            A accepté, mais n’a pas encore relié d’agenda : rien ne s’y écrit pour l’instant.
          </p>
        ) : null}
      </div>
      <div className="share__end">
        <span className={`share__tag ${share.status === 'ACCEPTED' ? 'is-on' : ''}`}>
          {SHARE_LABELS[share.status] ?? share.status}
        </span>
        <button type="button" className="set__link" onClick={onRevoke}>
          Retirer
        </button>
      </div>
    </li>
  );
}

function ChildShares({ child }: { child: { id: string; firstName: string; birthDate: string } }) {
  const { data: shares } = useChildShares(child.id);
  const invite = useInviteShare(child.id);
  const revoke = useRevokeShare();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<RelativeRole | ''>('');
  const [phone, setPhone] = useState('');
  const [asChild, setAsChild] = useState(false);
  const [open, setOpen] = useState(false);

  const age = ageFrom(child.birthDate);
  const mayBeOwnAccount = age >= DIGITAL_CONSENT_AGE;

  function submit(event: FormEvent) {
    event.preventDefault();
    invite.mutate(
      {
        email,
        name: name || undefined,
        role: role || undefined,
        phone: phone || undefined,
        isChildOwnAccount: asChild || undefined,
      },
      {
        onSuccess: () => {
          setEmail('');
          setName('');
          setRole('');
          setPhone('');
          setAsChild(false);
          setOpen(false);
        },
      },
    );
  }

  return (
    <article className="child">
      <header className="child__head">
        <h3 className="child__name">
          {child.firstName} <span className="set__muted">· {age} ans</span>
        </h3>
        <button type="button" className="set__link" onClick={() => setOpen((value) => !value)}>
          {open ? 'Fermer' : 'Inviter quelqu’un'}
        </button>
      </header>

      {shares && shares.length > 0 ? (
        <ul className="share__list">
          {shares.map((share) => (
            <ShareRow key={share.id} share={share} onRevoke={() => revoke.mutate(share.id)} />
          ))}
        </ul>
      ) : (
        <p className="set__muted">
          Personne d’autre ne reçoit les rendez-vous de {child.firstName}.
        </p>
      )}

      {open ? (
        <form className="set__form" onSubmit={submit}>
          <label className="set__field">
            <span className="label">Adresse Google de la personne</span>
            <input className="field"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="autre.parent@example.fr"
              required
            />
          </label>
          <div className="set__duo">
            <label className="set__field">
              <span className="label">Son nom (facultatif)</span>
              <input
                className="field"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="set__field">
              <span className="label">Qui est-ce pour {child.firstName} ?</span>
              <select
                className="field"
                value={role}
                onChange={(event) => setRole(event.target.value as RelativeRole | '')}
              >
                <option value="">Non précisé</option>
                {RELATIVE_ROLES.map((valeur) => (
                  <option key={valeur} value={valeur}>
                    {RELATIVE_ROLE_LABELS[valeur]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="set__field">
            <span className="label">Son téléphone (facultatif)</span>
            <input
              className="field"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0612345678"
            />
          </label>

          {mayBeOwnAccount ? (
            <label className="set__check">
              <input
                type="checkbox"
                checked={asChild}
                onChange={(event) => setAsChild(event.target.checked)}
              />
              <span>C’est l’adresse de {child.firstName}</span>
            </label>
          ) : (
            <p className="set__note">
              En dessous de {DIGITAL_CONSENT_AGE} ans, {child.firstName} ne peut pas donner seul son
              accord et n’a pas de compte Google autonome. Invitez l’autre parent ou un proche : les
              rendez-vous apparaîtront dans leur agenda.
            </p>
          )}

          <div className="set__actions">
            <button type="submit" className="btn" disabled={invite.isPending}>
              {invite.isPending ? 'Envoi…' : 'Envoyer l’invitation'}
            </button>
            {invite.isError ? <span className="set__err">{message(invite.error)}</span> : null}
          </div>
          <p className="set__muted">
            La personne reçoit un courriel. Rien n’est partagé tant qu’elle n’a pas accepté.
          </p>
        </form>
      ) : null}
    </article>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

/**
 * Une section de réglages.
 *
 * Toutes passent par ici : même carte, même titre, même place pour la phrase
 * d'explication. La page en comptait dix écrites à la main, dont deux sans
 * carte et deux contenant elles-mêmes des cartes — d'où une page qui changeait
 * de grammaire tous les deux blocs.
 */
function Section({
  titre,
  chapeau,
  ton,
  children,
}: {
  titre: string;
  chapeau?: string;
  ton?: 'danger';
  children: ReactNode;
}) {
  return (
    <section className={`set__block card${ton === 'danger' ? ' set__block--danger' : ''}`}>
      <header className="set__entete">
        <div className="set__entete__texte">
          <h2 className="set__h2">{titre}</h2>
          {chapeau ? <p className="set__muted">{chapeau}</p> : null}
        </div>
      </header>
      {children}
    </section>
  );
}

/** Un groupe de sections, annoncé par son intitulé. */
function Groupe({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <div className="set__groupe">
      <h2 className="set__groupeTitre">{titre}</h2>
      {children}
    </div>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const connected = useAccessToken() !== null;
  const { data: user } = useMe(connected);
  const { data: identity } = useIdentity(connected);
  const { data: calendar } = useCalendar(connected);
  const { data: children } = useChildren(connected && user?.role === 'PARENT');
  const { data: received } = useReceivedShares(connected);
  const unlinkGoogle = useUnlinkGoogleIdentity();
  const logout = useLogout();
  const revoke = useRevokeShare();

  useEffect(() => {
    if (!connected) navigate('/', { replace: true });
  }, [connected, navigate]);

  if (!connected || !user) return null;

  const parent = user.role === 'PARENT';
  const roleLabel =
    user.role === 'PARENT' ? 'Compte parent' : user.role === 'PRO' ? 'Compte praticien' : 'Administration';

  return (
    <div className="set">
      <header className="set__tete">
        <h1 className="set__title">Paramètres</h1>
        <span className="set__role">{roleLabel}</span>
      </header>

      <Groupe titre="Mon compte">
        <SectionNom user={user} />

        <EmailBlock hasPassword={identity?.hasPassword ?? true} current={user.email} />

        <Section
          titre={identity?.hasPassword ? 'Mot de passe' : 'Définir un mot de passe'}
          chapeau={
            identity && !identity.hasPassword
              ? 'Votre compte a été créé avec Google et n’en a pas encore.'
              : undefined
          }
        >
          {identity && !identity.hasPassword ? (
            <p className="set__note">
              En définir un vous permet de vous connecter sans Google — et, seulement à partir de
              là, de dissocier votre compte Google.
            </p>
          ) : null}
          <PasswordBlock hasPassword={identity?.hasPassword ?? true} />
        </Section>

        {calendar?.configured || identity?.googleLinked ? (
          <Section titre="Connexion avec Google" chapeau="Distincte de l’agenda, qui est un lien à part.">
            {identity?.googleLinked ? (
              <>
                <div className="set__row">
                  <div>
                    <strong className="set__strong">{identity.googleEmail}</strong>
                    <p className="set__muted">Vous pouvez vous connecter avec ce compte Google.</p>
                  </div>
                </div>
                {identity.canUnlinkGoogle ? (
                  <div className="set__actions">
                    <button
                      type="button"
                      className="btn btn--ghost"
                      disabled={unlinkGoogle.isPending}
                      onClick={() => unlinkGoogle.mutate()}
                    >
                      {unlinkGoogle.isPending ? 'Dissociation…' : 'Ne plus se connecter avec Google'}
                    </button>
                  </div>
                ) : (
                  <p className="set__note">
                    Définissez d’abord un mot de passe : sans lui, dissocier Google vous empêcherait
                    de vous connecter.
                  </p>
                )}
                {unlinkGoogle.isError ? <p className="set__err">{message(unlinkGoogle.error)}</p> : null}
              </>
            ) : (
              <p className="set__muted">
                Aucun compte Google n’est associé à votre connexion. Vous vous connectez avec votre
                adresse et votre mot de passe.
              </p>
            )}
          </Section>
        ) : null}
      </Groupe>

      {parent ? (
        <Groupe titre="Ma famille">
          <SectionProfilParent />

          <SectionEnfants />

        </Groupe>
      ) : null}

      <Groupe titre="Agenda">
        <Section titre="Agenda Google" chapeau="Vos rendez-vous écrits dans un agenda dédié, jamais ailleurs.">
          <CalendarSection />
        </Section>

        {parent ? (
          <Section
            titre="Partager l’agenda d’un enfant"
            chapeau="La personne invitée voit la date, le praticien et le type de consultation — rien d’autre du dossier."
          >
            {children && children.length > 0 ? (
              <div className="set__liste">
                {children.map((child) => (
                  <ChildShares key={child.id} child={child} />
                ))}
              </div>
            ) : (
              <p className="set__muted">
                L’autre parent, un proche ou un accompagnant peut recevoir les rendez-vous d’un
                enfant dans son propre agenda. Il faut d’abord créer sa fiche enfant.
              </p>
            )}
          </Section>
        ) : null}

        {received && received.length > 0 ? (
          <Section titre="Ce que l’on vous partage">
            <ul className="share__list">
              {received.map((share) => (
                <li className="share" key={share.id}>
                  <div>
                    <strong className="set__strong">Rendez-vous de {share.childFirstName}</strong>
                    <p className="set__muted">Partagé par {share.invitedEmail}</p>
                  </div>
                  <button type="button" className="set__link" onClick={() => revoke.mutate(share.id)}>
                    Ne plus recevoir
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </Groupe>

      <Groupe titre="Mon compte, la fin">
        <Section
          titre="Supprimer mon compte"
          chapeau="Droit à l’effacement (RGPD art. 17). Le détail de ce que cela emporte, et de ce qui vous reste acquis, s’affiche avant toute confirmation."
          ton="danger"
        >
          <SuppressionCompte
            onSupprime={() => {
              // Le serveur a déjà révoqué les sessions : on vide la session
              // locale sans rappeler la route de déconnexion, qui répondrait 401.
              logout.mutate(undefined, { onSuccess: () => navigate('/', { replace: true }) });
            }}
          />
        </Section>
      </Groupe>
    </div>
  );
}
