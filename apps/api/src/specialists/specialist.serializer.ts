import type { Prisma } from '@prisma/client';
import {
  formatDepartment,
  type ConsultationType,
  type SpecialistContact,
  type SpecialistDetail,
  type SpecialistSummary,
  type ReviewDto,
} from '@paps/shared';

export type SpecialistRow = Prisma.SpecialistGetPayload<object>;
export type ReviewRow = Prisma.ReviewGetPayload<{
  include: { author: { select: { displayName: true } } };
}>;

interface SummaryContext {
  isFavorite: boolean;
  distanceKm?: number;
  /** Pertinence au regard d'un enfant, quand la recherche en désigne un. */
  match?: { score: number; reasons: string[] };
  /** Base publique de l'espace de stockage, pour reconstruire l'URL d'avatar. */
  mediaBaseUrl: string;
  /** Prochain créneau par praticien, calculé en une passe par l'appelant. */
  nextSlots?: Map<string, string | null>;
}

/**
 * Sérialisation d'une fiche praticien.
 *
 * `toSummary` ne peut PAS émettre de coordonnées : elles ne figurent pas dans
 * son type de retour. Une recherche ne rend donc jamais l'annuaire aspirable
 * en une requête, même si le contrôleur se trompe. Seule la fiche demandée
 * nommément, par `toDetail`, les porte.
 */
export function toSummary(row: SpecialistRow, ctx: SummaryContext): SpecialistSummary {
  return {
    id: row.id,
    displayName: row.displayName,
    title: row.title,
    specialization: row.specialization,
    bio: row.bio,
    avatarUrl: row.avatarKey ? `${ctx.mediaBaseUrl}/${row.avatarKey}` : null,
    isPremium: row.isPremium,
    city: row.city,
    department: formatDepartment(row.departmentCode, row.departmentName),
    consultationTypes: row.consultationTypes,
    approaches: row.approaches,
    hourlyRateCents: row.hourlyRateCents,
    experienceYears: row.experienceYears,
    acceptingNewPatients: row.acceptingNewPatients,
    // Calculé depuis les plages réelles : la colonne `nextAvailableAt` n'est
    // alimentée par personne et vaut NULL partout.
    nextAvailableAt: ctx.nextSlots?.get(row.id) ?? null,
    rating: row.reviewCount > 0 ? row.ratingAvg : null,
    reviewCount: row.reviewCount,
    ...(ctx.distanceKm !== undefined ? { distanceKm: Math.round(ctx.distanceKm * 10) / 10 } : {}),
    isFavorite: ctx.isFavorite,
    ...(ctx.match ? { match: ctx.match } : {}),
  };
}

export function toDetail(
  row: SpecialistRow,
  reviews: ReviewRow[],
  ctx: SummaryContext,
  contactUnlocked = false,
  bookableConsultationTypes: ConsultationType[] = [],
): SpecialistDetail {
  // Fermées, les coordonnées ne sont pas masquées côté client : elles ne
  // quittent pas le serveur. Un champ vidé dans l'interface se relit dans la
  // réponse réseau.
  const contact: SpecialistContact | null = contactUnlocked
    ? {
        phone: row.phone,
        mobile: row.mobile,
        email: row.contactEmail,
        addressLine: row.addressLine,
        postalCode: row.postalCode,
        latitude: row.latitude,
        longitude: row.longitude,
      }
    : null;

  return {
    ...toSummary(row, ctx),
    status: row.status,
    contact,
    contactLocked: !contactUnlocked,
    bookableConsultationTypes,
    reviews: reviews.map(toReview),
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toReview(row: ReviewRow): ReviewDto {
  return {
    id: row.id,
    authorDisplayName: anonymizeName(row.author.displayName),
    rating: row.rating,
    comment: row.comment,
    verifiedParent: row.verifiedParent,
    createdAt: row.createdAt.toISOString(),
  };
}

/** « Sophie Dupont » → « Sophie D. » : on n'expose pas le nom complet d'un parent. */
function anonymizeName(displayName: string): string {
  const [first, ...rest] = displayName.trim().split(/\s+/);
  const lastInitial = rest.at(-1)?.[0];
  return lastInitial ? `${first} ${lastInitial.toUpperCase()}.` : (first ?? 'Parent');
}
