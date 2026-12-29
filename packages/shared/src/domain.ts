/**
 * Vocabulaire métier PAP's — source de vérité unique (API + app mobile + console).
 * Les valeurs machine sont en SCREAMING_SNAKE et correspondent 1:1 aux enums Prisma :
 * aucune table de correspondance entre la base et le contrat d'API.
 * Les libellés français vivent ici aussi, pour que l'UI n'invente jamais un intitulé.
 */

// ─── Rôles ────────────────────────────────────────────────────────────────────
export const ROLES = ['PARENT', 'PRO', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  PARENT: 'Parent',
  PRO: 'Spécialiste Pro',
  ADMIN: 'Admin',
};

// ─── Spécialités ──────────────────────────────────────────────────────────────
/** Lien du titulaire du compte avec l'enfant suivi. */
export const PARENT_RELATIONSHIPS = [
  'MOTHER',
  'FATHER',
  'LEGAL_GUARDIAN',
  'FAMILY_MEMBER',
  'OTHER',
] as const;
export type ParentRelationship = (typeof PARENT_RELATIONSHIPS)[number];

export const PARENT_RELATIONSHIP_LABELS: Record<ParentRelationship, string> = {
  MOTHER: 'Mère',
  FATHER: 'Père',
  LEGAL_GUARDIAN: 'Tuteur ou tutrice légale',
  FAMILY_MEMBER: 'Autre membre de la famille',
  OTHER: 'Autre',
};

/**
 * Rôle d'un proche : qui il est pour l'enfant.
 *
 * Distinct de `ParentRelationship`, qui qualifie le titulaire du compte. Un
 * proche n'a pas de compte et ne décide de rien ; il est noté pour être joint.
 */
export const RELATIVE_ROLES = [
  'SECOND_PARENT',
  'GRANDPARENT',
  'SIBLING',
  'AUNT_UNCLE',
  'CAREGIVER',
  'FAMILY_FRIEND',
  'OTHER',
] as const;
export type RelativeRole = (typeof RELATIVE_ROLES)[number];

export const RELATIVE_ROLE_LABELS: Record<RelativeRole, string> = {
  SECOND_PARENT: 'Second parent',
  GRANDPARENT: 'Grand-parent',
  SIBLING: 'Frère ou sœur',
  AUNT_UNCLE: 'Oncle ou tante',
  CAREGIVER: 'Garde d’enfants ou AESH',
  FAMILY_FRIEND: 'Proche de la famille',
  OTHER: 'Autre',
};

export const SPECIALIZATIONS = [
  'ORTHOPHONISTE',
  'PSYCHOMOTRICIEN',
  'ERGOTHERAPEUTE',
  'PEDOPSYCHIATRE',
  'EDUCATEUR_SPECIALISE',
  'PSYCHOLOGUE_TCC',
] as const;
export type Specialization = (typeof SPECIALIZATIONS)[number];

export const SPECIALIZATION_LABELS: Record<Specialization, string> = {
  ORTHOPHONISTE: 'Orthophoniste',
  PSYCHOMOTRICIEN: 'Psychomotricien',
  ERGOTHERAPEUTE: 'Ergothérapeute',
  PEDOPSYCHIATRE: 'Pédopsychiatre',
  EDUCATEUR_SPECIALISE: 'Éducateur Spécialisé',
  PSYCHOLOGUE_TCC: 'Psychologue TCC',
};

/** Professions de santé réglementées : vérification ordinale (ADELI/RPPS) requise. */
export const REGULATED_SPECIALIZATIONS: readonly Specialization[] = [
  'ORTHOPHONISTE',
  'PSYCHOMOTRICIEN',
  'ERGOTHERAPEUTE',
  'PEDOPSYCHIATRE',
  'PSYCHOLOGUE_TCC',
];

// ─── Approches / méthodes ─────────────────────────────────────────────────────
export const APPROACHES = ['ABA', 'PECS', 'TEACCH', 'DENVER_ESDM', 'TCC', 'SNOEZELEN'] as const;
export type Approach = (typeof APPROACHES)[number];

export const APPROACH_LABELS: Record<Approach, string> = {
  ABA: 'ABA',
  PECS: 'PECS',
  TEACCH: 'TEACCH',
  DENVER_ESDM: 'DENVER (ESDM)',
  TCC: 'TCC',
  SNOEZELEN: 'Snoezelen',
};

// ─── Modes de consultation ────────────────────────────────────────────────────
export const CONSULTATION_TYPES = ['CABINET', 'DOMICILE', 'VISIO'] as const;
export type ConsultationType = (typeof CONSULTATION_TYPES)[number];

export const CONSULTATION_TYPE_LABELS: Record<ConsultationType, string> = {
  CABINET: 'Au cabinet',
  DOMICILE: 'À domicile',
  VISIO: 'Téléconsultation',
};

// ─── Cycle de vie d'une fiche ─────────────────────────────────────────────────
export const SPECIALIST_STATUSES = ['DRAFT', 'PENDING', 'ACTIVE', 'SUSPENDED', 'REMOVED'] as const;
export type SpecialistStatus = (typeof SPECIALIST_STATUSES)[number];

export const SPECIALIST_STATUS_LABELS: Record<SpecialistStatus, string> = {
  DRAFT: 'Brouillon',
  PENDING: 'En attente de validation',
  ACTIVE: 'En ligne',
  SUSPENDED: 'Suspendue',
  REMOVED: 'Supprimée',
};

/** Seules les fiches ACTIVE sont visibles dans l'annuaire public. */
export const PUBLICLY_VISIBLE_STATUSES: readonly SpecialistStatus[] = ['ACTIVE'];

// ─── Tri de l'annuaire ────────────────────────────────────────────────────────
/**
 * `PREMIUM` met les fiches abonnées devant, et le dit.
 *
 * L'article L111-7 du code de la consommation impose d'annoncer les critères
 * de classement et l'influence d'une rémunération : le libellé, le badge et le
 * filtre sont cette annonce. Les masquer tout en gardant l'avantage serait la
 * seule version indéfendable.
 */
export const SORT_OPTIONS = ['RELEVANCE', 'PREMIUM', 'RATING', 'PRICE_ASC', 'DISTANCE'] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

export const SORT_OPTION_LABELS: Record<SortOption, string> = {
  RELEVANCE: 'Les plus adaptés à mon enfant',
  PREMIUM: 'Sponsorisés Premium en premier (Recommandé)',
  RATING: 'Mieux notés par les parents',
  PRICE_ASC: 'Tarif horaire le plus accessible',
  DISTANCE: 'Les plus proches de moi',
};

// ─── Avis ─────────────────────────────────────────────────────────────────────
export const REVIEW_STATUSES = ['PENDING', 'PUBLISHED', 'REJECTED'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

// ─── Modération ───────────────────────────────────────────────────────────────
export const MODERATION_REASONS = [
  'ETHICS_VIOLATION',
  'BANNED_WORDS',
  'FALSE_QUALIFICATION',
  'OWNER_REQUEST',
] as const;
export type ModerationReason = (typeof MODERATION_REASONS)[number];

export const MODERATION_REASON_LABELS: Record<ModerationReason, string> = {
  ETHICS_VIOLATION: 'Non respect des règles éthiques',
  BANNED_WORDS: 'Présence de mots proscrits dans la description',
  FALSE_QUALIFICATION: 'Information erronée ou fausse qualification',
  OWNER_REQUEST: 'Demande expresse du client ou praticien',
};

// ─── Droits d'accès aux coordonnées ───────────────────────────────────────────


// ─── L'enfant accompagné ──────────────────────────────────────────────────────
/**
 * Le produit tourne entièrement autour d'un enfant, que le prototype web ne
 * modélisait pas. Ces informations servent à trois choses : trier l'annuaire,
 * donner du contexte au praticien quand un parent le contacte, et éviter au
 * parent de raconter la même histoire à chaque demande.
 */
export const DIAGNOSIS_STATUSES = ['DIAGNOSED', 'ASSESSMENT_IN_PROGRESS', 'SUSPECTED'] as const;
export type DiagnosisStatus = (typeof DIAGNOSIS_STATUSES)[number];

export const DIAGNOSIS_STATUS_LABELS: Record<DiagnosisStatus, string> = {
  DIAGNOSED: 'Diagnostic posé',
  ASSESSMENT_IN_PROGRESS: 'Bilan en cours',
  SUSPECTED: 'Premiers doutes',
};

export const DIAGNOSIS_STATUS_HINTS: Record<DiagnosisStatus, string> = {
  DIAGNOSED: 'TSA confirmé par un professionnel',
  ASSESSMENT_IN_PROGRESS: 'Évaluation démarrée, pas encore de conclusion',
  SUSPECTED: 'Je cherche vers qui me tourner',
};

export const CHILD_NEEDS = [
  'COMMUNICATION',
  'SENSORY_REGULATION',
  'MOTOR_SKILLS',
  'DAILY_AUTONOMY',
  'SOCIAL_SKILLS',
  'SCHOOLING',
] as const;
export type ChildNeed = (typeof CHILD_NEEDS)[number];

export const CHILD_NEED_LABELS: Record<ChildNeed, string> = {
  COMMUNICATION: 'Communication et langage',
  SENSORY_REGULATION: 'Régulation sensorielle',
  MOTOR_SKILLS: 'Motricité',
  DAILY_AUTONOMY: 'Autonomie quotidienne',
  SOCIAL_SKILLS: 'Habiletés sociales',
  SCHOOLING: 'Scolarité (AVS/AESH)',
};

/**
 * Spécialités les plus pertinentes pour un besoin donné. Sert à ordonner
 * l'annuaire pour un parent qui ne connaît pas encore le vocabulaire du métier,
 * jamais à masquer un praticien.
 */
export const NEED_TO_SPECIALIZATIONS: Record<ChildNeed, readonly Specialization[]> = {
  COMMUNICATION: ['ORTHOPHONISTE', 'EDUCATEUR_SPECIALISE'],
  SENSORY_REGULATION: ['PSYCHOMOTRICIEN', 'ERGOTHERAPEUTE'],
  MOTOR_SKILLS: ['PSYCHOMOTRICIEN', 'ERGOTHERAPEUTE'],
  DAILY_AUTONOMY: ['ERGOTHERAPEUTE', 'EDUCATEUR_SPECIALISE'],
  SOCIAL_SKILLS: ['PSYCHOLOGUE_TCC', 'EDUCATEUR_SPECIALISE'],
  SCHOOLING: ['EDUCATEUR_SPECIALISE', 'ERGOTHERAPEUTE'],
};

// ─── Messagerie et rendez-vous ────────────────────────────────────────────────
/**
 * Un fil de discussion n'est pas qu'une suite de textes : la demande de
 * rendez-vous et la proposition de créneau y sont des messages structurés, que
 * l'app rend sous forme de cartes actionnables. C'est ce qui transforme un
 * déblocage payant en rendez-vous réel.
 */
/** Une carte de rendez-vous est un rappel dans le fil, pas un formulaire. */
/**
 * Approches habituellement mobilisées pour chaque besoin.
 *
 * Indicatif, pas prescriptif : une approche absente d'un besoin n'est pas
 * disqualifiante, elle ne fait simplement pas remonter la fiche.
 */
export const NEED_TO_APPROACHES: Record<ChildNeed, readonly Approach[]> = {
  COMMUNICATION: ['PECS', 'ABA', 'DENVER_ESDM'],
  SENSORY_REGULATION: ['SNOEZELEN', 'TEACCH'],
  MOTOR_SKILLS: ['DENVER_ESDM', 'SNOEZELEN'],
  DAILY_AUTONOMY: ['TEACCH', 'ABA'],
  SOCIAL_SKILLS: ['TCC', 'ABA', 'DENVER_ESDM'],
  SCHOOLING: ['TEACCH', 'ABA'],
};

// ─── Pertinence ───────────────────────────────────────────────────────────────
/**
 * Poids du calcul de pertinence.
 *
 * Exposés ici plutôt qu'enfouis dans le service : ce sont des choix de produit,
 * pas des détails d'implémentation, et ils doivent pouvoir être discutés.
 */
export const MATCH_WEIGHTS = {
  /** La spécialité correspond à un besoin déclaré. C'est le critère principal. */
  SPECIALIZATION_PER_NEED: 4,
  /** Le praticien pratique une approche conseillée pour ce besoin. */
  APPROACH_PER_NEED: 2,
  /** Il propose une approche que la famille n'a pas encore essayée. */
  NEW_APPROACH: 1,
  /** Toutes ses approches ont déjà été suivies : moins d'intérêt à recommencer. */
  ALL_APPROACHES_TRIED: -2,
  /** Il n'accepte pas de nouveaux patients : utile à voir, mais pas en tête. */
  NOT_ACCEPTING: -3,
} as const;

export const MESSAGE_KINDS = ['TEXT', 'APPOINTMENT'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export const APPOINTMENT_PURPOSES = [
  'FIRST_ASSESSMENT',
  'REGULAR_FOLLOWUP',
  'SECOND_OPINION',
  'PARENT_GUIDANCE',
] as const;
export type AppointmentPurpose = (typeof APPOINTMENT_PURPOSES)[number];

export const APPOINTMENT_PURPOSE_LABELS: Record<AppointmentPurpose, string> = {
  FIRST_ASSESSMENT: 'Premier bilan',
  REGULAR_FOLLOWUP: 'Suivi régulier',
  SECOND_OPINION: 'Deuxième avis',
  PARENT_GUIDANCE: 'Guidance parentale',
};

export const APPOINTMENT_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'DECLINED',
  'CANCELLED_BY_PARENT',
  'CANCELLED_BY_PRO',
  'RESCHEDULED',
  'HONORED',
  'NO_SHOW',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  PENDING: 'À confirmer par le praticien',
  CONFIRMED: 'Confirmé',
  DECLINED: 'Refusé',
  CANCELLED_BY_PARENT: 'Annulé par vous',
  CANCELLED_BY_PRO: 'Annulé par le praticien',
  RESCHEDULED: 'Déplacé',
  HONORED: 'Séance effectuée',
  NO_SHOW: 'Absence non excusée',
};

/** Un rendez-vous dans ces états occupe encore son créneau. */
export const LIVE_APPOINTMENT_STATUSES: readonly AppointmentStatus[] = ['PENDING', 'CONFIRMED'];

// ─── Disponibilités ───────────────────────────────────────────────────────────
/**
 * Les créneaux ne sont pas stockés : ils se calculent à la demande à partir de
 * la grille hebdomadaire du praticien, de ses exceptions et des rendez-vous
 * déjà pris. Une grille stockée serait périmée à chaque changement d'horaire.
 */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
  7: 'Dimanche',
};

/** Durées de consultation proposées à la saisie. */
export const SLOT_DURATIONS = [30, 45, 60, 90] as const;

/**
 * Le praticien exerce en France : sa grille est saisie en heure locale et
 * convertie en instants UTC par le serveur, lui seul.
 */
export const PRACTICE_TIME_ZONE = 'Europe/Paris';

/**
 * Délai en deçà duquel le parent ne peut plus annuler ni déplacer seul : le
 * praticien a bâti sa journée autour du rendez-vous.
 */
export const FREE_CHANGE_NOTICE_HOURS = 24;

// ─── Parcours de suivi ────────────────────────────────────────────────────────
/**
 * Une prise en charge : un enfant, un praticien, une série de séances.
 *
 * C'est l'unité qui correspond à la vie réelle d'une famille. Un rendez-vous
 * isolé ne dit rien ; dix-huit mois d'orthophonie hebdomadaire, si.
 */
export const CARE_PATHWAY_STATUSES = ['ACTIVE', 'COMPLETED', 'INTERRUPTED'] as const;
export type CarePathwayStatus = (typeof CARE_PATHWAY_STATUSES)[number];

export const CARE_PATHWAY_STATUS_LABELS: Record<CarePathwayStatus, string> = {
  ACTIVE: 'Suivi en cours',
  COMPLETED: 'Suivi terminé',
  INTERRUPTED: 'Suivi interrompu',
};

// ─── Rappels ──────────────────────────────────────────────────────────────────
export const REMINDER_KINDS = ['TWO_DAYS', 'ONE_DAY'] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const REMINDER_KIND_LABELS: Record<ReminderKind, string> = {
  TWO_DAYS: 'Dans deux jours',
  ONE_DAY: 'Demain',
};

/** Combien d'heures avant le rendez-vous chaque rappel a lieu d'être remis. */
export const REMINDER_LEAD_HOURS: Record<ReminderKind, number> = {
  TWO_DAYS: 48,
  ONE_DAY: 24,
};

/** Réservation impossible en deçà : le praticien doit pouvoir s'organiser. */
export const MIN_BOOKING_NOTICE_MINUTES = 120;

/** Horizon de réservation : au-delà, la grille n'a plus de sens. */
export const BOOKING_HORIZON_DAYS = 90;

/** « 9 h 30 » à partir de 570 minutes depuis minuit. */
export function formatMinuteOfDay(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}


// ─── Pièces téléversées ───────────────────────────────────────────────────────
/**
 * Contraintes communes aux fichiers acceptés par la plateforme.
 *
 * L'échange de documents entre parents et praticiens a été retiré : la
 * plateforme n'héberge plus de données de santé, ce qui la sort du périmètre
 * de la certification HDS (art. L.1111-8 CSP). Seules subsistent les pièces
 * justificatives professionnelles (diplômes, attestations), qui ne sont pas
 * des données de santé.
 */

/** Formats acceptés — pas d'exécutable, pas d'archive. */
export const ALLOWED_UPLOAD_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/heic',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;
export type AllowedUploadType = (typeof ALLOWED_UPLOAD_TYPES)[number];

/** 20 Mo : un diplôme scanné passe, une vidéo non. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

// ─── Vérification des praticiens ──────────────────────────────────────────────
/**
 * Un praticien ne devient pas public parce qu'il s'est inscrit.
 *
 * Deux étapes distinctes, volontairement :
 *   1. un automate contrôle la cohérence des pièces déclarées et, si tout
 *      concorde, accorde un statut PROVISOIRE — la fiche est modifiable par son
 *      auteur mais n'apparaît nulle part ;
 *   2. un modérateur valide, et seulement alors la fiche devient publique.
 *
 * L'automate ne fait donc jamais entrer personne dans l'annuaire : il fait
 * gagner du temps au modérateur en écartant d'emblée ce qui ne tient pas.
 */
export const VERIFICATION_STATUSES = [
  'NOT_SUBMITTED',
  'CHECKING',
  'PROVISIONAL',
  'APPROVED',
  'REJECTED',
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  NOT_SUBMITTED: 'Pièces non fournies',
  CHECKING: 'Vérification en cours',
  PROVISIONAL: 'Validé provisoirement — en attente de modération',
  APPROVED: 'Vérifié et publié',
  REJECTED: 'Refusé',
};

export const LEGAL_FORMS = ['COMPANY', 'INDEPENDENT_PRACTITIONER'] as const;
export type LegalForm = (typeof LEGAL_FORMS)[number];

export const LEGAL_FORM_LABELS: Record<LegalForm, string> = {
  COMPANY: 'Structure immatriculée (KBIS)',
  INDEPENDENT_PRACTITIONER: 'Praticien en exercice libéral',
};

/** Résultat détaillé de chaque contrôle, pour pouvoir expliquer un refus. */
export const CHECK_OUTCOMES = ['PASS', 'WARN', 'FAIL', 'SKIPPED'] as const;
export type CheckOutcome = (typeof CHECK_OUTCOMES)[number];

export interface VerificationCheck {
  code: string;
  label: string;
  outcome: CheckOutcome;
  detail: string;
}

/**
 * Numéro RPPS : 11 chiffres commençant par 10, avec une clé de Luhn.
 * On valide la forme, pas l'existence — l'annuaire santé de l'ANS n'est pas
 * interrogeable sans agrément.
 */
export function isValidRpps(value: string): boolean {
  const digits = value.replace(/\s/g, '');
  if (!/^10\d{9}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    const position = digits.length - 1 - i;
    let digit = Number(digits[position]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** Numéro ADELI : 9 chiffres, les deux premiers étant le département. */
export function isValidAdeli(value: string): boolean {
  const digits = value.replace(/\s/g, '');
  if (!/^\d{9}$/.test(digits)) return false;
  const department = digits.slice(0, 2);
  return department !== '00';
}

/** SIREN : 9 chiffres validés par la clé de Luhn. */
export function isValidSiren(value: string): boolean {
  const digits = value.replace(/\s/g, '');
  if (!/^\d{9}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    let digit = Number(digits[i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/**
 * Pièces justificatives d'un dossier de vérification.
 *
 * Elles n'existent que pour les professions absentes du répertoire national :
 * l'éducateur spécialisé relève du travail social, son diplôme d'État (DEES)
 * ne figure dans aucun registre interrogeable. Faute d'automate, un modérateur
 * lit la pièce — c'est plus lent, mais c'est honnête.
 */
export const CREDENTIAL_KINDS = ['DIPLOMA', 'REGISTRATION_CERTIFICATE', 'INSURANCE', 'OTHER'] as const;
export type CredentialKind = (typeof CREDENTIAL_KINDS)[number];

export const CREDENTIAL_KIND_LABELS: Record<CredentialKind, string> = {
  DIPLOMA: 'Diplôme d’État',
  REGISTRATION_CERTIFICATE: 'Attestation d’inscription',
  INSURANCE: 'Assurance responsabilité civile professionnelle',
  OTHER: 'Autre pièce',
};

/** Une profession réglementée se vérifie au répertoire ; les autres, sur pièces. */
export function requiresManualCredential(specialization: Specialization): boolean {
  return !REGULATED_SPECIALIZATIONS.includes(specialization);
}

// ─── Documents contractuels ───────────────────────────────────────────────────

/**
 * Version de la politique de confidentialité en vigueur.
 *
 * Elle est enregistrée avec chaque consentement : l'article 7.1 du RGPD exige
 * de pouvoir démontrer à quoi la personne a consenti, ce qu'une simple date ne
 * permet pas dès lors que le texte évolue. À incrémenter à chaque modification
 * de fond — et, dans ce cas, à redemander aux personnes déjà inscrites.
 */
export const PRIVACY_VERSION = '2026-09-22';
