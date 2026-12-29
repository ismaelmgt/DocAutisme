import { z } from 'zod';
import {
  ALLOWED_UPLOAD_TYPES,
  APPOINTMENT_PURPOSES,
  MAX_UPLOAD_BYTES,
  CREDENTIAL_KINDS,
  LEGAL_FORMS,
  requiresManualCredential,
  isValidAdeli,
  isValidRpps,
  isValidSiren,
  APPROACHES,
  SLOT_DURATIONS,
  CHILD_NEEDS,
  DIAGNOSIS_STATUSES,
  CONSULTATION_TYPES,
  MODERATION_REASONS,
  PARENT_RELATIONSHIPS,
  ROLES,
  SORT_OPTIONS,
  SPECIALIZATIONS,
  RELATIVE_ROLES,
} from './domain.js';

/**
 * Schémas de validation partagés : l'API les utilise pour valider les requêtes
 * entrantes, l'app mobile pour valider ses formulaires. Un seul jeu de règles.
 */

// ─── Primitives ───────────────────────────────────────────────────────────────
export const emailSchema = z.string().trim().toLowerCase().email("L'adresse email est invalide");

export const passwordSchema = z
  .string()
  .min(10, 'Le mot de passe doit faire au moins 10 caractères')
  .max(200, 'Le mot de passe est trop long');

/** Téléphone français, accepte les espaces et le format international. */
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^(?:(?:\+|00)33|0)\s*[1-9](?:[\s.-]*\d{2}){4}$/, 'Numéro de téléphone français invalide');

/**
 * Fixe : indicatifs 01 à 05 (géographiques) et 09 (non géographique).
 *
 * Distinguer les deux n'est pas du zèle : un praticien qui renseigne son
 * portable dans la case « fixe » se fait rappeler sur un numéro qu'il ne
 * décroche pas au cabinet. Les 08 sont exclus — ce sont des numéros à
 * tarification spéciale, qu'un professionnel de santé n'a pas à publier.
 */
export const landlineSchema = z
  .string()
  .trim()
  .regex(/^(?:(?:\+|00)33\s*|0)\s*[1-59](?:[\s.-]*\d{2}){4}$/, 'Numéro de téléphone fixe invalide');

/** Portable : indicatifs 06 et 07. */
export const mobileSchema = z
  .string()
  .trim()
  .regex(/^(?:(?:\+|00)33\s*|0)\s*[67](?:[\s.-]*\d{2}){4}$/, 'Numéro de portable invalide');

export const postalCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{5}$/, 'Le code postal doit comporter 5 chiffres');

export const latitudeSchema = z.number().min(-90).max(90);
export const longitudeSchema = z.number().min(-180).max(180);

// ─── Auth ─────────────────────────────────────────────────────────────────────
/**
 * Fiche d'identité du parent.
 *
 * Tous les champs sont obligatoires : c'est la condition pour qu'un praticien
 * sache à qui il répond et pour que l'annuaire propose un secteur par défaut.
 * Rien de médical n'y figure — le diagnostic appartient à la fiche enfant.
 */
export const parentProfileSchema = z.object({
  firstName: z.string().trim().min(2, 'Prénom trop court').max(80),
  lastName: z.string().trim().min(2, 'Nom trop court').max(80),
  /** Le titulaire du compte est le représentant légal : il doit être majeur. */
  birthDate: z.coerce
    .date()
    .refine((d) => d <= new Date(Date.now() - 18 * 365.25 * 86_400_000), {
      message: 'Le titulaire du compte doit être majeur',
    })
    .refine((d) => d >= new Date(Date.now() - 120 * 365.25 * 86_400_000), {
      message: 'Date de naissance invalide',
    }),
  relationship: z.enum(PARENT_RELATIONSHIPS, {
    errorMap: () => ({ message: "Indiquez votre lien avec l'enfant" }),
  }),
  addressLine: z.string().trim().min(5, 'Adresse trop courte').max(160),
  postalCode: postalCodeSchema,
  city: z.string().trim().min(2, 'Ville trop courte').max(80),
});
export type ParentProfileInput = z.infer<typeof parentProfileSchema>;

/** Mise à jour depuis l'espace parent : on peut ne corriger qu'un champ. */
export const parentProfileUpdateSchema = parentProfileSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Aucune modification' },
);
export type ParentProfileUpdateInput = z.infer<typeof parentProfileUpdateSchema>;

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    displayName: z.string().trim().min(2, 'Nom trop court').max(120),
    /**
     * Facultatif : le canal SMS n'est pas ouvert, le compte ne dépend donc pas
     * d'un code reçu par mobile. Le numéro reste utile au praticien qui veut
     * être rappelé.
     */
    phone: phoneSchema.optional(),
    role: z.enum(['PARENT', 'PRO']).default('PARENT'),
    /** Obligatoire pour un parent ; un praticien remplit sa vérification pro. */
    profile: parentProfileSchema.optional(),
    acceptedTerms: z.literal(true, {
      errorMap: () => ({ message: "Vous devez accepter les conditions d'utilisation" }),
    }),
  })
  .superRefine((value, ctx) => {
    if (value.role === 'PARENT' && !value.profile) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['profile'],
        message: 'Vos informations personnelles sont obligatoires',
      });
    }
  });
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Mot de passe requis'),
});
export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Changement de mot de passe.
 *
 * Le mot de passe actuel est exigé : sans lui, un téléphone laissé déverrouillé
 * quelques secondes suffirait à verrouiller son propriétaire hors de son compte.
 */
export const passwordChangeSchema = z
  .object({
    /**
     * Facultatif au niveau du schéma, exigé par le serveur dès qu'un mot de
     * passe existe. Un compte créé par Google n'en a aucun : lui en réclamer un
     * l'empêcherait à jamais de s'en donner un, et donc de se détacher de
     * Google. Le schéma ne sait pas dans quel cas il est ; le serveur, si.
     */
    currentPassword: z.string().min(1, 'Mot de passe actuel requis').optional(),
    newPassword: passwordSchema,
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ['newPassword'],
    message: 'Le nouveau mot de passe doit être différent',
  });
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;

/**
 * Changement d'adresse email, protégé par le mot de passe pour la même raison.
 * Même exception que ci-dessus pour un compte sans mot de passe.
 */
export const emailChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Mot de passe actuel requis').optional(),
  email: emailSchema,
});
export type EmailChangeInput = z.infer<typeof emailChangeSchema>;

/**
 * Nom affiché et téléphone du compte.
 *
 * Distinct de l'identité civile (`parentProfileSchema`) : le nom affiché est
 * ce que voient les autres parties, l'identité civile ce que la loi rattache
 * au titulaire. Les deux doivent être rectifiables — l'article 16 du RGPD
 * donne un droit de rectification sur toute donnée inexacte, sans exception
 * pour celles qu'on juge cosmétiques.
 */
export const accountIdentitySchema = z.object({
  displayName: z.string().trim().min(2, 'Nom trop court').max(120),
  phone: phoneSchema.optional(),
});
export type AccountIdentityInput = z.infer<typeof accountIdentitySchema>;

/**
 * Adresse acceptée pour un partage d'agenda.
 *
 * Le partage n'a qu'un effet : écrire les rendez-vous dans un agenda Google.
 * Inviter une adresse qui n'en est pas une mènerait à une acceptation sans
 * aucun effet — la personne accepterait, et rien n'apparaîtrait jamais. On
 * refuse donc en amont plutôt que de laisser croire que ça marchera.
 *
 * Les domaines Workspace sont acceptés : une adresse professionnelle peut très
 * bien être adossée à un compte Google. On ne peut pas le savoir depuis
 * l'adresse seule, donc on laisse passer tout ce qui n'est pas manifestement
 * un fournisseur concurrent.
 */
const FOURNISSEURS_SANS_AGENDA_GOOGLE = [
  'hotmail.', 'outlook.', 'live.', 'msn.com',
  'yahoo.', 'ymail.com',
  'icloud.com', 'me.com', 'mac.com',
  'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'laposte.net', 'bbox.fr',
  'proton.me', 'protonmail.com', 'gmx.', 'aol.com', 'yandex.',
];

export const googleEmailSchema = emailSchema.superRefine((valeur, ctx) => {
  const domaine = valeur.split('@')[1]?.toLowerCase() ?? '';
  if (FOURNISSEURS_SANS_AGENDA_GOOGLE.some((f) => domaine.startsWith(f) || domaine === f.replace(/\.$/, ''))) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        'Le partage écrit dans un agenda Google : indiquez une adresse Gmail ou une adresse professionnelle adossée à Google.',
    });
  }
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

// ─── Recherche de l'annuaire ──────────────────────────────────────────────────
export const searchSpecialistsSchema = z
  .object({
    /** Texte libre : nom, titre, bio, approches. */
    q: z.string().trim().max(120).optional(),
    /** Ville, code postal ou département. */
    location: z.string().trim().max(120).optional(),
    specialization: z.enum(SPECIALIZATIONS).optional(),
    approach: z.enum(APPROACHES).optional(),
    consultationType: z.enum(CONSULTATION_TYPES).optional(),
    onlyPremium: z.coerce.boolean().optional(),
    acceptingOnly: z.coerce.boolean().optional(),
    /** Recherche géographique : les trois vont ensemble. */
    lat: z.coerce.number().pipe(latitudeSchema).optional(),
    lng: z.coerce.number().pipe(longitudeSchema).optional(),
    radiusKm: z.coerce.number().min(1).max(300).default(50).optional(),
    /**
     * Enfant pour lequel on cherche : le serveur classe alors les praticiens
     * par pertinence au regard de ses besoins déclarés.
     */
    childId: z.string().uuid().optional(),
    sortBy: z.enum(SORT_OPTIONS).default('RATING'),
    page: z.coerce.number().int().min(1).default(1),
    perPage: z.coerce.number().int().min(1).max(50).default(20),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    message: 'lat et lng doivent être fournis ensemble',
    path: ['lat'],
  })
  .refine((v) => v.sortBy !== 'DISTANCE' || v.lat !== undefined, {
    message: 'Le tri par distance exige une position (lat/lng)',
    path: ['sortBy'],
  });
export type SearchSpecialistsInput = z.infer<typeof searchSpecialistsSchema>;

// ─── Fiche praticien ──────────────────────────────────────────────────────────
const specialistBaseSchema = z.object({
  displayName: z.string().trim().min(2, 'Nom trop court').max(120),
  title: z.string().trim().min(10, "L'intitulé doit être plus explicite").max(160),
  specialization: z.enum(SPECIALIZATIONS),
  bio: z
    .string()
    .trim()
    .min(80, 'Décrivez votre pratique en quelques phrases (80 caractères minimum)')
    .max(2000),
  experienceYears: z.number().int().min(0).max(60),
  hourlyRateCents: z
    .number()
    .int()
    .min(0)
    .max(50_000, 'Tarif horaire irréaliste'),
  consultationTypes: z
    .array(z.enum(CONSULTATION_TYPES))
    .min(1, 'Indiquez au moins un mode de consultation'),
  approaches: z.array(z.enum(APPROACHES)).min(1, 'Indiquez au moins une approche'),
  addressLine: z.string().trim().min(4).max(200),
  city: z.string().trim().min(1).max(100),
  postalCode: postalCodeSchema,
  /**
   * Fixe et portable : l'un, l'autre, ou les deux.
   *
   * Les deux sont facultatifs pris séparément, mais la fiche est rejetée s'ils
   * le sont tous les deux — une fiche d'annuaire sans aucun moyen d'appeler ne
   * remplit pas son objet. Une chaîne vide vaut « pas de numéro » : c'est ce
   * que renvoie un champ effacé dans un formulaire.
   */
  phone: landlineSchema.or(z.literal('')).nullable().optional(),
  mobile: mobileSchema.or(z.literal('')).nullable().optional(),
  contactEmail: emailSchema,
  acceptingNewPatients: z.boolean().default(true),
  /** null = pas de disponibilité annoncée (remplace le texte libre du prototype). */
  nextAvailableAt: z.coerce.date().nullable().optional(),
});

/** Au moins un numéro : c'est le « et/ou » de la saisie. */
const auMoinsUnNumero = <T extends { phone?: string | null; mobile?: string | null }>(
  valeurs: T,
): boolean => Boolean(valeurs.phone?.trim()) || Boolean(valeurs.mobile?.trim());

export const specialistInputSchema = specialistBaseSchema.refine(auMoinsUnNumero, {
  message: 'Indiquez au moins un numéro, fixe ou portable',
  path: ['phone'],
});
export type SpecialistInput = z.infer<typeof specialistInputSchema>;

/**
 * Mise à jour partielle : la règle ne s'applique qu'aux requêtes qui touchent
 * aux numéros. Modifier seulement son tarif ne doit pas exiger de les renvoyer.
 */
export const specialistUpdateSchema = specialistBaseSchema
  .partial()
  .refine(
    (valeurs) =>
      valeurs.phone === undefined && valeurs.mobile === undefined ? true : auMoinsUnNumero(valeurs),
    { message: 'Indiquez au moins un numéro, fixe ou portable', path: ['phone'] },
  );
export type SpecialistUpdateInput = z.infer<typeof specialistUpdateSchema>;

// ─── Avis ─────────────────────────────────────────────────────────────────────
export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(20, 'Merci de détailler un peu votre avis').max(1500),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

// ─── Messagerie ───────────────────────────────────────────────────────────────
export const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message vide').max(4000),
});
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

// ─── Modération (admin) ───────────────────────────────────────────────────────
export const moderationActionSchema = z.object({
  reason: z.enum(MODERATION_REASONS),
  note: z.string().trim().max(1000).optional(),
});
export type ModerationActionInput = z.infer<typeof moderationActionSchema>;

export const bannedWordSchema = z.object({
  word: z.string().trim().toLowerCase().min(2, 'Mot trop court').max(60),
});
export type BannedWordInput = z.infer<typeof bannedWordSchema>;

// ─── Admin : rôles ────────────────────────────────────────────────────────────
export const setRoleSchema = z.object({
  role: z.enum(ROLES),
});
export type SetRoleInput = z.infer<typeof setRoleSchema>;

// ─── Profil de l'enfant ───────────────────────────────────────────────────────
export const childInputSchema = z.object({
  /**
   * Consentement explicite au traitement des données de santé (RGPD art. 9.2.a).
   *
   * Séparé de l'acceptation des conditions générales, et refusé s'il n'est pas
   * donné : un diagnostic, des besoins et des notes concernant un enfant ne se
   * traitent pas sur la base d'une case « j'accepte tout » cochée des semaines
   * plus tôt, alors que l'enfant n'était pas encore déclaré.
   */
  healthConsent: z.literal(true, {
    errorMap: () => ({
      message:
        'Votre accord est nécessaire pour enregistrer les informations de santé de votre enfant',
    }),
  }),
  firstName: z
    .string()
    .trim()
    .min(2, 'Prénom trop court')
    .max(60),
  /**
   * Date de naissance plutôt qu'un âge : un âge saisi une fois devient faux
   * l'année suivante, et la tranche d'âge conditionne les prises en charge.
   */
  birthDate: z.coerce
    .date()
    .refine((d) => d <= new Date(), { message: 'La date de naissance est dans le futur' })
    .refine((d) => d >= new Date(Date.now() - 25 * 365.25 * 86_400_000), {
      message: 'PAP’s accompagne les enfants et adolescents',
    }),
  diagnosisStatus: z.enum(DIAGNOSIS_STATUSES),
  needs: z.array(z.enum(CHILD_NEEDS)).min(1, 'Indiquez au moins un besoin').max(6),
  /** Approches déjà suivies, pour ne pas reproposer ce qui a échoué. */
  approachesTried: z.array(z.enum(APPROACHES)).max(6).default([]),
  notes: z.string().trim().max(1000).optional(),
});
export type ChildInput = z.infer<typeof childInputSchema>;

export const childUpdateSchema = childInputSchema.partial();
export type ChildUpdateInput = z.infer<typeof childUpdateSchema>;

// ─── Disponibilités du praticien ──────────────────────────────────────────────
/** « 9 h 30 » se saisit comme 570 : minutes depuis minuit, heure locale. */
const minuteOfDaySchema = z.number().int().min(0).max(24 * 60);

export const availabilityRuleSchema = z
  .object({
    weekday: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]),
    startMinute: minuteOfDaySchema,
    endMinute: minuteOfDaySchema,
    consultationType: z.enum(CONSULTATION_TYPES),
    slotMinutes: z
      .number()
      .int()
      .refine((v) => (SLOT_DURATIONS as readonly number[]).includes(v), {
        message: 'Durée de consultation non proposée',
      }),
    breakMinutes: z.number().int().min(0).max(60).default(0),
    validFrom: z.coerce.date().optional(),
    validUntil: z.coerce.date().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.endMinute <= value.startMinute) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endMinute'],
        message: 'La fin doit suivre le début',
      });
    }
    // Une plage trop courte pour une seule consultation ne produirait aucun
    // créneau : autant le dire à la saisie.
    if (value.endMinute - value.startMinute < value.slotMinutes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['slotMinutes'],
        message: 'La plage est plus courte qu’une consultation',
      });
    }
    if (value.validFrom && value.validUntil && value.validUntil < value.validFrom) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['validUntil'],
        message: 'La fin de validité précède le début',
      });
    }
  });
export type AvailabilityRuleInput = z.infer<typeof availabilityRuleSchema>;

export const availabilityExceptionSchema = z
  .object({
    date: z.coerce.date(),
    /** Bornes absentes = la journée entière. */
    startMinute: minuteOfDaySchema.optional(),
    endMinute: minuteOfDaySchema.optional(),
    /** false = fermeture (le cas courant), true = ouverture exceptionnelle. */
    isOpening: z.boolean().default(false),
    consultationType: z.enum(CONSULTATION_TYPES).optional(),
    slotMinutes: z.number().int().min(15).max(240).optional(),
    reason: z.string().trim().max(200).optional(),
    /**
     * Dernier jour couvert. Absent = la seule date indiquée.
     *
     * Avec `weekdays`, la fermeture ne retient que ces jours de la semaine
     * dans l'intervalle — « tous les mercredis jusqu'au 31 décembre ». Sans,
     * elle couvre l'intervalle entier — des congés.
     */
    until: z.coerce.date().optional(),
    weekdays: z
      .array(z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]))
      .min(1)
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.weekdays && !value.until) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['until'],
        message: 'Une fermeture qui se répète doit avoir une date de fin',
      });
    }
    if (value.until && value.until < value.date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['until'],
        message: 'La fin doit suivre le début',
      });
    }
    if (value.until) {
      const jours = (value.until.getTime() - value.date.getTime()) / 86_400_000;
      if (jours > 366) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['until'],
          message: 'Une fermeture ne peut pas couvrir plus d’un an',
        });
      }
    }
    if (
      value.startMinute !== undefined &&
      value.endMinute !== undefined &&
      value.endMinute <= value.startMinute
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endMinute'],
        message: 'La fin doit suivre le début',
      });
    }
    // Une ouverture exceptionnelle ne s'appuie sur aucune règle : elle doit
    // dire elle-même quand, pour quel mode et pour combien de temps.
    if (value.isOpening) {
      for (const field of ['startMinute', 'endMinute', 'consultationType', 'slotMinutes'] as const) {
        if (value[field] === undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [field],
            message: 'Requis pour une ouverture exceptionnelle',
          });
        }
      }
    }
  });
export type AvailabilityExceptionInput = z.infer<typeof availabilityExceptionSchema>;

/** Fenêtre de consultation des créneaux libres. */
export const slotQuerySchema = z
  .object({
    from: z.coerce.date(),
    to: z.coerce.date(),
    consultationType: z.enum(CONSULTATION_TYPES).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.to < value.from) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: 'Fenêtre inversée' });
    }
    const days = (value.to.getTime() - value.from.getTime()) / 86_400_000;
    if (days > 62) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'Fenêtre limitée à deux mois',
      });
    }
  });
export type SlotQueryInput = z.infer<typeof slotQuerySchema>;

// ─── Réservation ──────────────────────────────────────────────────────────────
export const bookingSchema = z.object({
  /** Début exact du créneau choisi, tel que le serveur l'a renvoyé. */
  startsAt: z.coerce.date(),
  consultationType: z.enum(CONSULTATION_TYPES),
  purpose: z.enum(APPOINTMENT_PURPOSES),
  /** Facultatif : un parent peut réserver avant d'avoir rempli une fiche enfant. */
  childId: z.string().uuid().optional(),
  note: z.string().trim().max(2000).optional(),
});
export type BookingInput = z.infer<typeof bookingSchema>;

export const cancellationSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
export type CancellationInput = z.infer<typeof cancellationSchema>;

/** Déplacement : un nouveau créneau prend la place de l'ancien, en un geste. */
export const rescheduleSchema = z.object({
  startsAt: z.coerce.date(),
  consultationType: z.enum(CONSULTATION_TYPES),
  reason: z.string().trim().max(500).optional(),
});
export type RescheduleInput = z.infer<typeof rescheduleSchema>;

/** Clôture d'une prise en charge, par le praticien. */
export const closePathwaySchema = z.object({
  status: z.enum(['COMPLETED', 'INTERRUPTED']),
  reason: z.string().trim().max(500).optional(),
});
export type ClosePathwayInput = z.infer<typeof closePathwaySchema>;

/** Ce que le praticien constate après l'heure : la séance a eu lieu, ou non. */
export const outcomeSchema = z.object({
  outcome: z.enum(['HONORED', 'NO_SHOW']),
});
export type OutcomeInput = z.infer<typeof outcomeSchema>;

// ─── Vérification praticien ───────────────────────────────────────────────────
export const verificationSubmitSchema = z
  .object({
    legalForm: z.enum(LEGAL_FORMS),
    /** Décide du mode de contrôle : répertoire national ou examen sur pièces. */
    specialization: z.enum(SPECIALIZATIONS),
    /** Dénomination sociale ou nom d'exercice, tel qu'il figure sur les pièces. */
    declaredName: z.string().trim().min(2, 'Nom trop court').max(160),
    contactEmail: emailSchema,
    phone: phoneSchema,
    /** SIREN à 9 chiffres — le KBIS en découle. */
    siren: z
      .string()
      .trim()
      .transform((value) => value.replace(/\s/g, ''))
      .refine((value) => value === '' || isValidSiren(value), 'Numéro SIREN invalide')
      .optional(),
    rppsNumber: z
      .string()
      .trim()
      .transform((value) => value.replace(/\s/g, ''))
      .refine((value) => value === '' || isValidRpps(value), 'Numéro RPPS invalide')
      .optional(),
    adeliNumber: z
      .string()
      .trim()
      .transform((value) => value.replace(/\s/g, ''))
      .refine((value) => value === '' || isValidAdeli(value), 'Numéro ADELI invalide')
      .optional(),
  })
  // Une structure immatriculée doit fournir son SIREN ; un libéral, son numéro
  // professionnel. Sans cela il n'y a rien à vérifier.
  .refine((v) => v.legalForm !== 'COMPANY' || Boolean(v.siren), {
    message: 'Le numéro SIREN est requis pour une structure immatriculée',
    path: ['siren'],
  })
  .refine(
    (v) =>
      // Une profession hors répertoire n'a pas de numéro à fournir : lui en
      // réclamer un reviendrait à exiger l'impossible.
      v.legalForm !== 'INDEPENDENT_PRACTITIONER' ||
      requiresManualCredential(v.specialization) ||
      Boolean(v.rppsNumber || v.adeliNumber),
    {
      message: 'Un numéro RPPS ou ADELI est requis pour cette profession',
      path: ['rppsNumber'],
    },
  );
export type VerificationSubmitInput = z.infer<typeof verificationSubmitSchema>;

export const verificationDecisionSchema = z.object({
  approve: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});
export type VerificationDecisionInput = z.infer<typeof verificationDecisionSchema>;

/** Dépôt d'une pièce justificative au dossier de vérification. */
export const credentialUploadRequestSchema = z.object({
  filename: z
    .string()
    .trim()
    .min(1)
    .max(200)
    // Ni séparateur de chemin ni nom masqué : le nom ne doit pas pouvoir
    // s'échapper du préfixe de stockage.
    .regex(/^[^/\\]+$/, 'Nom de fichier invalide')
    .refine((name) => !name.startsWith('.'), 'Nom de fichier invalide'),
  contentType: z.enum(ALLOWED_UPLOAD_TYPES, {
    errorMap: () => ({ message: 'Format non accepté (PDF, image ou document Word)' }),
  }),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(MAX_UPLOAD_BYTES, 'Fichier trop volumineux (20 Mo maximum)'),
});
export type CredentialUploadRequestInput = z.infer<typeof credentialUploadRequestSchema>;

export const credentialConfirmSchema = z.object({
  storageKey: z.string().min(1).max(400),
  filename: z.string().trim().min(1).max(200),
  contentType: z.enum(ALLOWED_UPLOAD_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  kind: z.enum(CREDENTIAL_KINDS),
});
export type CredentialConfirmInput = z.infer<typeof credentialConfirmSchema>;

// ─── Vérification du numéro de mobile ─────────────────────────────────────────
export const phoneCodeRequestSchema = z.object({
  phone: phoneSchema,
});
export type PhoneCodeRequestInput = z.infer<typeof phoneCodeRequestSchema>;

export const phoneCodeVerifySchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Le code comporte six chiffres'),
});
export type PhoneCodeVerifyInput = z.infer<typeof phoneCodeVerifySchema>;

/**
 * Confirmation d'une suppression de compte.
 *
 * L'adresse retapée écarte le clic malheureux ; le mot de passe écarte la
 * session laissée ouverte sur un poste partagé. Les deux visent des risques
 * différents, d'où les deux. Le mot de passe reste facultatif au niveau du
 * schéma : un compte créé par Google n'en a pas, et c'est le service — seul à
 * savoir s'il en existe un — qui l'exige alors.
 */
export const accountDeletionSchema = z.object({
  confirmEmail: z.string().trim().toLowerCase().email('Adresse invalide'),
  password: z.string().min(1).optional(),
});
export type AccountDeletionInput = z.infer<typeof accountDeletionSchema>;

/** Retour avant la fin du délai : les identifiants d'origine suffisent. */
export const accountRestoreSchema = z.object({
  email: z.string().trim().toLowerCase().email('Adresse invalide'),
  password: z.string().min(1, 'Mot de passe requis'),
});
export type AccountRestoreInput = z.infer<typeof accountRestoreSchema>;
