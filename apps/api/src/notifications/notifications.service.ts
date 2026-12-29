import { Injectable, Logger } from '@nestjs/common';
import type { NotificationKind, NotificationTarget } from '@prisma/client';
import type { NotificationDto } from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { MailService } from './mail.service';

/** Ce qui donne lieu à un e-mail : tout ce qui touche à un rendez-vous. */
const EMAILED_KINDS: ReadonlySet<NotificationKind> = new Set<NotificationKind>([
  'APPOINTMENT_REQUESTED',
  'APPOINTMENT_CONFIRMED',
  'APPOINTMENT_DECLINED',
  'APPOINTMENT_CANCELLED',
  'APPOINTMENT_RESCHEDULED',
  'APPOINTMENT_COMPLETED',
  'APPOINTMENT_REMINDER',
  'VERIFICATION_APPROVED',
  'VERIFICATION_REJECTED',
]);

export interface NotifyInput {
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  targetType?: NotificationTarget;
  targetId?: string;
  /** Sujet du courriel s'il diffère du titre affiché dans l'application. */
  emailSubject?: string;
}

/**
 * Notifications.
 *
 * Toute interaction laisse une trace chez l'autre partie : le destinataire
 * n'a pas à deviner qu'un rendez-vous a bougé. Les événements qui touchent un
 * rendez-vous partent aussi par e-mail, car personne ne surveille une
 * application toute la journée.
 *
 * Aucune méthode ne lève : une notification perdue ne doit jamais faire
 * échouer l'action qui l'a produite.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async notify(input: NotifyInput): Promise<void> {
    try {
      const created = await this.prisma.notification.create({
        data: {
          userId: input.userId,
          kind: input.kind,
          title: input.title,
          body: input.body,
          targetType: input.targetType ?? null,
          targetId: input.targetId ?? null,
        },
      });

      if (!EMAILED_KINDS.has(input.kind)) return;

      const user = await this.prisma.user.findUnique({
        where: { id: input.userId },
        select: { email: true, displayName: true },
      });
      if (!user) return;

      const { sentAt, error } = await this.mail.send({
        to: user.email,
        subject: input.emailSubject ?? input.title,
        text: this.compose(user.displayName, input),
      });

      await this.prisma.notification.update({
        where: { id: created.id },
        data: { emailedAt: sentAt, emailError: error },
      });
    } catch (error) {
      // Journaliser, puis laisser passer : l'action métier a déjà réussi.
      this.logger.warn(
        `Notification ${input.kind} pour ${input.userId} perdue : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Plusieurs destinataires d'un même événement, sans les faire attendre l'un l'autre. */
  async notifyAll(inputs: NotifyInput[]): Promise<void> {
    await Promise.all(inputs.map((input) => this.notify(input)));
  }

  private compose(displayName: string, input: NotifyInput): string {
    return [
      `Bonjour ${displayName},`,
      '',
      input.body,
      '',
      `Retrouvez le détail dans Doc Autiste : ${this.mail.appUrl}`,
      '',
      "Ce message est automatique, il est inutile d'y répondre.",
    ].join('\n');
  }

  // ─── Lecture ────────────────────────────────────────────────────────────────

  /** Le centre ne montre que ce qui n'a pas encore été ouvert. */
  async list(userId: string, limit = 50): Promise<NotificationDto[]> {
    const rows = await this.prisma.notification.findMany({
      where: { userId, dismissedAt: null },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      targetType: row.targetType,
      targetId: row.targetId,
      read: row.readAt !== null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, readAt: null, dismissedAt: null },
    });
  }

  /**
   * Ouvrir une notification la consomme : elle quitte le centre.
   *
   * La ligne survit, marquée, plutôt que d'être détruite — savoir ce qui a été
   * annoncé à qui, et quand, sert aussi bien au support qu'à la preuve.
   */
  async dismiss(userId: string, ids?: string[]): Promise<number> {
    const now = new Date();
    const result = await this.prisma.notification.updateMany({
      where: {
        userId,
        dismissedAt: null,
        ...(ids && ids.length > 0 ? { id: { in: ids } } : {}),
      },
      data: { dismissedAt: now, readAt: now },
    });
    return result.count;
  }

  /** Sans identifiants, tout est marqué lu : c'est le geste « j'ai vu ». */
  async markRead(userId: string, ids?: string[]): Promise<number> {
    const result = await this.prisma.notification.updateMany({
      where: {
        userId,
        readAt: null,
        dismissedAt: null,
        ...(ids && ids.length > 0 ? { id: { in: ids } } : {}),
      },
      data: { readAt: new Date() },
    });
    return result.count;
  }
}
