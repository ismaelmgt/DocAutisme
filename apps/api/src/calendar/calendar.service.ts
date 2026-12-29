import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { CalendarLink } from '@prisma/client';
import { ApiException } from '../common/api-error';
import { CryptoService } from '../common/crypto.service';
import { PrismaService } from '../common/prisma.service';
import { GoogleCalendarService, type CalendarEventInput } from './google-calendar.service';
import { GoogleOAuthService, SIGN_IN_SCOPES } from './google-oauth.service';
import { packSealed, unpackSealed } from './sealed-token';

/** Durée de validité du jeton d'état du parcours de consentement. */
const STATE_TTL_MS = 10 * 60 * 1000;

/**
 * Statuts qui retirent le rendez-vous de l'agenda.
 *
 * Un rendez-vous annulé, refusé ou déplacé n'a plus lieu : le laisser encombre
 * la journée de quelqu'un qui croira l'avoir. Google masque d'ailleurs un
 * événement « cancelled », donc autant le supprimer franchement. Un rendez-vous
 * honoré ou manqué reste, lui : il a eu lieu, il fait partie de l'historique.
 */
const DEAD_STATUSES = new Set(['DECLINED', 'CANCELLED_BY_PARENT', 'CANCELLED_BY_PRO', 'RESCHEDULED']);

const TYPE_LABELS: Record<string, string> = {
  CABINET: 'Au cabinet',
  VISIO: 'En visioconsultation',
  DOMICILE: 'À domicile',
};

export interface CalendarStatus {
  /** Le serveur a-t-il des identifiants Google ? Sinon, masquer le bouton. */
  configured: boolean;
  linked: boolean;
  googleEmail: string | null;
  syncEnabled: boolean;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  /** Nombre de rendez-vous actuellement présents dans l'agenda. */
  syncedCount: number;
}

@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);
  /**
   * Jetons d'accès en mémoire. Ils vivent une heure et se regagnent à tout
   * moment depuis le jeton de rafraîchissement : les écrire en base ajouterait
   * un second secret à protéger sans rien apporter.
   */
  private readonly accessTokens = new Map<string, { token: string; expiresAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
    private readonly oauth: GoogleOAuthService,
    private readonly google: GoogleCalendarService,
  ) {}

  // ─── État et cycle de vie du lien ─────────────────────────────────────────

  async status(userId: string): Promise<CalendarStatus> {
    const link = await this.prisma.calendarLink.findUnique({ where: { userId } });
    const syncedCount = link
      ? await this.prisma.calendarEvent.count({
          where: { calendarLinkId: link.id, removedAt: null, externalEventId: { not: null } },
        })
      : 0;

    return {
      configured: this.oauth.configured,
      linked: link !== null,
      googleEmail: link?.googleEmail ?? null,
      syncEnabled: link?.syncEnabled ?? false,
      connectedAt: link?.connectedAt.toISOString() ?? null,
      lastSyncedAt: link?.lastSyncedAt?.toISOString() ?? null,
      lastSyncError: link?.lastSyncError ?? null,
      syncedCount,
    };
  }

  /**
   * Ouvre le parcours de consentement.
   *
   * L'état est signé plutôt que rangé en base : il ne vaut que dix minutes et
   * ne dit rien d'autre que « ce retour appartient à cet utilisateur ». Une
   * table pour cela vivrait surtout de lignes périmées.
   */
  linkUrl(userId: string, redirectUri: string): { url: string; state: string } {
    const state = this.signState(userId);
    const url = this.oauth.consentUrl({
      redirectUri,
      state,
      scopes: [...SIGN_IN_SCOPES, this.oauth.calendarScope],
    });
    return { url, state };
  }

  async completeLink(
    userId: string,
    input: { code: string; state: string; redirectUri: string },
  ): Promise<CalendarStatus> {
    this.verifyState(input.state, userId);

    const tokens = await this.oauth.exchangeCode(input.code, input.redirectUri);
    if (!tokens.refreshToken) {
      // Google ne redonne un jeton de rafraîchissement qu'avec le consentement
      // explicite ; sans lui, la synchronisation mourrait dans l'heure.
      throw ApiException.validation(
        'Google n’a pas accordé d’autorisation durable. Recommencez en acceptant l’accès à l’agenda.',
      );
    }
    if (!tokens.idToken) {
      throw ApiException.validation('Google n’a pas communiqué l’identité du compte.');
    }
    const identity = await this.oauth.verifyIdToken(tokens.idToken);

    // Un même compte Google ne peut pas alimenter deux comptes de l'application :
    // les deux écriraient dans le même agenda, chacun ignorant l'autre.
    const taken = await this.prisma.calendarLink.findFirst({
      where: { googleSubject: identity.subject, userId: { not: userId } },
      select: { id: true },
    });
    if (taken) {
      throw ApiException.validation('Ce compte Google est déjà relié à un autre compte Doc Autiste.');
    }

    // Prisma attend un `Uint8Array` adossé à un `ArrayBuffer` : un `Buffer`
    // Node peut reposer sur un `SharedArrayBuffer`, que le type refuse.
    const sealed = new Uint8Array(packSealed(this.crypto.seal(Buffer.from(tokens.refreshToken, 'utf8'))));

    const link = await this.prisma.calendarLink.upsert({
      where: { userId },
      create: {
        userId,
        googleEmail: identity.email,
        googleSubject: identity.subject,
        refreshTokenSealed: sealed,
        syncEnabled: true,
      },
      update: {
        googleEmail: identity.email,
        googleSubject: identity.subject,
        refreshTokenSealed: sealed,
        syncEnabled: true,
        lastSyncError: null,
        // Changer de compte Google repart de zéro : l'agenda de l'ancien compte
        // ne nous appartient plus, et son identifiant ne veut plus rien dire.
        calendarId: null,
      },
    });
    this.accessTokens.set(link.id, { token: tokens.accessToken, expiresAt: tokens.expiresAt.getTime() });

    await this.syncAllFor(userId);
    return this.status(userId);
  }

  /**
   * Dissocie l'agenda.
   *
   * Supprime l'agenda dédié chez Google, révoque le jeton, puis efface la ligne.
   * Aucune de ces étapes ne peut faire échouer la suivante : si Google est
   * injoignable, l'utilisateur a quand même demandé à partir, et le refuser
   * l'enfermerait dans un lien qu'il ne veut plus.
   */
  async unlink(userId: string): Promise<CalendarStatus> {
    const link = await this.prisma.calendarLink.findUnique({ where: { userId } });
    if (!link) return this.status(userId);

    let refreshToken: string | null = null;
    try {
      refreshToken = this.readRefreshToken(link);
    } catch (error) {
      this.logger.warn(`Jeton illisible à la dissociation : ${(error as Error).message}`);
    }

    if (refreshToken) {
      try {
        if (link.calendarId) {
          const accessToken = await this.accessTokenFor(link, refreshToken);
          await this.google.deleteCalendar(accessToken, link.calendarId);
        }
      } catch (error) {
        this.logger.warn(`Agenda dédié non supprimé : ${(error as Error).message}`);
      }
      await this.oauth.revoke(refreshToken);
    }

    this.accessTokens.delete(link.id);
    // La cascade emporte les `CalendarEvent` : les événements n'existent plus
    // chez Google, garder leurs identifiants n'aurait aucun sens.
    await this.prisma.calendarLink.delete({ where: { id: link.id } });
    return this.status(userId);
  }

  async setSyncEnabled(userId: string, enabled: boolean): Promise<CalendarStatus> {
    const link = await this.requireLink(userId);
    await this.prisma.calendarLink.update({ where: { id: link.id }, data: { syncEnabled: enabled } });
    if (enabled) await this.syncAllFor(userId);
    else await this.removeAllFor(link, { tombstone: false });
    return this.status(userId);
  }

  // ─── Projection des rendez-vous ───────────────────────────────────────────

  /**
   * Projette un rendez-vous dans tous les agendas concernés.
   *
   * Ne lève jamais : une panne d'agenda ne doit pas annuler la réservation qui
   * vient d'aboutir, ni empêcher un praticien de confirmer. Même principe que
   * pour les notifications.
   */
  async syncAppointment(appointmentId: string): Promise<void> {
    try {
      await this.projectAppointment(appointmentId);
    } catch (error) {
      this.logger.warn(`Synchronisation du rendez-vous ${appointmentId} échouée : ${(error as Error).message}`);
    }
  }

  /** Retire un rendez-vous d'un agenda, sans le remettre à la synchronisation suivante. */
  async desyncAppointment(userId: string, appointmentId: string): Promise<void> {
    const link = await this.requireLink(userId);
    const existing = await this.prisma.calendarEvent.findUnique({
      where: { appointmentId_calendarLinkId: { appointmentId, calendarLinkId: link.id } },
    });
    if (!existing) {
      // Jamais synchronisé : on pose quand même la pierre tombale, sinon le
      // refus de l'utilisateur serait effacé par la prochaine projection.
      await this.assertMaySee(userId, appointmentId);
      await this.prisma.calendarEvent.create({
        data: { appointmentId, calendarLinkId: link.id, removedAt: new Date() },
      });
      return;
    }

    if (existing.externalEventId && link.calendarId) {
      try {
        const accessToken = await this.accessTokenFor(link);
        await this.google.deleteEvent(accessToken, link.calendarId, existing.externalEventId);
      } catch (error) {
        this.logger.warn(`Événement non retiré chez Google : ${(error as Error).message}`);
      }
    }
    await this.prisma.calendarEvent.update({
      where: { id: existing.id },
      data: { externalEventId: null, removedAt: new Date() },
    });
  }

  /** Annule une désynchronisation : le rendez-vous revient dans l'agenda. */
  async resyncAppointment(userId: string, appointmentId: string): Promise<void> {
    const link = await this.requireLink(userId);
    await this.prisma.calendarEvent.deleteMany({
      where: { appointmentId, calendarLinkId: link.id, removedAt: { not: null } },
    });
    await this.projectAppointment(appointmentId);
  }

  /** Rejoue tous les rendez-vous à venir d'un compte. */
  async syncAllFor(userId: string): Promise<number> {
    const link = await this.prisma.calendarLink.findUnique({ where: { userId } });
    if (!link || !link.syncEnabled) return 0;

    const ids = await this.appointmentIdsFor(userId);
    let done = 0;
    for (const id of ids) {
      try {
        await this.projectAppointment(id);
        done += 1;
      } catch (error) {
        this.logger.warn(`Rendez-vous ${id} non synchronisé : ${(error as Error).message}`);
      }
    }
    await this.prisma.calendarLink.update({
      where: { id: link.id },
      data: { lastSyncedAt: new Date(), lastSyncError: null },
    });
    return done;
  }

  /** Retire tous les événements d'un lien, à la suspension ou à la révocation. */
  private async removeAllFor(link: CalendarLink, options: { tombstone: boolean }): Promise<void> {
    const events = await this.prisma.calendarEvent.findMany({
      where: { calendarLinkId: link.id, externalEventId: { not: null } },
    });
    if (events.length > 0 && link.calendarId) {
      try {
        const accessToken = await this.accessTokenFor(link);
        for (const event of events) {
          if (event.externalEventId) {
            await this.google.deleteEvent(accessToken, link.calendarId, event.externalEventId);
          }
        }
      } catch (error) {
        this.logger.warn(`Retrait en masse incomplet : ${(error as Error).message}`);
      }
    }
    if (options.tombstone) {
      await this.prisma.calendarEvent.updateMany({
        where: { calendarLinkId: link.id },
        data: { externalEventId: null, removedAt: new Date() },
      });
    } else {
      // Suspension : on oublie les événements sans marquer de refus, pour que
      // la reprise les recrée tous.
      await this.prisma.calendarEvent.deleteMany({
        where: { calendarLinkId: link.id, removedAt: null },
      });
    }
  }

  /** Retire les événements produits par un partage révoqué, et eux seuls. */
  async removeShareEvents(shareId: string): Promise<void> {
    const events = await this.prisma.calendarEvent.findMany({
      where: { shareId, externalEventId: { not: null } },
      include: { calendarLink: true },
    });
    for (const event of events) {
      if (!event.externalEventId || !event.calendarLink.calendarId) continue;
      try {
        const accessToken = await this.accessTokenFor(event.calendarLink);
        await this.google.deleteEvent(accessToken, event.calendarLink.calendarId, event.externalEventId);
      } catch (error) {
        this.logger.warn(`Événement de partage non retiré : ${(error as Error).message}`);
      }
    }
    await this.prisma.calendarEvent.deleteMany({ where: { shareId } });
  }

  /** Projette tous les rendez-vous d'un enfant, à l'acceptation d'un partage. */
  async syncShare(shareId: string): Promise<void> {
    const share = await this.prisma.childCalendarShare.findUnique({ where: { id: shareId } });
    if (!share || share.status !== 'ACCEPTED' || !share.acceptedById) return;

    const appointments = await this.prisma.appointment.findMany({
      where: { childId: share.childId, startsAt: { gte: new Date() } },
      select: { id: true },
    });
    for (const appointment of appointments) {
      await this.syncAppointment(appointment.id);
    }
  }

  // ─── Rouages ──────────────────────────────────────────────────────────────

  /**
   * Écrit un rendez-vous dans chaque agenda qui doit le voir.
   *
   * Trois familles de destinataires : le parent, le praticien, et les personnes
   * à qui la fiche de l'enfant a été partagée. Chacune reçoit son propre
   * événement, avec le libellé qui la concerne.
   */
  private async projectAppointment(appointmentId: string): Promise<void> {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        specialist: { select: { ownerId: true, displayName: true, title: true, addressLine: true, city: true, postalCode: true } },
        child: { select: { firstName: true } },
      },
    });
    if (!appointment) return;

    if (DEAD_STATUSES.has(appointment.status)) {
      await this.withdrawAppointment(appointmentId);
      return;
    }

    const shares = appointment.childId
      ? await this.prisma.childCalendarShare.findMany({
          where: { childId: appointment.childId, status: 'ACCEPTED', acceptedById: { not: null } },
          select: { id: true, acceptedById: true },
        })
      : [];

    const audience: { userId: string; asPractitioner: boolean; shareId: string | null }[] = [
      { userId: appointment.parentId, asPractitioner: false, shareId: null },
      { userId: appointment.specialist.ownerId, asPractitioner: true, shareId: null },
      ...shares.map(share => ({ userId: share.acceptedById!, asPractitioner: false, shareId: share.id })),
    ];

    for (const member of audience) {
      const link = await this.prisma.calendarLink.findUnique({ where: { userId: member.userId } });
      if (!link || !link.syncEnabled) continue;

      const existing = await this.prisma.calendarEvent.findUnique({
        where: { appointmentId_calendarLinkId: { appointmentId, calendarLinkId: link.id } },
      });
      // Pierre tombale : l'utilisateur a retiré ce rendez-vous à la main.
      if (existing?.removedAt) continue;

      const input = this.eventFor(appointment, member.asPractitioner);

      try {
        const accessToken = await this.accessTokenFor(link);
        const calendarId = await this.ensureCalendar(link, accessToken);

        if (existing?.externalEventId) {
          const patched = await this.google.patchEvent(accessToken, calendarId, existing.externalEventId, input);
          if (patched) {
            await this.prisma.calendarEvent.update({
              where: { id: existing.id },
              data: { syncedAt: new Date() },
            });
            continue;
          }
          // Disparu chez Google : on le recrée plutôt que de laisser un trou.
        }

        const eventId = await this.google.insertEvent(accessToken, calendarId, input);
        await this.prisma.calendarEvent.upsert({
          where: { appointmentId_calendarLinkId: { appointmentId, calendarLinkId: link.id } },
          create: {
            appointmentId,
            calendarLinkId: link.id,
            externalEventId: eventId,
            shareId: member.shareId,
          },
          update: { externalEventId: eventId, syncedAt: new Date(), shareId: member.shareId },
        });
      } catch (error) {
        const message = (error as Error).message;
        await this.prisma.calendarLink.update({
          where: { id: link.id },
          data: { lastSyncError: message.slice(0, 300) },
        });
        this.logger.warn(`Agenda de ${member.userId} non mis à jour : ${message}`);
      }
    }
  }

  /**
   * Contenu de l'événement.
   *
   * Volontairement sobre : prénom de l'enfant, type de consultation, praticien.
   * Jamais le diagnostic, jamais les besoins, jamais la note du parent. Ces
   * agendas partent chez un tiers, et l'information de santé d'un enfant n'a
   * rien à y faire au-delà du strict nécessaire pour reconnaître le rendez-vous.
   */
  private eventFor(
    appointment: {
      startsAt: Date;
      endsAt: Date;
      status: string;
      consultationType: string;
      specialist: { displayName: string; title: string; addressLine: string; city: string; postalCode: string };
      child: { firstName: string } | null;
    },
    asPractitioner: boolean,
  ): CalendarEventInput {
    const type = TYPE_LABELS[appointment.consultationType] ?? appointment.consultationType;
    const child = appointment.child?.firstName;

    const summary = asPractitioner
      ? [child ?? 'Consultation', type].join(' — ')
      : [appointment.specialist.displayName, child].filter(Boolean).join(' — ');

    const lines = [
      asPractitioner ? type : appointment.specialist.title,
      child && !asPractitioner ? `Pour ${child}` : null,
      appointment.status === 'PENDING' ? 'En attente de confirmation par le praticien.' : null,
      appointment.status === 'NO_SHOW' ? 'Absence constatée.' : null,
    ].filter(Boolean);

    return {
      summary: appointment.status === 'PENDING' ? `${summary} (à confirmer)` : summary,
      description: lines.join('\n'),
      location:
        appointment.consultationType === 'CABINET'
          ? `${appointment.specialist.addressLine}, ${appointment.specialist.postalCode} ${appointment.specialist.city}`
          : undefined,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
    };
  }

  /**
   * Retire un rendez-vous de tous les agendas où il figurait.
   *
   * Sans pierre tombale : ce n'est pas un refus de l'utilisateur mais la fin du
   * rendez-vous lui-même. Si par extraordinaire il revenait à la vie, il devrait
   * réapparaître.
   */
  private async withdrawAppointment(appointmentId: string): Promise<void> {
    const events = await this.prisma.calendarEvent.findMany({
      where: { appointmentId, externalEventId: { not: null } },
      include: { calendarLink: true },
    });
    for (const event of events) {
      if (!event.externalEventId || !event.calendarLink.calendarId) continue;
      try {
        const accessToken = await this.accessTokenFor(event.calendarLink);
        await this.google.deleteEvent(accessToken, event.calendarLink.calendarId, event.externalEventId);
      } catch (error) {
        this.logger.warn(`Événement non retiré : ${(error as Error).message}`);
      }
    }
    // Les pierres tombales survivent : un rendez-vous que l'utilisateur avait
    // retiré à la main ne doit pas revenir s'il est un jour resynchronisé.
    await this.prisma.calendarEvent.deleteMany({ where: { appointmentId, removedAt: null } });
  }

  private async ensureCalendar(link: CalendarLink, accessToken: string): Promise<string> {
    const calendarId = await this.google.ensureCalendar(accessToken, link.calendarId);
    if (calendarId !== link.calendarId) {
      await this.prisma.calendarLink.update({ where: { id: link.id }, data: { calendarId } });
    }
    return calendarId;
  }

  /** Rendez-vous à venir qu'un compte doit voir, à quelque titre que ce soit. */
  private async appointmentIdsFor(userId: string): Promise<string[]> {
    const from = new Date();
    const shares = await this.prisma.childCalendarShare.findMany({
      where: { acceptedById: userId, status: 'ACCEPTED' },
      select: { childId: true },
    });

    const rows = await this.prisma.appointment.findMany({
      where: {
        startsAt: { gte: from },
        OR: [
          { parentId: userId },
          { specialist: { ownerId: userId } },
          ...(shares.length > 0 ? [{ childId: { in: shares.map(s => s.childId) } }] : []),
        ],
      },
      select: { id: true },
      orderBy: { startsAt: 'asc' },
    });
    return rows.map(row => row.id);
  }

  private async assertMaySee(userId: string, appointmentId: string): Promise<void> {
    const ids = await this.appointmentIdsFor(userId);
    if (!ids.includes(appointmentId)) {
      throw ApiException.forbidden('Ce rendez-vous ne vous concerne pas');
    }
  }

  private async requireLink(userId: string): Promise<CalendarLink> {
    const link = await this.prisma.calendarLink.findUnique({ where: { userId } });
    if (!link) throw ApiException.notFound('Aucun agenda Google relié à ce compte');
    return link;
  }

  private readRefreshToken(link: CalendarLink): string {
    return this.crypto.open(unpackSealed(Buffer.from(link.refreshTokenSealed))).toString('utf8');
  }

  private async accessTokenFor(link: CalendarLink, knownRefreshToken?: string): Promise<string> {
    const cached = this.accessTokens.get(link.id);
    if (cached && cached.expiresAt > Date.now()) return cached.token;

    const refreshToken = knownRefreshToken ?? this.readRefreshToken(link);
    const tokens = await this.oauth.refreshAccessToken(refreshToken);
    this.accessTokens.set(link.id, { token: tokens.accessToken, expiresAt: tokens.expiresAt.getTime() });
    return tokens.accessToken;
  }

  // ─── État signé du parcours OAuth ─────────────────────────────────────────

  private signState(userId: string): string {
    const payload = Buffer.from(JSON.stringify({ u: userId, t: Date.now() })).toString('base64url');
    return `${payload}.${this.stateSignature(payload)}`;
  }

  private verifyState(state: string, userId: string): void {
    const [payload, signature] = state.split('.');
    if (!payload || !signature) throw ApiException.validation('Retour Google invalide');

    const expected = Buffer.from(this.stateSignature(payload));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw ApiException.validation('Retour Google invalide');
    }

    let decoded: { u?: string; t?: number };
    try {
      decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      throw ApiException.validation('Retour Google invalide');
    }
    if (decoded.u !== userId) throw ApiException.forbidden('Ce retour Google concerne un autre compte');
    if (!decoded.t || Date.now() - decoded.t > STATE_TTL_MS) {
      throw ApiException.validation('Le lien Google a expiré, recommencez');
    }
  }

  private stateSignature(payload: string): string {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_ACCESS_SECRET'))
      .update(payload)
      .digest('base64url');
  }
}
