import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  DIAGNOSIS_STATUS_LABELS,
  LIVE_APPOINTMENT_STATUSES,
  type PatientRecordDto,
  type PatientSummaryDto,
  type PracticeAgendaDto,
  type PracticeAppointmentDto,
  type PracticeDayDto,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';
import { ageLabel, toChildDto } from '../children/children.service';
import { ParentService } from '../parent/parent.service';
import { PathwaysService } from './pathways.service';
import { formatDayLabel, localDateKey } from './paris-time';

const PRACTICE_INCLUDE = {
  parent: {
    select: {
      id: true,
      displayName: true,
      phone: true,
      parentProfile: { select: { city: true } },
    },
  },
  child: { select: { id: true, firstName: true, birthDate: true, diagnosisStatus: true, needs: true, deletedAt: true } },
  rescheduledFrom: { select: { startsAt: true } },
} satisfies Prisma.AppointmentInclude;

type PracticeRow = Prisma.AppointmentGetPayload<{ include: typeof PRACTICE_INCLUDE }>;

/**
 * Espace praticien : son agenda et ses patients.
 *
 * Symétrique de `ParentService` : les mêmes rendez-vous, lus par l'autre bout.
 * Ici c'est le parent et l'enfant qui portent l'information utile.
 */
@Injectable()
export class PracticeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly parents: ParentService,
    private readonly pathways: PathwaysService,
  ) {}

  /**
   * Agenda du praticien sur une fenêtre, précédé des demandes à confirmer.
   *
   * Les demandes en attente ne sont pas bornées par la fenêtre : une demande
   * pour dans six semaines doit être traitée aujourd'hui.
   */
  async agenda(specialistId: string, from: Date, to: Date): Promise<PracticeAgendaDto> {
    const [specialist, pending, toQualify, booked] = await Promise.all([
      this.prisma.specialist.findUniqueOrThrow({
        where: { id: specialistId },
        select: { autoConfirmBookings: true },
      }),
      this.prisma.appointment.findMany({
        where: { specialistId, status: 'PENDING', startsAt: { gte: new Date() } },
        orderBy: { startsAt: 'asc' },
        include: PRACTICE_INCLUDE,
      }),
      // Séances passées restées confirmées : le praticien doit dire si elles
      // ont eu lieu. Hors fenêtre, comme la file d'attente.
      this.prisma.appointment.findMany({
        where: { specialistId, status: 'CONFIRMED', endsAt: { lt: new Date() } },
        orderBy: { startsAt: 'desc' },
        take: 20,
        include: PRACTICE_INCLUDE,
      }),
      this.prisma.appointment.findMany({
        where: {
          specialistId,
          status: { in: [...LIVE_APPOINTMENT_STATUSES, 'HONORED', 'NO_SHOW'] },
          startsAt: { gte: from, lte: to },
        },
        orderBy: { startsAt: 'asc' },
        include: PRACTICE_INCLUDE,
      }),
    ]);

    const byDay = new Map<string, PracticeAppointmentDto[]>();
    for (const row of booked) {
      const key = localDateKey(row.startsAt);
      const list = byDay.get(key) ?? [];
      list.push(toPracticeDto(row));
      byDay.set(key, list);
    }

    const days: PracticeDayDto[] = [...byDay.entries()].map(([date, appointments]) => ({
      date,
      label: formatDayLabel(date),
      appointments,
    }));

    return {
      pending: pending.map(toPracticeDto),
      toQualify: toQualify.map(toPracticeDto),
      days,
      autoConfirm: specialist.autoConfirmBookings,
    };
  }

  /**
   * Annuaire des patients.
   *
   * Un patient n'est pas une inscription : c'est un parent avec qui au moins
   * un rendez-vous a existé, annulé ou non. Un rendez-vous annulé garde sa
   * trace — le praticien se souvient de qui l'a contacté.
   */
  /**
   * Statuts qui ouvrent l'accès aux données personnelles d'une famille.
   *
   * Une demande en attente, refusée ou annulée ne crée aucun lien de soin :
   * le praticien n'a alors rien à connaître du parent ni de l'enfant. Seul un
   * rendez-vous confirmé — ou qui a eu lieu, ou dont l'absence a été constatée
   * — le justifie. C'est de la minimisation (RGPD art. 5.1.c) : on ne
   * communique que ce que la relation rend nécessaire.
   */
  private static readonly LIENS_DE_SOIN = ['CONFIRMED', 'HONORED', 'NO_SHOW'] as const;

  async patients(specialistId: string): Promise<PatientSummaryDto[]> {
    const rows = await this.prisma.appointment.findMany({
      where: { specialistId, status: { in: [...PracticeService.LIENS_DE_SOIN] } },
      orderBy: { startsAt: 'asc' },
      include: PRACTICE_INCLUDE,
    });

    const now = Date.now();
    const byParent = new Map<string, PatientSummaryDto & { childIds: Set<string> }>();

    for (const row of rows) {
      const existing = byParent.get(row.parentId) ?? {
        parentId: row.parentId,
        displayName: row.parent.displayName,
        fullName: null,
        city: row.parent.parentProfile?.city ?? null,
        childrenNames: [],
        childIds: new Set<string>(),
        appointmentCount: 0,
        honoredCount: 0,
        firstSeenAt: row.startsAt.toISOString(),
        lastSeenAt: row.startsAt.toISOString(),
        nextAppointmentAt: null,
      };

      existing.appointmentCount += 1;
      if (row.status === 'HONORED') existing.honoredCount += 1;
      existing.lastSeenAt = row.startsAt.toISOString();
      if (row.child && !row.child.deletedAt && !existing.childIds.has(row.child.id)) {
        existing.childIds.add(row.child.id);
        existing.childrenNames.push(row.child.firstName);
      }
      const live = row.status === 'PENDING' || row.status === 'CONFIRMED';
      if (live && row.startsAt.getTime() >= now && existing.nextAppointmentAt === null) {
        existing.nextAppointmentAt = row.startsAt.toISOString();
      }
      byParent.set(row.parentId, existing);
    }

    // Le nom civil vient de la fiche parent, qui peut ne pas être remplie.
    const profiles = await this.prisma.parentProfile.findMany({
      where: { userId: { in: [...byParent.keys()] } },
      select: { userId: true, firstName: true, lastName: true },
    });
    for (const profile of profiles) {
      const entry = byParent.get(profile.userId);
      if (entry) entry.fullName = `${profile.firstName} ${profile.lastName}`;
    }

    return [...byParent.values()]
      .map(({ childIds: _childIds, ...patient }) => patient)
      // Les rendez-vous à venir d'abord, puis les plus récemment vus.
      .sort((a, b) => {
        if (a.nextAppointmentAt && b.nextAppointmentAt) {
          return a.nextAppointmentAt.localeCompare(b.nextAppointmentAt);
        }
        if (a.nextAppointmentAt) return -1;
        if (b.nextAppointmentAt) return 1;
        return b.lastSeenAt.localeCompare(a.lastSeenAt);
      });
  }

  /**
   * Fiche d'un patient.
   *
   * Le praticien accède à l'identité et aux profils des enfants parce qu'un
   * rendez-vous les lie : sans rendez-vous, rien n'est visible.
   */
  async patient(specialistId: string, parentId: string): Promise<PatientRecordDto> {
    const appointments = await this.prisma.appointment.findMany({
      where: { specialistId, parentId, status: { in: [...PracticeService.LIENS_DE_SOIN] } },
      orderBy: { startsAt: 'desc' },
      include: PRACTICE_INCLUDE,
    });
    // Sans rendez-vous confirmé, cette famille n'est pas une patiente : on ne
    // dit pas « accès refusé », on dit qu'elle n'existe pas pour ce praticien.
    if (appointments.length === 0) throw ApiException.notFound('Patient introuvable');

    // L'adresse précise ne sert qu'à se déplacer. Elle ne s'ouvre donc que si
    // le parent a lui-même demandé une consultation à domicile.
    const homeVisit = appointments.some((rdv) => rdv.consultationType === 'DOMICILE');

    const [parent, children, conversation, pathways] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: parentId },
        select: { id: true, displayName: true, email: true, phone: true },
      }),
      this.prisma.child.findMany({
        where: { parentId, deletedAt: null },
        orderBy: { birthDate: 'desc' },
      }),
      this.prisma.conversation.findUnique({
        where: { parentId_specialistId: { parentId, specialistId } },
        select: { id: true },
      }),
      this.pathways.listForSpecialist(specialistId, parentId),
    ]);

    const profilComplet = await this.parents.getProfile(parentId);

    return {
      parentId: parent.id,
      displayName: parent.displayName,
      email: parent.email,
      phone: parent.phone,
      // On recompose au lieu de transmettre : la date de naissance du parent
      // n'entre pas dans le soin de l'enfant, et l'adresse dépend du mode.
      profile: profilComplet
        ? {
            firstName: profilComplet.firstName,
            lastName: profilComplet.lastName,
            relationship: profilComplet.relationship,
            city: profilComplet.city,
            departmentLabel: profilComplet.departmentLabel,
            addressLine: homeVisit ? profilComplet.addressLine : null,
            postalCode: homeVisit ? profilComplet.postalCode : null,
          }
        : null,
      homeVisit,
      children: children.map(toChildDto),
      pathways,
      appointments: appointments.map(toPracticeDto),
      conversationId: conversation?.id ?? null,
    };
  }
}

function toPracticeDto(row: PracticeRow): PracticeAppointmentDto {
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
    awaitingOutcome: row.status === 'CONFIRMED' && row.endsAt.getTime() < Date.now(),
    rescheduledFrom: row.rescheduledFrom ? row.rescheduledFrom.startsAt.toISOString() : null,
    parent: {
      id: row.parent.id,
      displayName: row.parent.displayName,
      phone: row.parent.phone,
      city: row.parent.parentProfile?.city ?? null,
    },
    child:
      row.child && !row.child.deletedAt
        ? {
            id: row.child.id,
            firstName: row.child.firstName,
            ageLabel: ageLabel(row.child.birthDate),
            diagnosisLabel: DIAGNOSIS_STATUS_LABELS[row.child.diagnosisStatus],
            needs: row.child.needs,
          }
        : null,
    createdAt: row.createdAt.toISOString(),
  };
}
