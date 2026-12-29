import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  APPOINTMENT_PURPOSE_LABELS,
  BOOKING_HORIZON_DAYS,
  CONSULTATION_TYPE_LABELS,
  FREE_CHANGE_NOTICE_HOURS,
  type AppointmentSummaryDto,
  type BookingInput,
  type CancellationInput,
  type OutcomeInput,
  type RescheduleInput,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';
import { NotificationsService } from '../notifications/notifications.service';
import { AccessService } from '../access/access.service';
import { CalendarService } from '../calendar/calendar.service';
import { appointmentNotices } from './appointment-notices';
import { APPOINTMENT_INCLUDE, assertLive, toSummary } from './appointment.serializer';
import { PathwaysService } from './pathways.service';
import { SlotsService } from './slots.service';

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly slots: SlotsService,
    private readonly notifications: NotificationsService,
    private readonly access: AccessService,
    private readonly calendar: CalendarService,
  ) {}

  /**
   * Réservation d'un créneau.
   *
   * Réserver suppose d'avoir débloqué le praticien : voir ses coordonnées et
   * le rencontrer relèvent du même droit. Tout le reste de l'annuaire —
   * recherche, fiches, avis, disponibilités — reste ouvert au parent inscrit.
   */
  async book(
    parentId: string,
    specialistId: string,
    input: BookingInput,
  ): Promise<AppointmentSummaryDto> {
    const specialist = await this.prisma.specialist.findFirst({
      where: { id: specialistId, status: 'ACTIVE', deletedAt: null },
      select: { id: true, displayName: true, acceptingNewPatients: true, autoConfirmBookings: true },
    });
    if (!specialist) throw ApiException.notFound('Praticien introuvable');

    // Le droit se vérifie avant toute écriture : un refus ne doit laisser
    // aucune trace, ni rendez-vous, ni fil de discussion.
    await this.access.assertMayBook(specialistId, { id: parentId, role: 'PARENT' });

    if (!specialist.acceptingNewPatients) {
      throw ApiException.validation(
        `${specialist.displayName} n'accepte pas de nouveaux patients pour le moment.`,
        { specialistId: ['Liste d’attente'] },
      );
    }

    const horizon = Date.now() + BOOKING_HORIZON_DAYS * 86_400_000;
    if (input.startsAt.getTime() > horizon) {
      throw ApiException.validation(
        `Les rendez-vous s'ouvrent à ${BOOKING_HORIZON_DAYS} jours.`,
        { startsAt: ['Trop loin'] },
      );
    }

    // Le créneau est revérifié côté serveur : une grille a pu changer entre
    // l'affichage et le clic, et un client peut poster ce qu'il veut.
    const slot = await this.slots.isBookable(specialistId, input.startsAt, input.consultationType);
    if (!slot) {
      throw ApiException.validation('Ce créneau n’est plus disponible.', {
        startsAt: ['Créneau indisponible'],
      });
    }

    if (input.childId) {
      const child = await this.prisma.child.findFirst({
        where: { id: input.childId, parentId, deletedAt: null },
        select: { id: true },
      });
      if (!child) throw ApiException.notFound('Profil enfant introuvable');
    }

    const status = specialist.autoConfirmBookings ? 'CONFIRMED' : 'PENDING';

    try {
      const appointment = await this.prisma.$transaction(async (tx) => {
        // Le suivi naît de la première séance et se poursuit tout seul : il
        // n'y a rien à ouvrir à la main.
        const carePathwayId = await PathwaysService.attach(tx, {
          childId: input.childId ?? null,
          parentId,
          specialistId,
          purpose: input.purpose,
        });

        const created = await tx.appointment.create({
          data: {
            specialistId,
            parentId,
            childId: input.childId ?? null,
            carePathwayId,
            startsAt: input.startsAt,
            endsAt: new Date(slot.endsAt),
            consultationType: input.consultationType,
            purpose: input.purpose,
            status,
            parentNote: input.note ?? null,
            confirmedAt: status === 'CONFIRMED' ? new Date() : null,
          },
          include: APPOINTMENT_INCLUDE,
        });

        // Le fil de discussion garde la trace de ce qui s'est décidé ailleurs.
        const conversation = await tx.conversation.upsert({
          where: { parentId_specialistId: { parentId, specialistId } },
          create: { parentId, specialistId },
          update: { lastMessageAt: new Date() },
        });
        await tx.message.create({
          data: {
            conversationId: conversation.id,
            senderId: parentId,
            kind: 'APPOINTMENT',
            appointmentId: created.id,
            content:
              `${APPOINTMENT_PURPOSE_LABELS[input.purpose]} — ` +
              `${CONSULTATION_TYPE_LABELS[input.consultationType].toLowerCase()}` +
              (input.note ? `\n\n${input.note}` : ''),
          },
        });

        return created;
      });

      // L'autre partie apprend la demande : elle n'a pas à surveiller l'écran.
      await this.notifications.notifyAll(
        appointment.status === 'CONFIRMED'
          ? appointmentNotices.booked(appointment)
          : appointmentNotices.requested(appointment),
      );
      await this.calendar.syncAppointment(appointment.id);

      return toSummary(appointment);
    } catch (error) {
      // L'index unique partiel tranche la course entre deux parents sur le
      // même créneau : le second reçoit un refus explicite, pas un doublon.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw ApiException.validation('Ce créneau vient d’être réservé.', {
          startsAt: ['Créneau indisponible'],
        });
      }
      throw error;
    }
  }

  /** Annulation par le parent. */
  async cancelByParent(
    appointmentId: string,
    parentId: string,
    input: CancellationInput,
  ): Promise<AppointmentSummaryDto> {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, parentId },
      include: APPOINTMENT_INCLUDE,
    });
    if (!appointment) throw ApiException.notFound('Rendez-vous introuvable');
    assertLive(appointment.status);

    if (appointment.startsAt.getTime() < Date.now()) {
      throw ApiException.validation('Ce rendez-vous a déjà eu lieu.', {
        status: ['Rendez-vous passé'],
      });
    }

    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: {
        status: 'CANCELLED_BY_PARENT',
        cancelledAt: new Date(),
        cancelReason: input.reason ?? null,
      },
      include: APPOINTMENT_INCLUDE,
    });
    await this.notifications.notifyAll(
      appointmentNotices.cancelledByParent(updated, updated.cancelReason),
    );
    await this.calendar.syncAppointment(updated.id);
    return toSummary(updated);
  }

  /** Confirmation d'une demande en attente, côté praticien. */
  async confirm(appointmentId: string, ownerId: string): Promise<AppointmentSummaryDto> {
    const appointment = await this.forOwner(appointmentId, ownerId);
    if (appointment.status !== 'PENDING') {
      throw ApiException.validation('Ce rendez-vous n’est pas en attente.', {
        status: ['État inattendu'],
      });
    }
    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: 'CONFIRMED', confirmedAt: new Date() },
      include: APPOINTMENT_INCLUDE,
    });
    await this.notifications.notifyAll(appointmentNotices.confirmed(updated));
    await this.calendar.syncAppointment(updated.id);
    return toSummary(updated);
  }

  /** Refus d'une demande, ou annulation d'un rendez-vous confirmé. */
  async declineOrCancel(
    appointmentId: string,
    ownerId: string,
    input: CancellationInput,
  ): Promise<AppointmentSummaryDto> {
    const appointment = await this.forOwner(appointmentId, ownerId);
    assertLive(appointment.status);
    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: {
        status: appointment.status === 'PENDING' ? 'DECLINED' : 'CANCELLED_BY_PRO',
        cancelledAt: new Date(),
        cancelReason: input.reason ?? null,
      },
      include: APPOINTMENT_INCLUDE,
    });
    await this.notifications.notifyAll(
      updated.status === 'DECLINED'
        ? appointmentNotices.declined(updated, updated.cancelReason)
        : appointmentNotices.cancelledByPro(updated, updated.cancelReason),
    );
    await this.calendar.syncAppointment(updated.id);
    return toSummary(updated);
  }

  /**
   * Déplacement d'un rendez-vous.
   *
   * En un geste et non « annuler puis reprendre » : entre les deux, le
   * créneau visé pourrait partir, et la famille se retrouverait sans rien.
   * L'ancien rendez-vous garde la trace du déplacement plutôt que de
   * disparaître — le praticien doit pouvoir suivre les changements.
   */
  async reschedule(
    appointmentId: string,
    actor: { parentId?: string; ownerId?: string },
    input: RescheduleInput,
  ): Promise<AppointmentSummaryDto> {
    const appointment = actor.ownerId
      ? await this.forOwner(appointmentId, actor.ownerId)
      : await this.prisma.appointment.findFirst({
          where: { id: appointmentId, parentId: actor.parentId },
          include: APPOINTMENT_INCLUDE,
        });
    if (!appointment) throw ApiException.notFound('Rendez-vous introuvable');
    assertLive(appointment.status);

    if (appointment.startsAt.getTime() < Date.now()) {
      throw ApiException.validation('Ce rendez-vous a déjà eu lieu.', {
        status: ['Rendez-vous passé'],
      });
    }
    // Le parent ne déplace plus seul à la dernière minute : la journée du
    // praticien est bâtie autour. Le praticien, lui, n'est pas contraint.
    if (
      actor.parentId &&
      appointment.startsAt.getTime() - Date.now() <= FREE_CHANGE_NOTICE_HOURS * 3_600_000
    ) {
      throw ApiException.validation(
        `Passé ${FREE_CHANGE_NOTICE_HOURS} h avant, écrivez au praticien pour convenir d'un autre créneau.`,
        { startsAt: ['Délai dépassé'] },
      );
    }

    const slot = await this.slots.isBookable(
      appointment.specialistId,
      input.startsAt,
      input.consultationType,
    );
    if (!slot) {
      throw ApiException.validation('Ce créneau n’est plus disponible.', {
        startsAt: ['Créneau indisponible'],
      });
    }

    try {
      const moved = await this.prisma.$transaction(async (tx) => {
        // L'ancien libère son créneau avant que le nouveau prenne le sien :
        // l'index unique partiel refuserait deux rendez-vous vivants sur la
        // même heure si l'on déplaçait vers le créneau d'à côté puis retour.
        await tx.appointment.update({
          where: { id: appointmentId },
          data: {
            status: 'RESCHEDULED',
            cancelledAt: new Date(),
            cancelReason: input.reason ?? null,
          },
        });

        const created = await tx.appointment.create({
          data: {
            specialistId: appointment.specialistId,
            parentId: appointment.parentId,
            childId: appointment.childId,
            startsAt: input.startsAt,
            endsAt: new Date(slot.endsAt),
            consultationType: input.consultationType,
            purpose: appointment.purpose,
            // Un déplacement décidé par le praticien n'a pas à être reconfirmé
            // par lui ; décidé par le parent, il repasse par sa règle habituelle.
            status: actor.ownerId ? 'CONFIRMED' : appointment.status,
            parentNote: appointment.parentNote,
            confirmedAt: actor.ownerId ? new Date() : appointment.confirmedAt,
            // Déplacer une séance ne la sort pas de son suivi.
            carePathwayId: appointment.carePathwayId,
            rescheduledFromId: appointmentId,
          },
          include: APPOINTMENT_INCLUDE,
        });

        const conversation = await tx.conversation.upsert({
          where: {
            parentId_specialistId: {
              parentId: appointment.parentId,
              specialistId: appointment.specialistId,
            },
          },
          create: { parentId: appointment.parentId, specialistId: appointment.specialistId },
          update: { lastMessageAt: new Date() },
        });
        await tx.message.create({
          data: {
            conversationId: conversation.id,
            senderId: actor.ownerId ?? appointment.parentId,
            kind: 'APPOINTMENT',
            appointmentId: created.id,
            content:
              `Rendez-vous déplacé au ${formatSlot(input.startsAt)}` +
              (input.reason ? `\n\n${input.reason}` : ''),
          },
        });

        return created;
      });

      await this.notifications.notifyAll(
        appointmentNotices.rescheduled(moved, appointment.startsAt, Boolean(actor.ownerId)),
      );
      // Les deux : l'ancien passe en RESCHEDULED et doit quitter l'agenda, le
      // nouveau doit y entrer. N'en projeter qu'un laisserait un doublon.
      await this.calendar.syncAppointment(appointment.id);
      await this.calendar.syncAppointment(moved.id);

      return toSummary(moved);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw ApiException.validation('Ce créneau vient d’être réservé.', {
          startsAt: ['Créneau indisponible'],
        });
      }
      throw error;
    }
  }

  /**
   * Constat après l'heure : la séance a eu lieu, ou la famille n'est pas venue.
   *
   * Seul le praticien peut le dire, et seulement une fois l'heure passée —
   * constater une absence à l'avance n'aurait aucun sens.
   */
  async setOutcome(
    appointmentId: string,
    ownerId: string,
    input: OutcomeInput,
  ): Promise<AppointmentSummaryDto> {
    const appointment = await this.forOwner(appointmentId, ownerId);
    if (appointment.status !== 'CONFIRMED') {
      throw ApiException.validation(
        'Seul un rendez-vous confirmé peut être qualifié.',
        { status: ['État inattendu'] },
      );
    }
    if (appointment.endsAt.getTime() > Date.now()) {
      throw ApiException.validation('Ce rendez-vous n’a pas encore eu lieu.', {
        status: ['Rendez-vous à venir'],
      });
    }

    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: input.outcome, outcomeAt: new Date() },
      include: APPOINTMENT_INCLUDE,
    });
    await this.notifications.notifyAll(
      appointmentNotices.closed(updated, updated.status === 'NO_SHOW'),
    );
    await this.calendar.syncAppointment(updated.id);
    return toSummary(updated);
  }

  private async forOwner(appointmentId: string, ownerId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, specialist: { ownerId, deletedAt: null } },
      include: APPOINTMENT_INCLUDE,
    });
    if (!appointment) throw ApiException.notFound('Rendez-vous introuvable');
    return appointment;
  }
}

/** « mardi 3 mars à 14:30 » — une seule règle de formatage pour les messages. */
function formatSlot(date: Date): string {
  return date.toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}
