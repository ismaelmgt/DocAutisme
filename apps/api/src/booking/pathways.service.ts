import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  CARE_PATHWAY_STATUS_LABELS,
  type CarePathwayDetailDto,
  type CarePathwaySummaryDto,
  type ClosePathwayInput,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';
import { NotificationsService } from '../notifications/notifications.service';
import { mediaBaseUrl } from '../common/media-url';
import { ageLabel } from '../children/children.service';
import { APPOINTMENT_INCLUDE, toSummary } from './appointment.serializer';

const PATHWAY_INCLUDE = {
  child: { select: { id: true, firstName: true, birthDate: true } },
  specialist: {
    select: {
      id: true,
      displayName: true,
      title: true,
      specialization: true,
      city: true,
      avatarKey: true,
    },
  },
  appointments: { include: APPOINTMENT_INCLUDE, orderBy: { startsAt: 'desc' as const } },
} satisfies Prisma.CarePathwayInclude;

type PathwayRow = Prisma.CarePathwayGetPayload<{ include: typeof PATHWAY_INCLUDE }>;

/**
 * Prises en charge.
 *
 * Un suivi naît de la première séance réservée pour un enfant chez un
 * praticien, et se poursuit tant que le praticien ne l'a pas clos. Il n'y a
 * donc rien à créer à la main : le parcours suit les rendez-vous.
 */
@Injectable()
export class PathwaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Prise en charge à rattacher à une nouvelle séance.
   *
   * Appelée dans la transaction de réservation : ouvrir le suivi hors de la
   * transaction laisserait des parcours vides derrière chaque réservation
   * refusée.
   */
  static async attach(
    tx: Prisma.TransactionClient,
    input: {
      childId: string | null;
      parentId: string;
      specialistId: string;
      purpose: PathwayRow['purpose'];
    },
  ): Promise<string | null> {
    // Sans fiche enfant, il n'y a pas de suivi : on ne sait pas de qui.
    if (!input.childId) return null;

    const existing = await tx.carePathway.findFirst({
      where: { childId: input.childId, specialistId: input.specialistId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (existing) return existing.id;

    const created = await tx.carePathway.create({
      data: {
        childId: input.childId,
        parentId: input.parentId,
        specialistId: input.specialistId,
        purpose: input.purpose,
      },
      select: { id: true },
    });
    return created.id;
  }

  async listForParent(parentId: string): Promise<CarePathwaySummaryDto[]> {
    const rows = await this.prisma.carePathway.findMany({
      where: { parentId },
      orderBy: [{ status: 'asc' }, { startedAt: 'desc' }],
      include: PATHWAY_INCLUDE,
    });
    const media = mediaBaseUrl(this.config);
    return rows.map((row) => toSummaryDto(row, media));
  }

  async detailForParent(pathwayId: string, parentId: string): Promise<CarePathwayDetailDto> {
    const row = await this.prisma.carePathway.findFirst({
      where: { id: pathwayId, parentId },
      include: PATHWAY_INCLUDE,
    });
    if (!row) throw ApiException.notFound('Prise en charge introuvable');
    const media = mediaBaseUrl(this.config);
    return {
      ...toSummaryDto(row, media),
      sessions: row.appointments.map((appointment) => toSummary(appointment, media)),
    };
  }

  /** Suivis d'un praticien, éventuellement restreints à une famille. */
  async listForSpecialist(specialistId: string, parentId?: string): Promise<CarePathwaySummaryDto[]> {
    const rows = await this.prisma.carePathway.findMany({
      where: { specialistId, ...(parentId ? { parentId } : {}) },
      orderBy: [{ status: 'asc' }, { startedAt: 'desc' }],
      include: PATHWAY_INCLUDE,
    });
    const media = mediaBaseUrl(this.config);
    return rows.map((row) => toSummaryDto(row, media));
  }

  /**
   * Clôture d'une prise en charge.
   *
   * Décision du praticien : lui seul sait si les objectifs sont atteints ou
   * si la famille a cessé de venir. Les séances déjà réservées ne sont pas
   * annulées pour autant — elles doivent l'être une par une, sciemment.
   */
  async close(
    pathwayId: string,
    ownerId: string,
    input: ClosePathwayInput,
  ): Promise<CarePathwaySummaryDto> {
    const row = await this.prisma.carePathway.findFirst({
      where: { id: pathwayId, specialist: { ownerId, deletedAt: null } },
      select: { id: true, status: true },
    });
    if (!row) throw ApiException.notFound('Prise en charge introuvable');
    if (row.status !== 'ACTIVE') {
      throw ApiException.validation('Cette prise en charge est déjà close.', {
        status: ['État final'],
      });
    }

    const updated = await this.prisma.carePathway.update({
      where: { id: pathwayId },
      data: { status: input.status, endedAt: new Date(), endReason: input.reason ?? null },
      include: PATHWAY_INCLUDE,
    });

    await this.notifications.notify({
      userId: updated.parentId,
      kind: 'PATHWAY_UPDATED',
      title: 'Prise en charge close',
      body:
        `${updated.specialist.displayName} a clos la prise en charge` +
        (updated.child ? ` de ${updated.child.firstName}` : '') +
        (input.reason ? `. Motif : ${input.reason}` : '') +
        '.',
      targetType: 'PATHWAY',
      targetId: updated.id,
    });

    return toSummaryDto(updated, mediaBaseUrl(this.config));
  }
}

function toSummaryDto(row: PathwayRow, media: string): CarePathwaySummaryDto {
  const honored = row.appointments.filter((a) => a.status === 'HONORED');
  const noShow = row.appointments.filter((a) => a.status === 'NO_SHOW');
  const now = Date.now();
  const next = row.appointments
    .filter(
      (a) => (a.status === 'CONFIRMED' || a.status === 'PENDING') && a.startsAt.getTime() >= now,
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
  const last = honored[0];

  return {
    id: row.id,
    status: row.status,
    statusLabel: CARE_PATHWAY_STATUS_LABELS[row.status],
    purpose: row.purpose,
    child: {
      id: row.child.id,
      firstName: row.child.firstName,
      ageLabel: ageLabel(row.child.birthDate),
    },
    specialist: {
      id: row.specialist.id,
      displayName: row.specialist.displayName,
      title: row.specialist.title,
      specialization: row.specialist.specialization,
      city: row.specialist.city,
      avatarUrl: row.specialist.avatarKey ? `${media}/${row.specialist.avatarKey}` : null,
    },
    honoredCount: honored.length,
    noShowCount: noShow.length,
    totalCount: row.appointments.length,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    endReason: row.endReason,
    lastSessionAt: last?.startsAt.toISOString() ?? null,
    nextSessionAt: next?.startsAt.toISOString() ?? null,
    summary: buildSummary(honored.length, row.startedAt, row.status),
  };
}

/** « 14 séances depuis mars » — rédigé une seule fois, côté serveur. */
function buildSummary(
  honored: number,
  startedAt: Date,
  status: PathwayRow['status'],
): string {
  const depuis = startedAt.toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
    month: 'long',
    year: 'numeric',
  });
  if (honored === 0) {
    return status === 'ACTIVE' ? `Suivi ouvert en ${depuis}` : `Aucune séance — ouvert en ${depuis}`;
  }
  return `${honored} séance${honored > 1 ? 's' : ''} depuis ${depuis}`;
}
