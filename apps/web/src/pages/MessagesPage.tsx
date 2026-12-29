import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { ConversationSummary, MessageDto } from '@paps/shared';
import { ApiError } from '../api/client';
import {
  useAccessToken,
  useConversation,
  useConversations,
  useMe,
  useSendMessage,
} from '../api/hooks';
import { Icone } from '../components/Icone';
import './MessagesPage.css';

function heure(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

/** « Aujourd'hui », « Hier », sinon la date — un fil se lit par journées. */
function jour(iso: string): string {
  const date = new Date(iso);
  const aujourdhui = new Date();
  const hier = new Date();
  hier.setDate(hier.getDate() - 1);
  const memeJour = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (memeJour(date, aujourdhui)) return "Aujourd'hui";
  if (memeJour(date, hier)) return 'Hier';
  return date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function initiales(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(mot => mot[0]?.toUpperCase() ?? '')
    .join('');
}

function Fil({ messages }: { messages: MessageDto[] }) {
  const bas = useRef<HTMLDivElement>(null);

  // On se place en bas à l'arrivée d'un message : un fil se lit par la fin.
  useEffect(() => {
    bas.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  let dernierJour = '';

  return (
    <div className="msg__fil">
      {messages.map(message => {
        const j = jour(message.createdAt);
        const nouveauJour = j !== dernierJour;
        dernierJour = j;
        return (
          <div key={message.id}>
            {nouveauJour ? <p className="msg__jour">{j}</p> : null}
            <div className={`msg__bulle ${message.isMine ? 'msg__bulle--moi' : ''}`}>
              {message.kind !== 'TEXT' ? (
                <span className="msg__nature">
                  <Icone nom="etincelle" /> {message.kind === 'APPOINTMENT' ? 'Rendez-vous' : 'Système'}
                </span>
              ) : null}
              <p className="msg__texte">{message.content}</p>
              <span className="msg__heure">{heure(message.createdAt)}</span>
            </div>
          </div>
        );
      })}
      <div ref={bas} />
    </div>
  );
}

function Entree({ conversationId }: { conversationId: string }) {
  const envoyer = useSendMessage(conversationId);
  const [texte, setTexte] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const soumettre = (event: FormEvent) => {
    event.preventDefault();
    const contenu = texte.trim();
    if (!contenu) return;
    setErreur(null);
    envoyer.mutate(contenu, {
      onSuccess: () => setTexte(''),
      onError: cause =>
        setErreur(cause instanceof ApiError ? cause.message : 'Le message n’est pas parti.'),
    });
  };

  return (
    <form className="msg__entree" onSubmit={soumettre}>
      {erreur ? <p className="msg__erreur">{erreur}</p> : null}
      <div className="msg__entree-ligne">
        <textarea
          className="field msg__zone"
          value={texte}
          onChange={event => setTexte(event.target.value)}
          onKeyDown={event => {
            // Entrée envoie, Maj+Entrée va à la ligne : c'est l'habitude de
            // toutes les messageries, et écrire un paragraphe reste possible.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              soumettre(event);
            }
          }}
          placeholder="Écrire un message…"
          rows={1}
        />
        <button type="submit" className="btn" disabled={envoyer.isPending || !texte.trim()}>
          {envoyer.isPending ? 'Envoi…' : 'Envoyer'}
        </button>
      </div>
    </form>
  );
}

function Ligne({
  fil,
  actif,
  onOuvrir,
}: {
  fil: ConversationSummary;
  actif: boolean;
  onOuvrir: () => void;
}) {
  return (
    <button
      type="button"
      className={`msg__ligne ${actif ? 'is-on' : ''}`}
      onClick={onOuvrir}
    >
      <span className="msg__avatar">{initiales(fil.counterpart.displayName)}</span>
      <span className="msg__ligne-corps">
        <span className="msg__ligne-tete">
          <span className="msg__nom">{fil.counterpart.displayName}</span>
          {fil.unreadCount > 0 ? <span className="msg__pastille">{fil.unreadCount}</span> : null}
        </span>
        <span className="msg__sous">{fil.counterpart.subtitle}</span>
        {fil.lastMessage ? (
          <span className="msg__apercu">
            {fil.lastMessage.isMine ? 'Vous : ' : ''}
            {fil.lastMessage.content}
          </span>
        ) : (
          <span className="msg__apercu msg__apercu--vide">Aucun message</span>
        )}
      </span>
    </button>
  );
}

/**
 * Messagerie.
 *
 * Même écran pour les deux rôles : un parent et un praticien voient le même
 * fil, chacun depuis son côté — c'est le serveur qui décide de qui est
 * « l'autre partie ». Faute de temps réel, la page relit périodiquement plutôt
 * que d'attendre un rechargement manuel.
 */
export function MessagesPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const connecte = useAccessToken() !== null;
  const { data: moi } = useMe(connecte);
  const { data: fils, isPending } = useConversations(connecte);
  const { data: thread } = useConversation(id);

  useEffect(() => {
    if (!connecte) navigate('/', { replace: true });
  }, [connecte, navigate]);

  if (!connecte || !moi) return null;
  if (isPending) return <p className="msg__vide">Chargement…</p>;

  const liste = fils ?? [];
  // Sur téléphone, la liste et le fil ne cohabitent pas : ouvrir un fil
  // remplace la liste, et un bouton ramène en arrière.
  const filOuvert = Boolean(id);

  return (
    <div className={`msg ${filOuvert ? 'msg--ouvert' : ''}`}>
      <aside className="msg__liste">
        <h1 className="msg__titre">Échanges</h1>
        {liste.length > 0 ? (
          liste.map(fil => (
            <Ligne
              key={fil.id}
              fil={fil}
              actif={fil.id === id}
              onOuvrir={() => navigate(`/messages/${fil.id}`)}
            />
          ))
        ) : (
          <p className="msg__vide">
            Aucun échange pour l’instant. Une conversation s’ouvre à la première prise de
            rendez-vous.
          </p>
        )}
      </aside>

      <section className="msg__panneau">
        {!id ? (
          <p className="msg__vide msg__vide--centre">
            Choisissez un échange pour le lire.
          </p>
        ) : !thread ? (
          <p className="msg__vide">Chargement…</p>
        ) : (
          <>
            <header className="msg__tete">
              <button
                type="button"
                className="msg__retour"
                onClick={() => navigate('/messages')}
                aria-label="Revenir à la liste"
              >
                ‹
              </button>
              <span className="msg__avatar">
                {initiales(thread.conversation.counterpart.displayName)}
              </span>
              <span className="msg__tete-corps">
                <span className="msg__nom">{thread.conversation.counterpart.displayName}</span>
                <span className="msg__sous">{thread.conversation.counterpart.subtitle}</span>
              </span>
            </header>

            {thread.messages.length > 0 ? (
              <Fil messages={thread.messages} />
            ) : (
              <p className="msg__vide msg__vide--centre">
                Aucun message. Écrivez le premier.
              </p>
            )}

            <Entree conversationId={thread.conversation.id} />
          </>
        )}
      </section>
    </div>
  );
}
