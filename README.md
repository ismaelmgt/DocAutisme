# Doc Autiste — annuaire de praticiens spécialisés autisme enfant

Un parent cherche un orthophoniste, un psychomotricien ou un pédopsychiatre
pour son enfant, le trouve, réserve un créneau, échange avec lui. Gratuitement.
Le praticien remplit son agenda et paie, s'il le souhaite, pour passer devant
dans les résultats.

Trois clients, une seule API : un **site web**, une application **iOS** et une
application **Android**.

> Le dossier s'appelle `paps/` et non `Pap's/` : l'apostrophe casse les builds
> Xcode et Gradle.

---

## Table des matières

1. [Ce qui existe](#1--ce-qui-existe)
2. [Démarrer](#2--démarrer)
3. [Outils requis](#3--outils-requis)
4. [Architecture](#4--architecture)
5. [Le modèle de données](#5--le-modèle-de-données)
6. [Décisions structurantes](#6--décisions-structurantes)
7. [Comment coder dedans](#7--comment-coder-dedans)
8. [Les tests](#8--les-tests)
9. [Déployer](#9--déployer)
10. [Obligations légales](#10--obligations-légales)
11. [Ce qui reste à faire](#11--ce-qui-reste-à-faire)
12. [Pièges connus](#12--pièges-connus)

---

## 1 · Ce qui existe

**749 vérifications de bout en bout passent sur l'API réelle**, sans aucun
échec. Le détail du périmètre, client par client :

### Côté parent

| Fonction | Site | iOS / Android |
|---|:--:|:--:|
| Annuaire : recherche par ville, spécialité, approche, rayon | ✅ | ✅ |
| Fiche praticien, tarif, modes de consultation | ✅ | ✅ |
| Favoris | ✅ | ✅ |
| Fiches enfant : création, modification, suppression | ✅ | ✅ |
| Réservation sur créneau réel | ✅ | ✅ |
| Agenda de ses rendez-vous, annulation, déplacement | ✅ | ✅ |
| Messagerie avec le praticien | ✅ | ✅ |
| Parcours de suivi | ❌ | ✅ |
| Notifications | ❌ | ✅ |
| Identité civile, rectification (RGPD art. 16) | ✅ | ✅ |
| Suppression de compte, recouvrement des droits payés | ✅ | ✅ |
| Agenda Google : liaison, synchronisation, partage | ✅ | partiel |

### Côté praticien

| Fonction | Site | iOS / Android |
|---|:--:|:--:|
| Fiche publique : bio, tarif, approches, coordonnées | ✅ | ✅ |
| Semaine type : plages d'exercice par jour et par mode | ✅ | ✅ |
| Fermetures : une journée, une période, un jour chaque semaine | ✅ | ✅ |
| File des demandes : confirmation, refus, annulation | ✅ | ✅ |
| Annuaire de ses patients, fiche patient | ✅ | ✅ |
| Parcours de suivi | ❌ | ✅ |
| Dossier de vérification professionnelle (RPPS / ADELI) | ❌ | ✅ |

### Côté administration

Console de modération — file des fiches en attente, approbation, suspension,
retrait, mots proscrits, décisions de vérification. **Mobile seulement.**

### Ce qui n'existe nulle part

- **Le dépôt d'avis.** Le modèle `Review` est en base et alimente la note
  affichée *et* le tri par note, mais **aucune route ne permet d'en écrire un**.
  Les trois avis présents viennent du jeu de données.
- **L'encaissement.** Aucun paiement n'est branché, d'aucun côté.

---

## 2 · Démarrer

```bash
git clone <dépôt> paps && cd paps
make setup
```

`make setup` installe les dépendances, génère les secrets JWT, démarre
PostgreSQL + Redis + MinIO dans Docker, applique les 27 migrations et charge le
jeu de données de démonstration.

Ensuite, **un onglet de terminal par serveur** — ils tournent en continu :

```bash
make api            # onglet 1 — API sur http://localhost:4800/api
make metro          # onglet 2 — bundler React Native, port 4810
make mobile-ios     # onglet 3 — compile et lance sur le simulateur
```

Pour le site :

```bash
pnpm --filter @paps/web dev    # http://localhost:4805
```

`make help` liste toutes les commandes.

### Comptes de démonstration

Mot de passe commun : `PapsDev2026!`

| Rôle | Adresse |
|---|---|
| Parent | `marie.dupont@example.fr` |
| Praticien | `elodie.martin@ortho-autisme.fr` |
| Administration | `admin@paps.fr` |

### Ports

| Port | Service | Pourquoi celui-là |
|---|---|---|
| 4800 | API | |
| 4801 | PostgreSQL | |
| 4802 | Redis | |
| 4803 | MinIO | pièces des dossiers de vérification |
| 4804 | Console MinIO | |
| 4805 | Site web | |
| 4810 | Metro (React Native) | **8081, son défaut, était déjà pris** |

---

## 3 · Outils requis

| Outil | Version | Pour quoi |
|---|---|---|
| **Node** | ≥ 22 | tout |
| **pnpm** | 11.25 | gestionnaire d'espaces de travail |
| **Docker** | récent | PostgreSQL 16 + PostGIS, Redis, MinIO |
| **Xcode** | 16+ | iOS — macOS uniquement |
| **CocoaPods** | via Bundler | dépendances natives iOS |
| **JDK** | 21 | Android |
| **Android SDK** | 35 | Android |

Android se met en place d'un coup : `./scripts/setup-android.sh` installe la
chaîne complète et crée un émulateur Pixel 8. Environ 3 Go. Le script accepte
les licences du SDK en votre nom — c'est pour cela qu'il n'est pas lancé
automatiquement par `make setup`.

iOS, après tout changement de dépendances : `make pods`.

---

## 4 · Architecture

```
paps/
├── apps/api         API NestJS 11 (adaptateur Fastify) + Prisma 6 + PostgreSQL 16/PostGIS
├── apps/web         Site React 19 + Vite 6 + react-router 7 + TanStack Query 5
├── apps/mobile      App React Native 0.87 CLI — iOS et Android, SANS Expo
├── packages/shared  Types, énumérations, schémas Zod, tarifs — partagés par les quatre
├── deploy/          Caddyfile (TLS automatique)
├── design/          Maquettes HTML du parcours métier
└── scripts/         déploiement, sauvegarde, tests métier, audit de persistance
```

### Un seul contrat

`packages/shared` porte les types, les énumérations métier et les schémas de
validation Zod. **L'API valide ses requêtes entrantes avec ces schémas ; le site
et les apps valident leurs formulaires avec les mêmes.** Les règles ne peuvent
pas diverger entre client et serveur.

C'est le point le plus important du dépôt. Une règle métier s'écrit **une
fois**, dans `packages/shared/src/schemas.ts`, et les quatre côtés la
respectent.

Après toute modification de `packages/shared`, il faut le recompiler — les
autres paquets consomment le **résultat compilé**, pas les sources :

```bash
pnpm --filter @paps/shared build
```

### Modules de l'API

| Module | Responsabilité |
|---|---|
| `access` | qui a le droit de voir quoi |
| `auth` | inscription, connexion, jetons, Google, suppression de compte |
| `booking` | créneaux, disponibilités, rendez-vous, parcours de suivi, rappels |
| `calendar` | agenda Google, partage de l'agenda d'un enfant |
| `children` | fiches enfant |
| `common` | Prisma, chiffrement, stockage, validation, erreurs |
| `conversations` | messagerie |
| `favorites` | favoris |
| `moderation` | console d'administration |
| `notifications` | notifications et courriels |
| `parent` | identité civile |
| `specialists` | annuaire, fiches, recherche géographique |
| `verification` | dossiers RPPS / ADELI |

---

## 5 · Le modèle de données

28 modèles dans `apps/api/prisma/schema.prisma`. Les pivots :

- **`User`** — compte, rôle (`PARENT` / `PRO` / `ADMIN`), identité de connexion.
  `deletedAt` et `purgeAfter` portent la suppression différée.
- **`ParentProfile`** — identité civile du parent. Séparée de `User` **parce
  qu'un praticien n'en a pas**, et pour qu'un effacement RGPD puisse la
  supprimer sans détruire le compte ni les fils de discussion.
- **`Child`** — l'enfant. **Donnée de santé au sens de l'article 9 du RGPD** :
  diagnostic, besoins, approches suivies, notes libres.
- **`Specialist`** — la fiche publique. `status` vaut `PENDING` à la création
  et après toute édition éditoriale.
- **`AvailabilityRule`** — la semaine type.
  **`AvailabilityException`** — les fermetures, groupées par `groupId`
  lorsqu'elles sont posées en lot.
- **`Appointment`** — le rendez-vous et ses états.
- **`CalendarLink`**, **`CalendarEvent`**, **`ChildCalendarShare`** — agenda
  Google.
- **`EntitlementClaim`** — les droits payés mis de côté à la suppression d'un
  compte, indexés par une **empreinte HMAC de l'adresse**, jamais par l'adresse
  elle-même.

**Les montants sont des entiers, en centimes.** Jamais de flottant.

---

## 6 · Décisions structurantes

### Le parent ne paie rien

Une famille d'enfant autiste est déjà exsangue ; lui vendre le numéro d'un
orthophoniste fermait la porte à celles qui en ont le plus besoin. La
plateforme se rémunère **côté praticien** : 39 €/mois hors taxes pour passer
devant dans les résultats, avec un badge.

Conséquence technique majeure : cet abonnement est un **service professionnel
entre entreprises**, pas du contenu numérique vendu au grand public. Il n'entre
donc pas dans l'achat intégré obligatoire d'Apple et se règle hors application.
L'ancien modèle — faire payer le parent — l'aurait imposé.

Le classement payant est **annoncé** en pied de page, comme l'exige l'article
L111-7 du code de la consommation. Cette phrase devra disparaître le jour où le
tri payant disparaîtrait.

### Le serveur seul décide de ce qu'un praticien voit

Trois règles, posées côté serveur et non dans l'écran :

1. **Aucun rendez-vous confirmé → la famille n'existe pas** pour ce praticien.
   Une demande en attente, refusée ou annulée ne crée aucun lien.
2. **L'adresse postale** ne s'ouvre que si un rendez-vous **à domicile** est
   confirmé. Au cabinet : la ville seulement.
3. **La date de naissance du parent n'est jamais transmise.** Celle de l'enfant
   l'est — elle sert au soin.

`SpecialistSummary` ne contient **aucun champ de contact** : il est
structurellement impossible de faire fuiter un téléphone depuis l'annuaire.

### Identité ≠ agenda

Se connecter avec Google et synchroniser un agenda Google sont **deux liens
distincts**. On peut faire l'un sans l'autre. Et on ne délie pas Google tant
qu'aucun mot de passe n'existe — sinon la personne se retrouve enfermée dehors.

Le périmètre demandé est le plus étroit que Google propose,
`calendar.app.created` : il ne donne accès **qu'aux agendas créés par
l'application**. Les agendas personnels restent inaccessibles, y compris en
lecture.

### Un praticien porte un seul nom

La base a deux colonnes `displayName` — une sur le compte, une sur la fiche.
**La fiche fait foi**, puisque c'est l'identité professionnelle publiée ; le
compte la recopie à chaque modification. Sans cela, les familles verraient un
nom dans l'annuaire et un autre dans la messagerie.

### La géolocalisation est réelle

PostGIS calcule les distances, un index GiST sert la recherche par rayon.

---

## 7 · Comment coder dedans

### Conventions

**Le code et les commentaires sont en français.** Les noms de variables aussi
quand le domaine l'est (`fermeture`, `creneau`, `accord`). Les champs JSON et
les API publiques restent en anglais.

**Les commentaires expliquent *pourquoi*, jamais *quoi*.** Le dépôt en est
rempli, et c'est délibéré : ils documentent des décisions dont le code seul ne
rend pas compte.

### La règle qui coûte le plus cher quand on l'oublie

**Trois clients, une seule API.** Une fonction livrée seulement sur le site est
à moitié faite. Aucun compilateur ne le signalera — la fonction sera simplement
absente du mobile.

Repère rapide, pour comparer ce que chaque client appelle :

```bash
grep -rhoE "'(/[a-z0-9/:{}$._-]+)'" apps/mobile/src/api/*.ts | sort -u > /tmp/mob
grep -rhoE "'(/[a-z0-9/:{}$._-]+)'" apps/web/src/api/hooks.ts | sort -u > /tmp/web
comm -23 /tmp/web /tmp/mob     # présent sur le site, absent du mobile
```

**Mutualiser les formulaires, jamais les recopier.** `ChildForm` côté mobile,
`ChampsEnfant` côté site : deux copies dérivent dès la première correction.

### Ajouter un champ, de bout en bout

1. `apps/api/prisma/schema.prisma` — le modèle
2. `pnpm --filter @paps/api db:migrate -- --name mon_changement`
3. `packages/shared/src/dto.ts` et `schemas.ts` — le contrat
4. `pnpm --filter @paps/shared build`
5. le service et le contrôleur de l'API
6. le site **et** les deux apps
7. une vérification dans `scripts/test-*.sh`

### Vérifier

```bash
pnpm typecheck                 # tous les paquets
pnpm lint
pnpm --filter @paps/web build
```

---

## 8 · Les tests

Ce ne sont pas des tests unitaires : ce sont **18 scripts bash qui frappent
l'API réelle**, sur une vraie base, et qui vérifient le résultat **en base** et
non seulement le code HTTP. Une API qui répondrait 200 sans rien écrire ne
passerait pas.

```bash
make test                            # la suite métier
bash scripts/audit-persistance.sh    # tour CRUD complet + intégrité référentielle
```

Chaque suite **nettoie ses propres comptes au démarrage** — sans cela la base
accumule des centaines de comptes fantômes qui faussent toute statistique.
État stationnaire : 18 comptes.

Les suites se lancent **l'une après l'autre**, jamais en parallèle : elles se
marchent dessus.

### Le piège bash qui a mordu deux fois

```bash
# ✗ bash développe les accolades : le corps est éclaté sur la virgule
curl -d '{"a":1,"b":2}'

# ✓ par une variable, ou `set +B` en tête de script
B='{"a":1,"b":2}'; curl -d "$B"
```

Et : **ne jamais poser `Content-Type: application/json` sur une requête sans
corps** — Fastify répond 400 « Body is not valid JSON ».

---

## 9 · Déployer

```bash
cp .env.prod.example .env.prod && $EDITOR .env.prod
./scripts/deploy.sh
```

Le script refuse les secrets vides, trop courts ou laissés à leur valeur
d'exemple ; il sauvegarde la base, construit l'image, démarre la pile et
**attend que l'API réponde réellement** avant de se déclarer terminé.

Caddy obtient et renouvelle le certificat TLS seul. PostgreSQL, Redis et MinIO
**n'exposent aucun port sur l'hôte** : ils ne sont joignables que par l'API. Les
migrations sont appliquées au démarrage du conteneur — un déploiement ne peut
pas partir avec un schéma en retard sur le code.

| Commande | Effet |
|---|---|
| `make deploy` | déploiement complet |
| `make logs` | journaux de l'API |
| `make backup` | sauvegarde de la base |
| `./scripts/restore.sh <fichier>` | restauration |

**Le site n'est pas encore dans la pile de production** : il faudra l'ajouter au
`docker-compose.prod.yml` et au `Caddyfile`.

---

## 10 · Obligations légales

Ce service traite des **données de santé concernant des enfants**. Ce n'est pas
un détail de conformité : c'est la contrainte qui structure le produit.

### Ce qui est en place

- **Politique de confidentialité versionnée** (`/confidentialite`), écrite
  d'après le modèle de données réel : chaque catégorie annoncée correspond à une
  table, chaque durée à un comportement du serveur, chaque droit à une route qui
  existe.
- **Preuve du consentement** : on stocke la **version acceptée**, pas seulement
  une date (`users.acceptedTermsVersion`). L'article 7.1 exige de pouvoir
  démontrer à quoi la personne a consenti — ce qu'une date seule ne permet pas
  dès que le texte évolue.
- **Consentement santé séparé** (art. 9.2.a), décoché par défaut, recueilli **à
  la création de la fiche enfant** — là où la donnée sensible arrive. Un accord
  donné à l'inscription, alors que l'enfant n'existe pas encore, ne serait pas
  spécifique.
- **Droit de rectification** (art. 16) depuis l'application, sans passer par un
  support.
- **Droit à l'effacement** (art. 17) : trente jours de grâce pendant lesquels
  revenir rétablit tout, puis effacement réel. Les droits payés restent
  réclamables trois ans via une **empreinte HMAC** de l'adresse, qui ne permet
  ni de la retrouver ni d'écrire à qui que ce soit.
- **Seuil de quinze ans** pour qu'un mineur consente seul (art. 8 RGPD,
  art. 45 loi Informatique et Libertés).

### Responsable de traitement

L'éditeur du service. Ses coordonnées sont retirées de cette version publique ; elles sont à
compléter dans `apps/web/src/pages/PrivacyPage.tsx` avant toute mise en ligne.

### Ce qui manque

- **Hébergement HDS.** Héberger des données de santé pour le compte d'un tiers
  impose un hébergeur certifié (art. L1111-8 du code de la santé publique). Un
  VPS ordinaire ne convient pas. **Tant qu'aucune donnée réelle n'est en base le
  risque est nul ; il commence au premier vrai parent.**
- **Registre des traitements** (art. 30) — aucune dispense pour les données de
  santé.
- **Analyse d'impact** (art. 35) — la CNIL l'exige pour les traitements de
  santé.

---

## 11 · Ce qui reste à faire

### Bloquant pour une mise en production

| # | Sujet | Pourquoi |
|---|---|---|
| 1 | **Enregistrer `docautiste.fr`** | Le domaine **n'appartient à personne**. Le code le référence partout : adresse d'expédition, liens d'invitation, identifiant d'application `fr.docautiste.app`. Google exigera d'en prouver la propriété. |
| 2 | **Hébergeur HDS** | Voir ci-dessus. Décide du budget et du délai. |
| 3 | **Un fournisseur SMTP** | Sans `SMTP_HOST`, le transport « log » écrit le message dans les journaux. **Aucune invitation, aucun rappel ne part — et aucune erreur ne le signale.** |
| 4 | **Projet Google Cloud + vérification OAuth** | `GOOGLE_CLIENT_ID` est vide. **Tout l'agenda Google n'a jamais tourné pour de vrai** : 67 tests passent contre une API qui n'a jamais vu Google. La vérification d'un périmètre sensible prend des semaines et réclame domaine vérifié, politique publiée et vidéo de démonstration. |
| 5 | **Compte Apple Developer** | 99 €/an, non souscrit. Le certificat présent sur la machine d'origine est un certificat de développement — insuffisant pour publier. |
| 6 | **Clé de publication Android** | Le build de release lisait la **clé de débogage** ; il lit désormais `PAPS_STORE_FILE` dans `~/.gradle/gradle.properties`. **La clé reste à créer — la perdre interdit définitivement toute mise à jour sur Google Play.** |

### Fonctionnel

- **Dépôt d'avis.** Aucune route. La note affichée et le tri par note reposent
  sur trois avis du jeu de données.
- **Encaissement de l'abonnement praticien.** Rien n'est branché.
- **Liaison de l'agenda Google depuis le mobile.** Le bouton ouvre le **site** ;
  il faudrait un client PKCE natif.
- **Parité restante du site** : notifications, parcours de suivi, console
  d'administration et dossier de vérification n'existent que sur mobile.
- **Notifications push** application fermée : clés FCM / APNs absentes.
- **Le site dans la pile de production** (compose + Caddy).

### Dette identifiée

- **`diagnosisStatus` subsiste sur une fiche enfant supprimée.** La suppression
  vide les notes, les besoins et les approches, mais cet enum est non-nullable.
  La solution propre : recopier le prénom sur le rendez-vous à la réservation,
  puis supprimer réellement la fiche — au prix de la disparition des parcours de
  suivi de cet enfant. **Arbitrage non tranché.**
- `apps/mobile/README.md` est encore le gabarit React Native d'origine.

---

## 12 · Pièges connus

**Ne jamais placer ce projet dans un dossier synchronisé iCloud.** Sur la
machine d'origine, iCloud synchronisait `node_modules` en continu et saturait le
processeur à 578 %.

**`apps/mobile/ios/` et `apps/mobile/android/` sont du SOURCE**, pas du généré.
Ce projet est en React Native CLI, sans Expo. Le `.gitignore` les excluait
entièrement — un reste de configuration Expo — ce qui rendait l'application
inconstructible après un clone. C'est corrigé ; ne le refaites pas.

**`nodeLinker: hoisted` est obligatoire**, et se déclare dans
`pnpm-workspace.yaml` — pas dans `.npmrc`, où pnpm 10+ l'ignore silencieusement.
React Native résout ses modules par chemin de fichier et ne suit pas
l'arborescence symbolique de pnpm : Gradle ne trouverait pas
`@react-native/gradle-plugin`.

**Deux correctifs de dépendances** sont appliqués (`patches/`) et nécessaires :
`react-native@0.87.1` n'exporte pas `src/private/*`, dont `src/api/client.ts` a
besoin pour connaître l'adresse du serveur de développement.

**Sur un iPhone physique, `localhost` désigne le téléphone.** React Native
inscrit l'adresse du Mac dans `ip.txt` à la compilation ; sans elle, l'app
retombe **en silence** sur son bundle embarqué et paraît figée à la dernière
compilation, sans qu'aucune erreur ne le signale.

**Relancer une app iOS sur un appareil** : utiliser
`xcrun devicectl device process launch --terminate-existing`. Sans
`--terminate-existing`, l'app est seulement ramenée au premier plan et **garde
son ancien contexte JavaScript** — on croit alors tester du code neuf alors
qu'on regarde l'ancien.

---

## Licence

Tous droits réservés. Le code est consultable ; toute réutilisation demande un accord préalable.
