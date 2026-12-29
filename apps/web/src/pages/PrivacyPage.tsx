import { PRIVACY_VERSION } from '@paps/shared';
import './LegalPage.css';

/**
 * Politique de confidentialité.
 *
 * Écrite d'après le modèle de données réel, pas d'après un gabarit : chaque
 * catégorie annoncée ici correspond à une table, chaque durée à un comportement
 * du serveur, chaque droit à une route qui existe. Un texte qui promettrait
 * autre chose que ce que fait le code serait pire que pas de texte du tout.
 *
 * Le responsable de traitement est renseigné d'après le registre officiel des
 * entreprises. Reste entre crochets l'hébergeur, qui dépend du contrat à signer.
 */
export function PrivacyPage() {
  return (
    <article className="legal">
      <header className="legal__tete">
        <h1 className="legal__titre">Politique de confidentialité</h1>
        <p className="legal__version">
          Version {PRIVACY_VERSION} — applicable à compter de cette date.
        </p>
      </header>

      <section className="legal__bloc">
        <h2>Qui traite vos données</h2>
        <p>
          Le responsable du traitement est <strong>[Nom de l’éditeur]</strong>,
          entrepreneur individuel, dont le siège est situé{' '}
          <strong>[Adresse de l’éditeur]</strong>, immatriculé sous le numéro
          SIREN <strong>[Numéro SIREN]</strong>.
        </p>
        <p>
          Pour toute question relative à vos données ou pour exercer vos droits :{' '}
          <a href="mailto:contact@example.org">
            contact@example.org
          </a>
          . Nous répondons dans un délai d’un mois (RGPD art. 12.3).
        </p>
      </section>

      <section className="legal__bloc">
        <h2>Ce que nous collectons, et pourquoi</h2>

        <h3>Votre compte</h3>
        <p>
          Adresse électronique, mot de passe (jamais conservé en clair : seule
          une empreinte l’est), nom affiché et, si vous le renseignez, numéro de
          téléphone. Ces données permettent de vous identifier, de vous
          connecter et de vous joindre au sujet d’un rendez-vous.
        </p>
        <p className="legal__base">
          Base légale : exécution du contrat qui nous lie (RGPD art. 6.1.b).
        </p>

        <h3>Votre identité civile</h3>
        <p>
          Prénom, nom, date de naissance, lien avec l’enfant, adresse postale.
          Elles accompagnent vos demandes de rendez-vous : un praticien doit
          savoir à qui il répond.
        </p>
        <p className="legal__base">Base légale : exécution du contrat.</p>

        <h3>La fiche de votre enfant</h3>
        <p>
          Prénom, date de naissance, situation vis-à-vis du diagnostic, besoins
          prioritaires, approches déjà suivies et notes libres. Ces informations
          sont des <strong>données concernant la santé</strong> au sens de
          l’article 9 du RGPD. Elles servent à orienter la recherche vers les
          spécialités pertinentes et à donner du contexte au praticien que vous
          sollicitez.
        </p>
        <p className="legal__base">
          Base légale : votre <strong>consentement explicite</strong> (RGPD
          art. 9.2.a), recueilli séparément au moment où vous créez la fiche, et
          retirable à tout moment en supprimant cette fiche.
        </p>

        <h3>Vos rendez-vous et vos messages</h3>
        <p>
          Dates, mode de consultation, motif, échanges avec le praticien.
          Nécessaires au fonctionnement même du service.
        </p>
        <p className="legal__base">Base légale : exécution du contrat.</p>

        <h3>Votre agenda Google, si vous le reliez</h3>
        <p>
          La liaison est facultative et se défait à tout moment. Nous demandons
          le périmètre le plus étroit que Google propose —{' '}
          <code>calendar.app.created</code> — qui ne donne accès{' '}
          <strong>qu’aux agendas créés par l’application</strong>. Nous créons un
          agenda dédié et n’écrivons que dedans : vos agendas personnels nous
          restent inaccessibles, y compris en lecture.
        </p>
        <p>
          Le jeton d’accès délivré par Google est conservé{' '}
          <strong>chiffré</strong>. Dissocier l’agenda supprime cet agenda dédié
          et le jeton.
        </p>
        <p className="legal__base">
          Base légale : votre consentement (RGPD art. 6.1.a).
        </p>
      </section>

      <section className="legal__bloc">
        <h2>Qui y a accès</h2>
        <p>
          <strong>Les praticiens ne voient rien par défaut.</strong> Un praticien
          n’accède au nom, au téléphone et à l’adresse électronique d’un parent,
          ainsi qu’au prénom, à l’âge et à la date de naissance de l’enfant,{' '}
          <strong>qu’à partir d’un rendez-vous confirmé</strong>. Une demande en
          attente, refusée ou annulée n’ouvre aucun accès.
        </p>
        <p>
          <strong>L’adresse postale reste fermée</strong>, y compris après un
          rendez-vous confirmé, sauf si vous avez explicitement demandé une
          consultation <strong>à domicile</strong> — auquel cas elle s’ouvre,
          parce qu’il faut bien s’y rendre. Votre propre date de naissance n’est
          jamais transmise à un praticien.
        </p>
        <p>
          Nos sous-traitants : notre hébergeur <strong>[hébergeur]</strong>, et
          Google pour la seule synchronisation d’agenda si vous l’avez activée.
          Aucune donnée n’est vendue, louée, ni transmise à des fins
          publicitaires.
        </p>
      </section>

      <section className="legal__bloc">
        <h2>Combien de temps nous les gardons</h2>
        <ul>
          <li>
            <strong>Compte actif</strong> : tant que vous l’utilisez.
          </li>
          <li>
            <strong>Après suppression</strong> : trente jours pendant lesquels
            rien n’est détruit — vous reconnecter rétablit tout. Passé ce délai,
            l’effacement est réel et irréversible.
          </li>
          <li>
            <strong>Droits payés</strong> : une empreinte chiffrée de votre
            adresse est conservée trois ans après l’effacement, à seule fin de
            vous rendre ce que vous aviez payé si vous recréez un compte. Elle ne
            permet ni de retrouver votre adresse, ni de vous écrire.
          </li>
          <li>
            <strong>Messages et rendez-vous passés</strong> : conservés, mais
            détachés de votre identité. Un fil de discussion amputé de la moitié
            de ses messages n’aurait plus de sens pour votre interlocuteur, et le
            praticien doit pouvoir justifier son activité.
          </li>
        </ul>
      </section>

      <section className="legal__bloc">
        <h2>Vos droits</h2>
        <p>
          Vous disposez d’un droit d’accès, de rectification, d’effacement, de
          limitation, d’opposition et de portabilité, ainsi que du droit de
          retirer votre consentement à tout moment.
        </p>
        <p>
          <strong>Ces droits s’exercent depuis l’application</strong>, sans
          passer par un support : vos informations personnelles et celles de vos
          enfants se corrigent dans « Paramètres », et la suppression du compte
          s’y trouve également, avec le détail de ce qu’elle emporte affiché
          avant toute confirmation.
        </p>
        <p>
          Vous pouvez introduire une réclamation auprès de la{' '}
          <a
            href="https://www.cnil.fr/fr/plaintes"
            target="_blank"
            rel="noreferrer noopener"
          >
            Commission nationale de l’informatique et des libertés
          </a>
          .
        </p>
      </section>

      <section className="legal__bloc">
        <h2>Les enfants</h2>
        <p>
          Le service s’adresse aux <strong>parents et représentants légaux</strong>,
          pas aux enfants. Les informations concernant un enfant sont saisies par
          son représentant légal, sous sa responsabilité.
        </p>
        <p>
          Lorsqu’une invitation à suivre les rendez-vous dans un agenda vise
          l’enfant lui-même, elle est refusée en dessous de{' '}
          <strong>quinze ans</strong> : c’est l’âge à partir duquel un mineur peut
          consentir seul en France (RGPD art. 8, loi Informatique et Libertés
          art. 45).
        </p>
      </section>

      <section className="legal__bloc">
        <h2>Sécurité</h2>
        <p>
          Les échanges avec nos serveurs sont chiffrés. Les mots de passe sont
          conservés sous forme d’empreinte calculée avec Argon2, les jetons
          d’accès à Google sous forme chiffrée, et les jetons d’invitation ne
          sont stockés que hachés : une copie de notre base ne permettrait ni de
          se connecter à votre place, ni d’accepter une invitation à votre place.
        </p>
      </section>

      <section className="legal__bloc">
        <h2>Modifications</h2>
        <p>
          Chaque version de ce document porte une date. Nous conservons la
          version que vous avez acceptée. Une modification touchant à la nature
          des traitements vous sera notifiée et, s’agissant des données de santé,
          votre consentement vous sera redemandé.
        </p>
      </section>
    </article>
  );
}
