import { Injectable, Logger } from '@nestjs/common';
import type { RelativeRole } from '@paps/shared';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { ApiException } from '../common/api-error';
import { PrismaService } from '../common/prisma.service';
import { MailService } from '../notifications/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CalendarService } from './calendar.service';
import { GoogleOAuthService } from './google-oauth.service';

/**
 * Âge du consentement numérique en France.
 *
 * RGPD article 8, transposé à l'article 45 de la loi Informatique et Libertés :
 * en dessous de 15 ans, un mineur ne consent pas seul au traitement de ses
 * données — l'accord conjoint du titulaire de l'autorité parentale est requis.
 * Google fixe d'ailleurs le même seuil pour un compte autonome en France.
 *
 * Conséquence concrète ici : on ne prétend pas faire « accepter » l'invitation
 * par un enfant de six ans. Le partage existe quand même, mais il vise alors un
 * adulte que le parent désigne — l'autre parent, un proche, un accompagnant.
 */
export const DIGITAL_CONSENT_AGE = 15;

/** Une invitation non acceptée n'a pas vocation à courir indéfiniment. */
const INVITE_TTL_DAYS = 30;

export function ageOn(birthDate: Date, at = new Date()): number {
  let age = at.getFullYear() - birthDate.getFullYear();
  const month = at.getMonth() - birthDate.getMonth();
  if (month < 0 || (month === 0 && at.getDate() < birthDate.getDate())) age -= 1;
  return age;
}

export interface ShareDto {
  id: string;
  childId: string;
  childFirstName: string;
  invitedEmail: string;
  invitedName: string | null;
  /** Qui est cette personne pour l'enfant : grand-parent, second parent… */
  invitedRole: RelativeRole | null;
  invitedPhone: string | null;
  status: string;
  createdAt: string;
  acceptedAt: string | null;
  expiresAt: string;
  /** L'invité a-t-il relié un agenda ? Sinon l'acceptation ne produit rien. */
  recipientHasCalendar: boolean;
}

@Injectable()
export class ChildShareService {
  private readonly logger = new Logger(ChildShareService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly calendar: CalendarService,
  ) {}

  /** Partages d'une fiche enfant, pour le parent qui la détient. */
  async forChild(userId: string, childId: string): Promise<ShareDto[]> {
    const child = await this.requireOwnChild(userId, childId);
    const rows = await this.prisma.childCalendarShare.findMany({
      where: { childId: child.id, status: { in: ['PENDING', 'ACCEPTED'] } },
      orderBy: { createdAt: 'desc' },
      include: {
        child: { select: { firstName: true } },
        acceptedBy: { select: { calendarLink: { select: { id: true } } } },
      },
    });
    return rows.map(row => this.toDto(row));
  }

  /** Fiches enfants dont je reçois les rendez-vous. */
  async receivedBy(userId: string): Promise<ShareDto[]> {
    const rows = await this.prisma.childCalendarShare.findMany({
      where: { acceptedById: userId, status: 'ACCEPTED' },
      orderBy: { acceptedAt: 'desc' },
      include: {
        child: { select: { firstName: true } },
        acceptedBy: { select: { calendarLink: { select: { id: true } } } },
      },
    });
    return rows.map(row => this.toDto(row));
  }

  /**
   * Invite une personne à recevoir les rendez-vous d'un enfant.
   *
   * Rien n'est synchronisé à ce stade : l'invitation est une proposition, et la
   * projection n'a lieu qu'après acceptation explicite par le destinataire.
   * C'est la même exigence que pour n'importe quel partage de donnée de santé —
   * l'accord ne se présume pas du fait qu'un parent ait saisi une adresse.
   */
  async invite(
    userId: string,
    childId: string,
    input: {
      email: string;
      name?: string;
      role?: RelativeRole;
      phone?: string;
      isChildOwnAccount?: boolean;
    },
  ): Promise<ShareDto> {
    const child = await this.requireOwnChild(userId, childId);
    const email = input.email.trim().toLowerCase();

    const inviter = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, displayName: true },
    });
    if (inviter?.email.toLowerCase() === email) {
      throw ApiException.validation('Vos propres rendez-vous sont déjà dans votre agenda.');
    }

    if (input.isChildOwnAccount) {
      const age = ageOn(child.birthDate);
      if (age < DIGITAL_CONSENT_AGE) {
        throw ApiException.validation(
          `${child.firstName} a ${age} ans : en dessous de ${DIGITAL_CONSENT_AGE} ans, un enfant ne peut pas `
          + 'consentir seul à ce partage, et Google n’autorise pas de compte autonome. '
          + 'Invitez plutôt l’autre parent ou un proche.',
        );
      }
    }

    const already = await this.prisma.childCalendarShare.findFirst({
      where: { childId: child.id, invitedEmail: email, status: { in: ['PENDING', 'ACCEPTED'] } },
      select: { id: true, status: true },
    });
    if (already) {
      throw ApiException.validation(
        already.status === 'ACCEPTED'
          ? 'Cette personne reçoit déjà les rendez-vous de cet enfant.'
          : 'Une invitation est déjà en attente pour cette adresse.',
      );
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000);

    const share = await this.prisma.childCalendarShare.create({
      data: {
        childId: child.id,
        invitedById: userId,
        invitedEmail: email,
        invitedName: input.name?.trim() || null,
        invitedRole: input.role ?? null,
        invitedPhone: input.phone?.trim() || null,
        tokenHash: GoogleOAuthService.hashToken(token),
        expiresAt,
      },
      include: {
        child: { select: { firstName: true } },
        acceptedBy: { select: { calendarLink: { select: { id: true } } } },
      },
    });

    const link = `${this.config.get<string>('PUBLIC_APP_URL')}/partage-agenda/${token}`;
    await this.mail.send({
      to: email,
      subject: `${inviter?.displayName ?? 'Un parent'} partage avec vous l’agenda de ${child.firstName}`,
      text: [
        `Bonjour${input.name ? ` ${input.name}` : ''},`,
        '',
        `${inviter?.displayName ?? 'Un parent'} souhaite que les rendez-vous de ${child.firstName} `
        + 'apparaissent dans votre agenda.',
        '',
        'Rien n’est partagé tant que vous n’avez pas accepté. Si vous acceptez, vous verrez '
        + 'la date, le praticien et le type de consultation — rien d’autre du dossier de l’enfant.',
        '',
        `Pour accepter : ${link}`,
        '',
        `Cette invitation expire le ${expiresAt.toLocaleDateString('fr-FR')}.`,
        'Si vous n’attendiez pas ce message, ignorez-le : sans action de votre part, rien ne se passe.',
      ].join('\n'),
    });

    return this.toDto(share);
  }

  /** Acceptation par le destinataire, connecté à son propre compte. */
  async accept(userId: string, token: string): Promise<ShareDto> {
    const share = await this.findByToken(token);

    if (share.invitedById === userId) {
      throw ApiException.validation('Vous ne pouvez pas accepter votre propre invitation.');
    }

    const updated = await this.prisma.childCalendarShare.update({
      where: { id: share.id },
      data: { status: 'ACCEPTED', acceptedById: userId, acceptedAt: new Date() },
      include: {
        child: { select: { firstName: true } },
        acceptedBy: { select: { displayName: true, calendarLink: { select: { id: true } } } },
      },
    });

    await this.notifications.notify({
      userId: share.invitedById,
      kind: 'CALENDAR_SHARE_ACCEPTED',
      title: 'Partage d’agenda accepté',
      body: `${updated.acceptedBy?.displayName ?? share.invitedEmail} reçoit désormais les rendez-vous de ${updated.child.firstName}.`,
    });

    // La projection suit l'acceptation, jamais l'invitation.
    await this.calendar.syncShare(share.id);

    return this.toDto(updated);
  }

  async decline(token: string): Promise<void> {
    const share = await this.findByToken(token);
    await this.prisma.childCalendarShare.update({
      where: { id: share.id },
      data: { status: 'DECLINED', declinedAt: new Date() },
    });
    await this.notifications.notify({
      userId: share.invitedById,
      kind: 'CALENDAR_SHARE_DECLINED',
      title: 'Partage d’agenda refusé',
      body: `${share.invitedEmail} n’a pas souhaité recevoir les rendez-vous de ${share.child.firstName}.`,
    });
  }

  /**
   * Révocation, par le parent qui détient la fiche ou par le destinataire.
   *
   * Les deux doivent pouvoir couper : le parent parce que c'est sa fiche, le
   * destinataire parce qu'on ne force personne à garder des rendez-vous dans
   * son agenda.
   */
  async revoke(userId: string, shareId: string): Promise<void> {
    const share = await this.prisma.childCalendarShare.findUnique({ where: { id: shareId } });
    if (!share) throw ApiException.notFound('Partage introuvable');
    if (share.invitedById !== userId && share.acceptedById !== userId) {
      throw ApiException.forbidden('Ce partage ne vous concerne pas');
    }

    // Les événements partent avant la ligne : après, on ne saurait plus
    // lesquels retirer.
    await this.calendar.removeShareEvents(shareId);
    await this.prisma.childCalendarShare.update({
      where: { id: shareId },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
  }

  /** Aperçu public d'une invitation, avant que le destinataire se connecte. */
  async preview(token: string): Promise<{ childFirstName: string; inviterName: string; invitedEmail: string }> {
    const share = await this.findByToken(token);
    const inviter = await this.prisma.user.findUnique({
      where: { id: share.invitedById },
      select: { displayName: true },
    });
    return {
      childFirstName: share.child.firstName,
      inviterName: inviter?.displayName ?? 'Un parent',
      invitedEmail: share.invitedEmail,
    };
  }

  private async findByToken(token: string) {
    const share = await this.prisma.childCalendarShare.findUnique({
      where: { tokenHash: GoogleOAuthService.hashToken(token) },
      include: { child: { select: { firstName: true } } },
    });
    if (!share) throw ApiException.notFound('Cette invitation n’existe pas ou plus');
    if (share.status === 'REVOKED') throw ApiException.validation('Ce partage a été retiré.');
    if (share.status === 'ACCEPTED') throw ApiException.validation('Cette invitation a déjà été acceptée.');
    if (share.status === 'DECLINED') throw ApiException.validation('Cette invitation a déjà été refusée.');
    if (share.expiresAt < new Date()) {
      await this.prisma.childCalendarShare.update({
        where: { id: share.id },
        data: { status: 'EXPIRED' },
      });
      throw ApiException.validation('Cette invitation a expiré. Demandez-en une nouvelle.');
    }
    return share;
  }

  private async requireOwnChild(userId: string, childId: string) {
    const child = await this.prisma.child.findFirst({
      where: { id: childId, parentId: userId, deletedAt: null },
      select: { id: true, firstName: true, birthDate: true },
    });
    if (!child) throw ApiException.notFound('Fiche enfant introuvable');
    return child;
  }

  private toDto(row: {
    id: string;
    childId: string;
    child: { firstName: string };
    invitedEmail: string;
    invitedName: string | null;
    invitedRole: RelativeRole | null;
    invitedPhone: string | null;
    status: string;
    createdAt: Date;
    acceptedAt: Date | null;
    expiresAt: Date;
    acceptedBy?: { calendarLink?: { id: string } | null } | null;
  }): ShareDto {
    return {
      id: row.id,
      childId: row.childId,
      childFirstName: row.child.firstName,
      invitedEmail: row.invitedEmail,
      invitedName: row.invitedName,
      invitedRole: row.invitedRole,
      invitedPhone: row.invitedPhone,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt.toISOString(),
      recipientHasCalendar: Boolean(row.acceptedBy?.calendarLink),
    };
  }
}
