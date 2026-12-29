import { Prisma } from '@prisma/client';
import { FREE_CHANGE_NOTICE_HOURS, type AppointmentSummaryDto } from '@paps/shared';
import { ApiException } from '../common/api-error';

/**
 * Sérialisation d'un rendez-vous.
 *
 * Dans son propre module : le service des rendez-vous et celui des prises en
 * charge en ont tous deux besoin, et les faire s'importer l'un l'autre laissait
 * la constante d'inclusion indéfinie au chargement — Prisma renvoyait alors des
 * rendez-vous sans praticien ni enfant.
 */
export const APPOINTMENT_INCLUDE = {
  child: { select: { id: true, firstName: true, deletedAt: true } },
  // Nécessaires pour prévenir l'autre partie : qui est le parent, qui tient
  // la fiche. Non sérialisés.
  parent: { select: { id: true, displayName: true } },
  rescheduledFrom: { select: { startsAt: true } },
  specialist: {
    select: {
      id: true,
      ownerId: true,
      displayName: true,
      title: true,
      specialization: true,
      city: true,
      avatarKey: true,
    },
  },
} satisfies Prisma.AppointmentInclude;

type AppointmentRow = Prisma.AppointmentGetPayload<{ include: typeof APPOINTMENT_INCLUDE }>;

export function assertLive(status: AppointmentRow['status']): void {
  if (status !== 'PENDING' && status !== 'CONFIRMED') {
    throw ApiException.validation('Ce rendez-vous est déjà clos.', { status: ['État final'] });
  }
}

/** Sérialisation commune ; `mediaBaseUrl` est injectée par l'appelant. */
export function toSummary(row: AppointmentRow, mediaBaseUrl = ''): AppointmentSummaryDto {
  const live = row.status === 'PENDING' || row.status === 'CONFIRMED';
  return {
    id: row.id,
    status: row.status,
    purpose: row.purpose,
    consultationType: row.consultationType,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    durationMinutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
    parentNote: row.parentNote,
    cancelReason: row.cancelReason,
    awaitingConfirmation: row.status === 'PENDING',
    // Passé ce délai le parent passe par le praticien : sa journée est bâtie.
    cancellable:
      live && row.startsAt.getTime() - Date.now() > FREE_CHANGE_NOTICE_HOURS * 3_600_000,
    rescheduledFrom: row.rescheduledFrom ? row.rescheduledFrom.startsAt.toISOString() : null,
    carePathwayId: row.carePathwayId,
    specialist: {
      id: row.specialist.id,
      displayName: row.specialist.displayName,
      title: row.specialist.title,
      specialization: row.specialist.specialization,
      city: row.specialist.city,
      avatarUrl:
        row.specialist.avatarKey && mediaBaseUrl
          ? `${mediaBaseUrl}/${row.specialist.avatarKey}`
          : null,
    },
    // Une fiche enfant effacée ne fait pas disparaître le rendez-vous.
    child:
      row.child && !row.child.deletedAt
        ? { id: row.child.id, firstName: row.child.firstName }
        : null,
    createdAt: row.createdAt.toISOString(),
  };
}
