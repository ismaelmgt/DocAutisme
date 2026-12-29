import type {
  AppointmentPurpose,
  LegalForm,
  VerificationCheck,
  VerificationStatus,
  AppointmentStatus,
  Approach,
  ChildNeed,
  MessageKind,
  ParentRelationship,
  CarePathwayStatus,
  ReminderKind,
  ConsultationType,
  DiagnosisStatus,
  Role,
  Specialization,
  SpecialistStatus,
} from './domain.js';
import type { SpecialistPlan } from './pricing.js';

/**
 * Contrat de réponse de l'API.
 *
 * Les coordonnées d'un praticien restent absentes des listes : une recherche
 * ne doit pas rendre l'annuaire entier aspirable en une requête. Elles ne
 * figurent que dans `SpecialistDetail.contact`, sur la fiche demandée
 * nommément par un utilisateur connecté.
 */

// ─── Utilisateur ──────────────────────────────────────────────────────────────
export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  phone: string | null;
  /** Tant que le mobile n'est pas confirmé, les actions engageantes sont fermées. */
  phoneVerified: boolean;
  /**
   * Faux tant qu'un parent n'a pas renseigné son identité civile — le cas des
   * comptes ouverts avant que la fiche soit exigée. Toujours vrai pour un pro.
   */
  profileComplete: boolean;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse {
  user: AuthUser;
  tokens: AuthTokens;
}

// ─── Praticien ────────────────────────────────────────────────────────────────
export interface SpecialistSummary {
  id: string;
  displayName: string;
  title: string;
  specialization: Specialization;
  bio: string;
  avatarUrl: string | null;
  isPremium: boolean;
  /** Ville et département seulement : l'adresse exacte est une donnée payante. */
  city: string;
  department: string;
  consultationTypes: ConsultationType[];
  approaches: Approach[];
  hourlyRateCents: number;
  experienceYears: number;
  acceptingNewPatients: boolean;
  nextAvailableAt: string | null;
  rating: number | null;
  reviewCount: number;
  /** Renseigné uniquement sur une recherche géolocalisée. */
  distanceKm?: number;
  isFavorite: boolean;
  /**
   * Renseigné quand la recherche porte sur un enfant : score de pertinence et
   * raisons en clair. Le serveur explique son classement, il ne l'assène pas.
   */
  match?: {
    score: number;
    reasons: string[];
  };
}

export interface SpecialistContact {
  /** Fixe, portable : au moins l'un des deux, souvent un seul. */
  phone: string | null;
  mobile: string | null;
  email: string;
  addressLine: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
}

export interface SpecialistDetail extends SpecialistSummary {
  status: SpecialistStatus;
  /** null = coordonnées verrouillées (aucun droit d'accès). */
  /** Coordonnées du praticien : gratuites depuis que le parent ne paie plus. */
  /** Nul tant que le parent n'a pas débloqué ce praticien. */
  contact: SpecialistContact | null;
  /** true = coordonnées fermées ; l'écran propose alors le déblocage. */
  contactLocked: boolean;
  /**
   * Modes pour lesquels une plage existe réellement.
   *
   * `consultationTypes` est une déclaration de la fiche ; celui-ci dit ce qui
   * est réservable. Un praticien peut annoncer la téléconsultation sans avoir
   * jamais ouvert de créneau en visio — l'écran doit le dire plutôt que de
   * promettre un rendez-vous impossible.
   */
  bookableConsultationTypes: ConsultationType[];
  reviews: ReviewDto[];
  /** Vérification ordinale (ADELI/RPPS) — null tant que non instruite. */
  verifiedAt: string | null;
  createdAt: string;
}

// ─── Avis ─────────────────────────────────────────────────────────────────────
export interface ReviewDto {
  id: string;
  authorDisplayName: string;
  rating: number;
  comment: string;
  /** true seulement si l'auteur a réellement contacté ce praticien via PAP's. */
  verifiedParent: boolean;
  createdAt: string;
}

// ─── Abonnement du praticien ──────────────────────────────────────────────────

export interface SpecialistSubscriptionDto {
  plan: SpecialistPlan;
  label: string;
  /** true tant que l'abonnement court. */
  active: boolean;
  /** null pour le plan gratuit, qui n'a pas d'échéance. */
  currentPeriodEnd: string | null;
  /** Ce que ce plan donne, rédigé une seule fois côté serveur. */
  features: string[];
}

// ─── Messagerie ───────────────────────────────────────────────────────────────
export interface ConversationSummary {
  id: string;
  /** L'autre partie, vue depuis l'utilisateur courant. */
  counterpart: {
    id: string;
    displayName: string;
    subtitle: string;
    avatarUrl: string | null;
  };
  specialistId: string;
  lastMessage: MessageDto | null;
  unreadCount: number;
  /** Rendez-vous en cours sur ce fil, s'il y en a un. */
  appointment: AppointmentDto | null;
  updatedAt: string;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  kind: MessageKind;
  senderId: string;
  senderDisplayName: string;
  /** true si l'utilisateur courant est l'expéditeur. */
  isMine: boolean;
  content: string;
  /** Renseigné quand `kind` vaut APPOINTMENT_REQUEST ou SLOT_PROPOSAL. */
  appointment: AppointmentDto | null;
  readAt: string | null;
  createdAt: string;
}

export interface ConversationThread {
  conversation: ConversationSummary;
  messages: MessageDto[];
}

// ─── Rendez-vous ──────────────────────────────────────────────────────────────

export interface AppointmentDto {
  id: string;
  status: AppointmentStatus;
  purpose: AppointmentPurpose;
  consultationType: ConsultationType;
  startsAt: string;
  endsAt: string;
  createdAt: string;
}

// ─── Vérification praticien ───────────────────────────────────────────────────

export interface VerificationDto {
  id: string;
  status: VerificationStatus;
  legalForm: LegalForm;
  declaredName: string;
  siren: string | null;
  rppsNumber: string | null;
  adeliNumber: string | null;
  /** Détail de chaque contrôle automatique, y compris ceux qui ont échoué. */
  checks: VerificationCheck[];
  /** Raison d'un refus, à montrer au praticien. */
  rejectionReason: string | null;
  /** Ce que le praticien peut faire dans l'état actuel. */
  canEditProfile: boolean;
  canBePublished: boolean;
  checkedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

// ─── Pagination ───────────────────────────────────────────────────────────────
export interface Paginated<T> {
  items: T[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}

// ─── Erreurs ──────────────────────────────────────────────────────────────────
/** Codes d'erreur métier stables : l'app s'y branche pour choisir l'écran à ouvrir. */
export const API_ERROR_CODES = [
  'VALIDATION_FAILED',
  'INVALID_CREDENTIALS',
  'EMAIL_ALREADY_USED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'PAYMENT_REQUIRED',
  'CONTACT_LOCKED',
  'BANNED_WORD',
  'RATE_LIMITED',
  'INTERNAL',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  /** Détail par champ, pour les erreurs de validation. */
  fields?: Record<string, string[]>;
}

// ─── Parent ───────────────────────────────────────────────────────────────────
export interface ParentProfileDto {
  firstName: string;
  lastName: string;
  birthDate: string;
  relationship: ParentRelationship;
  addressLine: string;
  postalCode: string;
  city: string;
  /** Dérivé du code postal par le serveur. */
  department: string;
  departmentLabel: string;
  updatedAt: string;
}

/**
 * Rendez-vous vu du côté parent : ce qu'il faut pour une ligne d'agenda, sans
 * rapatrier le fil de discussion entier.
 */
export interface AppointmentSummaryDto {
  id: string;
  status: AppointmentStatus;
  purpose: AppointmentPurpose;
  consultationType: ConsultationType;
  /** Créneau réservé : il existe dès la réservation, contrairement à avant. */
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  parentNote: string | null;
  cancelReason: string | null;
  /** true si le praticien doit encore confirmer. */
  awaitingConfirmation: boolean;
  /** true tant que l'annulation ou le déplacement restent possibles seul. */
  cancellable: boolean;
  /** Créneau d'origine, quand ce rendez-vous en remplace un autre. */
  rescheduledFrom: string | null;
  /** Prise en charge à laquelle la séance appartient, si une fiche enfant est jointe. */
  carePathwayId: string | null;
  specialist: {
    id: string;
    displayName: string;
    title: string;
    specialization: Specialization;
    city: string;
    avatarUrl: string | null;
  };
  child: { id: string; firstName: string } | null;
  createdAt: string;
}

// ─── Espace praticien ─────────────────────────────────────────────────────────

/**
 * Rendez-vous vu du côté praticien : c'est le parent et l'enfant qui comptent,
 * pas la fiche du cabinet.
 */
export interface PracticeAppointmentDto {
  id: string;
  status: AppointmentStatus;
  purpose: AppointmentPurpose;
  consultationType: ConsultationType;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  parentNote: string | null;
  cancelReason: string | null;
  /** true quand l'heure est passée et que le praticien n'a rien constaté. */
  awaitingOutcome: boolean;
  rescheduledFrom: string | null;
  parent: {
    id: string;
    displayName: string;
    /** Renseignés dès qu'un rendez-vous existe : le praticien doit pouvoir rappeler. */
    phone: string | null;
    city: string | null;
  };
  child: {
    id: string;
    firstName: string;
    ageLabel: string;
    diagnosisLabel: string;
    needs: ChildNeed[];
  } | null;
  createdAt: string;
}

/** Une journée d'agenda, telle qu'elle se lit. */
export interface PracticeDayDto {
  date: string;
  label: string;
  appointments: PracticeAppointmentDto[];
}

export interface PracticeAgendaDto {
  /** Demandes à confirmer, en tête : c'est ce qui appelle une action. */
  pending: PracticeAppointmentDto[];
  /** Séances passées dont l'issue n'a pas été constatée. */
  toQualify: PracticeAppointmentDto[];
  days: PracticeDayDto[];
  /** true si les réservations sont confirmées sans intervention. */
  autoConfirm: boolean;
}

/** Ligne de l'annuaire des patients du praticien. */
export interface PatientSummaryDto {
  parentId: string;
  displayName: string;
  /** Identité civile du parent, si sa fiche est renseignée. */
  fullName: string | null;
  city: string | null;
  childrenNames: string[];
  appointmentCount: number;
  honoredCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  nextAppointmentAt: string | null;
}

/**
 * Identité du parent telle qu'un praticien peut la voir.
 *
 * Volontairement plus étroite que `ParentProfileDto` : la date de naissance du
 * parent n'a aucune utilité pour un soin destiné à l'enfant, et une donnée
 * inutile ne se communique pas (RGPD art. 5.1.c).
 */
export interface PatientIdentityDto {
  firstName: string;
  lastName: string;
  relationship: ParentRelationship;
  city: string;
  departmentLabel: string;
  /** Renseignés uniquement si un rendez-vous à domicile est confirmé. */
  addressLine: string | null;
  postalCode: string | null;
}

/** Fiche d'un patient : qui il est, ses enfants, et ce qui s'est passé. */
export interface PatientRecordDto {
  parentId: string;
  displayName: string;
  email: string;
  phone: string | null;
  profile: PatientIdentityDto | null;
  /** Vrai quand un rendez-vous à domicile est confirmé : l'adresse est alors servie. */
  homeVisit: boolean;
  children: ChildDto[];
  /** Prises en charge ouvertes ou closes avec ce praticien. */
  pathways: CarePathwaySummaryDto[];
  appointments: PracticeAppointmentDto[];
  /** Fil de discussion existant, pour écrire sans repasser par la liste. */
  conversationId: string | null;
}

// ─── Parcours de suivi ────────────────────────────────────────────────────────

export interface CarePathwaySummaryDto {
  id: string;
  status: CarePathwayStatus;
  statusLabel: string;
  purpose: AppointmentPurpose;
  child: { id: string; firstName: string; ageLabel: string };
  specialist: {
    id: string;
    displayName: string;
    title: string;
    specialization: Specialization;
    city: string;
    avatarUrl: string | null;
  };
  /** Séances effectivement faites, et non simplement réservées. */
  honoredCount: number;
  /** Rendez-vous manqués : le praticien les constate, ils comptent. */
  noShowCount: number;
  /** Total des rendez-vous rattachés, quel que soit leur sort. */
  totalCount: number;
  startedAt: string;
  endedAt: string | null;
  endReason: string | null;
  lastSessionAt: string | null;
  nextSessionAt: string | null;
  /** « 14 séances depuis mars », déjà rédigé par le serveur. */
  summary: string;
}

export interface CarePathwayDetailDto extends CarePathwaySummaryDto {
  /** Toutes les séances, de la plus récente à la plus ancienne. */
  sessions: AppointmentSummaryDto[];
}

// ─── Rappels ──────────────────────────────────────────────────────────────────

export interface ReminderDto {
  id: string;
  kind: ReminderKind;
  /** « Demain », « Dans deux jours ». */
  label: string;
  /** Phrase prête à afficher, construite par le serveur. */
  message: string;
  read: boolean;
  appointment: AppointmentSummaryDto;
}

// ─── Disponibilités ───────────────────────────────────────────────────────────

export interface AvailabilityRuleDto {
  id: string;
  weekday: number;
  weekdayLabel: string;
  startMinute: number;
  endMinute: number;
  /** « 9 h – 12 h 30 », calculé par le serveur pour éviter deux formatages. */
  rangeLabel: string;
  consultationType: ConsultationType;
  slotMinutes: number;
  breakMinutes: number;
  validFrom: string | null;
  validUntil: string | null;
  /** Nombre de créneaux que cette plage produit dans une semaine. */
  slotsPerWeek: number;
}

export interface AvailabilityExceptionDto {
  id: string;
  date: string;
  /** Renseigné quand la fermeture a été posée en une fois sur plusieurs jours. */
  groupId: string | null;
  /** Journées couvertes par ce lot. Vaut 1 pour une exception simple. */
  dayCount: number;
  /** Dernier jour du lot, égal à `date` quand il n'y en a qu'un. */
  lastDate: string;
  startMinute: number | null;
  endMinute: number | null;
  isOpening: boolean;
  consultationType: ConsultationType | null;
  slotMinutes: number | null;
  reason: string | null;
  label: string;
}

/** Un créneau libre, prêt à être réservé tel quel. */
export interface SlotDto {
  startsAt: string;
  endsAt: string;
  consultationType: ConsultationType;
}

/** Créneaux groupés par jour : c'est ainsi qu'un agenda se lit. */
export interface DaySlotsDto {
  /** AAAA-MM-JJ en heure locale française. */
  date: string;
  label: string;
  slots: SlotDto[];
}

export interface SlotsResponseDto {
  specialistId: string;
  /** true si la réservation est confirmée sur-le-champ. */
  autoConfirm: boolean;
  days: DaySlotsDto[];
  /** Premier créneau libre, pour l'afficher sans parcourir la grille. */
  nextSlotAt: string | null;
}

/**
 * Agenda du parent. Le partage à venir / passé est fait par le serveur : lui
 * seul connaît l'heure de référence, et l'app ne doit pas en décider.
 */
export interface ParentAgendaDto {
  upcoming: AppointmentSummaryDto[];
  past: AppointmentSummaryDto[];
}

// ─── Enfant ───────────────────────────────────────────────────────────────────
export interface ChildDto {
  id: string;
  firstName: string;
  birthDate: string;
  /** Âge calculé par le serveur, pour que l'app ne le recalcule pas de son côté. */
  ageLabel: string;
  ageMonths: number;
  diagnosisStatus: DiagnosisStatus;
  needs: ChildNeed[];
  approachesTried: Approach[];
  notes: string | null;
  createdAt: string;
}


// ─── Notifications ────────────────────────────────────────────────────────────

export const NOTIFICATION_KINDS = [
  'APPOINTMENT_REQUESTED',
  'APPOINTMENT_CONFIRMED',
  'APPOINTMENT_DECLINED',
  'APPOINTMENT_CANCELLED',
  'APPOINTMENT_RESCHEDULED',
  'APPOINTMENT_COMPLETED',
  'APPOINTMENT_REMINDER',
  'MESSAGE_RECEIVED',
  'REVIEW_RECEIVED',
  'FAVORITE_ADDED',
  'PATHWAY_UPDATED',
  'VERIFICATION_APPROVED',
  'VERIFICATION_REJECTED',
  'CALENDAR_SHARE_ACCEPTED',
  'CALENDAR_SHARE_DECLINED',
] as const;
export type NotificationKindDto = (typeof NOTIFICATION_KINDS)[number];

export const NOTIFICATION_TARGETS = [
  'APPOINTMENT',
  'CONVERSATION',
  'PATHWAY',
  'SPECIALIST',
] as const;
export type NotificationTargetDto = (typeof NOTIFICATION_TARGETS)[number];

/** Le libellé est composé côté serveur : le client n'a qu'à l'afficher. */
export interface NotificationDto {
  id: string;
  kind: NotificationKindDto;
  title: string;
  body: string;
  targetType: NotificationTargetDto | null;
  targetId: string | null;
  read: boolean;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Suppression de compte
// ---------------------------------------------------------------------------

/**
 * Ce qu'une suppression fera de *ce* compte, dit avant de la faire.
 *
 * Des comptages réels plutôt qu'un texte général : on ne demande pas de
 * confirmer une suppression sans dire ce qu'elle emporte, ce qu'elle laisse et
 * ce qui reste récupérable.
 */
export interface AccountDeletionNoticeDto {
  /** Jours pendant lesquels le compte se rouvre en se reconnectant. */
  joursDeGrace: number;
  /** Date à laquelle l'effacement deviendra irréversible. */
  effacementLe: string;
  /** Années pendant lesquelles les droits payés restent réclamables. */
  anneesDeReclamation: number;
  reclamableJusquAu: string;
  /** Adresse à réutiliser pour retrouver ses droits payés. */
  adresseDeReclamation: string;
  /** Faux pour un compte créé par Google, qui n'a pas de mot de passe. */
  motDePasseRequis: boolean;
  /** Droits payés qui reviendront lors d'une nouvelle inscription. */
  restitue: { libelle: string; detail: string }[];
  /** Ce qui disparaît. */
  supprime: { libelle: string; nombre: number }[];
  /** Ce qui reste malgré l'effacement, et pourquoi. */
  conserve: { libelle: string; motif: string }[];
  /** Rendez-vous annulés sur-le-champ, qui ne reviendront pas. */
  rendezVousAnnules: number;
}
