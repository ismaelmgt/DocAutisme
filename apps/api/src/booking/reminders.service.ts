import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import {
  REMINDER_KINDS,
  REMINDER_KIND_LABELS,
  REMINDER_LEAD_HOURS,
  type ReminderDto,
  type ReminderKind,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { whenLabel } from './appointment-notices';
import { ApiException } from '../common/api-error';
import { mediaBaseUrl } from '../common/media-url';
import { APPOINTMENT_INCLUDE, toSummary } from './appointment.serializer';

/**
 * Rappels de rendez-vous.
 *
 * Deux rappels par rendez-vous confirmé : deux jours avant, puis la veille.
 *
 * Ils sont remis **dans l'application** : c'est le seul canal ouvert
 * aujourd'hui, le SMS ayant été abandonné et aucun service d'envoi de
 * courriel n'étant branché. Le modèle est prêt pour un canal externe — un
 * rappel porte sa date de remise et sa date de lecture — mais tant qu'aucun
 * n'existe, rien n'est envoyé nulle part, et cet écran ne prétend pas le
 * contraire.
 */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Toutes les heures : on crée les rappels arrivés à échéance.
   *
   * Créés à échéance et non à la réservation : un rendez-vous annulé ou
   * déplacé entre-temps ne doit pas laisser traîner un rappel devenu faux.
   */
  @Cron(CronExpression.EVERY_HOUR, { name: 'rappels-rendez-vous', timeZone: 'Europe/Paris' })
  async hourly(): Promise<void> {
    const created = await this.createDueReminders();
    if (created > 0) this.logger.log(`${created} rappel(s) déposé(s).`);
  }

  /** Dépose les rappels dus. Renvoie combien ont été créés. */
  async createDueReminders(now = new Date()): Promise<number> {
    let created = 0;

    for (const kind of REMINDER_KINDS) {
      const lead = REMINDER_LEAD_HOURS[kind] * 3_600_000;
      // Fenêtre : le rendez-vous est dans moins de `lead` heures, mais pas
      // encore passé. Le rappel de la veille ne se pose donc qu'après celui
      // des deux jours, sans jamais le doubler.
      const appointments = await this.prisma.appointment.findMany({
        where: {
          status: 'CONFIRMED',
          startsAt: { gt: now, lte: new Date(now.getTime() + lead) },
          reminders: { none: { kind } },
        },
        select: {
          id: true,
          startsAt: true,
          parentId: true,
          specialist: { select: { displayName: true } },
        },
      });

      for (const appointment of appointments) {
        try {
          await this.prisma.reminder.create({
            data: {
              appointmentId: appointment.id,
              kind,
              dueAt: new Date(appointment.startsAt.getTime() - lead),
              // Remise immédiate : le canal est l'application elle-même.
              deliveredAt: now,
            },
          });
          created += 1;

          await this.notifications.notify({
            userId: appointment.parentId,
            kind: 'APPOINTMENT_REMINDER',
            title: kind === 'ONE_DAY' ? 'Rendez-vous demain' : 'Rendez-vous dans deux heures',
            body: `Rendez-vous avec ${appointment.specialist.displayName} le ${whenLabel(appointment.startsAt)}.`,
            targetType: 'APPOINTMENT',
            targetId: appointment.id,
          });
        } catch (error) {
          // Course entre deux exécutions : l'unicité tranche, ce n'est pas une erreur.
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            continue;
          }
          throw error;
        }
      }
    }

    return created;
  }

  /** Rappels remis au parent, du plus proche rendez-vous au plus lointain. */
  async forParent(parentId: string): Promise<ReminderDto[]> {
    const rows = await this.prisma.reminder.findMany({
      where: {
        deliveredAt: { not: null },
        appointment: { parentId, status: 'CONFIRMED', startsAt: { gt: new Date() } },
      },
      orderBy: { dueAt: 'asc' },
      include: { appointment: { include: APPOINTMENT_INCLUDE } },
    });

    const media = mediaBaseUrl(this.config);
    return rows.map((row) => {
      const appointment = toSummary(row.appointment, media);
      return {
        id: row.id,
        kind: row.kind,
        label: REMINDER_KIND_LABELS[row.kind as ReminderKind],
        message:
          `${REMINDER_KIND_LABELS[row.kind as ReminderKind]} : ` +
          `${formatSlot(row.appointment.startsAt)} avec ${appointment.specialist.displayName}.`,
        read: row.readAt !== null,
        appointment,
      };
    });
  }

  async markRead(reminderId: string, parentId: string): Promise<void> {
    const updated = await this.prisma.reminder.updateMany({
      where: { id: reminderId, appointment: { parentId }, readAt: null },
      data: { readAt: new Date() },
    });
    if (updated.count === 0) throw ApiException.notFound('Rappel introuvable');
  }
}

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
