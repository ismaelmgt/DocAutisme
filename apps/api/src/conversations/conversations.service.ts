import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { LIVE_APPOINTMENT_STATUSES } from '@paps/shared';
import type {
  ConversationSummary,
  ConversationThread,
  MessageDto,
  SendMessageInput,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { mediaBaseUrl } from '../common/media-url';
import { ApiException } from '../common/api-error';
import { NotificationsService } from '../notifications/notifications.service';
import {
  toConversation,
  toMessage,
  type AppointmentRow,
  type ConversationRow,
  type MessageRow,
} from './conversations.serializer';

const CONVERSATION_INCLUDE = {
  parent: { select: { id: true, displayName: true } },
  specialist: {
    select: {
      id: true,
      displayName: true,
      specialization: true,
      city: true,
      avatarKey: true,
      ownerId: true,
    },
  },
} satisfies Prisma.ConversationInclude;

/** Premier fragment lisible d'un message, pour l'annoncer sans le recopier. */
function excerpt(content: string, max = 120): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const MESSAGE_INCLUDE = {
  sender: { select: { id: true, displayName: true } },
  appointment: { include: { child: true } },
} satisfies Prisma.MessageInclude;

/** Rôle de l'utilisateur courant DANS un fil donné — rien à voir avec son rôle global. */
type Side = 'PARENT' | 'PRO';

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  private get mediaBaseUrl(): string {
    return mediaBaseUrl(this.config);
  }

  // ── Accès ──────────────────────────────────────────────────────────────────

  /**
   * Un fil a exactement deux parties : le parent qui l'a ouvert, et le
   * professionnel propriétaire de la fiche. Toute autre identité reçoit un 404
   * et non un 403 : révéler qu'un fil existe entre deux tiers est déjà une fuite.
   */
  private async participantOf(
    conversationId: string,
    userId: string,
  ): Promise<{ conversation: ConversationRow; side: Side }> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: CONVERSATION_INCLUDE,
    });
    if (!conversation) throw ApiException.notFound('Conversation introuvable');

    if (conversation.parentId === userId) return { conversation, side: 'PARENT' };
    if (conversation.specialist.ownerId === userId) return { conversation, side: 'PRO' };
    throw ApiException.notFound('Conversation introuvable');
  }

  /**
   * Côté parent, écrire suppose d'avoir débloqué les coordonnées. C'est la
   * contrepartie du paiement : la messagerie n'est pas un contournement gratuit
   * du paywall. Le professionnel, lui, répond toujours librement — on ne fait
   * pas payer quelqu'un pour répondre à une famille.
   */
  /**
   * Droit d'écrire au praticien.
   *
   * Plus rien à acheter : tout parent connecté peut écrire à un praticien en
   * activité. La seule garde qui subsiste est celle du fil lui-même — on
   * n'écrit que dans ses propres conversations.
   */
  private async assertMayWrite(specialistId: string, _userId: string, side: Side): Promise<void> {
    if (side === 'PRO') return;
    const specialist = await this.prisma.specialist.findFirst({
      where: { id: specialistId, status: 'ACTIVE', deletedAt: null },
      select: { id: true },
    });
    if (!specialist) throw ApiException.notFound('Praticien introuvable');
  }

  // ── Lecture ────────────────────────────────────────────────────────────────

  async list(userId: string): Promise<ConversationSummary[]> {
    const conversations = await this.prisma.conversation.findMany({
      where: { OR: [{ parentId: userId }, { specialist: { ownerId: userId } }] },
      include: CONVERSATION_INCLUDE,
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });
    if (conversations.length === 0) return [];

    const ids = conversations.map((c) => c.id);

    const [lastMessages, unread, appointments] = await Promise.all([
      this.prisma.message.findMany({
        where: { conversationId: { in: ids } },
        include: MESSAGE_INCLUDE,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.message.groupBy({
        by: ['conversationId'],
        // Un message non lu est un message reçu : ceux qu'on a envoyés
        // soi-même ne doivent jamais gonfler la pastille.
        where: { conversationId: { in: ids }, readAt: null, senderId: { not: userId } },
        _count: { _all: true },
      }),
      // Le rendez-vous n'appartient plus au fil : il se rattache au couple
      // (parent, praticien), que la conversation porte déjà.
      this.prisma.appointment.findMany({
        where: {
          OR: conversations.map((c) => ({ parentId: c.parentId, specialistId: c.specialistId })),
          status: { in: [...LIVE_APPOINTMENT_STATUSES] },
        },
        include: { child: true },
        orderBy: { startsAt: 'asc' },
      }),
    ]);

    const lastByConversation = new Map<string, MessageRow>();
    for (const message of lastMessages) {
      if (!lastByConversation.has(message.conversationId)) {
        lastByConversation.set(message.conversationId, message);
      }
    }
    const unreadByConversation = new Map<string, number>(
      unread.map((row) => [row.conversationId, row._count._all]),
    );
    // Le plus proche à venir, par couple parent/praticien.
    const appointmentByPair = new Map<string, AppointmentRow>();
    for (const appointment of appointments) {
      const key = `${appointment.parentId}:${appointment.specialistId}`;
      if (!appointmentByPair.has(key)) appointmentByPair.set(key, appointment);
    }

    return conversations.map((conversation) =>
      toConversation(conversation, userId, {
        lastMessage: lastByConversation.get(conversation.id) ?? null,
        unreadCount: unreadByConversation.get(conversation.id) ?? 0,
        appointment:
          appointmentByPair.get(`${conversation.parentId}:${conversation.specialistId}`) ?? null,
        mediaBaseUrl: this.mediaBaseUrl,
      }),
    );
  }

  async thread(conversationId: string, userId: string): Promise<ConversationThread> {
    const { conversation } = await this.participantOf(conversationId, userId);

    const messages = await this.prisma.message.findMany({
      where: { conversationId },
      include: MESSAGE_INCLUDE,
      orderBy: { createdAt: 'asc' },
      take: 300,
    });

    // Ouvrir le fil vaut lecture : on marque en même temps qu'on sert.
    await this.prisma.message.updateMany({
      where: { conversationId, readAt: null, senderId: { not: userId } },
      data: { readAt: new Date() },
    });

    const appointment = await this.prisma.appointment.findFirst({
      where: {
        parentId: conversation.parentId,
        specialistId: conversation.specialistId,
        status: { in: [...LIVE_APPOINTMENT_STATUSES] },
      },
      include: { child: true },
      orderBy: { startsAt: 'asc' },
    });

    return {
      conversation: toConversation(conversation, userId, {
        lastMessage: messages.at(-1) ?? null,
        unreadCount: 0,
        appointment,
        mediaBaseUrl: this.mediaBaseUrl,
      }),
      messages: messages.map((message) => toMessage(message, userId)),
    };
  }

  // ── Écriture ───────────────────────────────────────────────────────────────

  /**
   * Ouvre le fil avec un praticien, ou rend celui qui existe déjà.
   *
   * Réserver ouvre un fil, mais un parent peut vouloir poser une question
   * avant de prendre rendez-vous : sans ce point d'entrée, la messagerie
   * ne serait plus atteignable que par une réservation.
   */
  async openWith(specialistId: string, parentId: string): Promise<ConversationThread> {
    const specialist = await this.prisma.specialist.findFirst({
      where: { id: specialistId, status: 'ACTIVE', deletedAt: null },
      select: { id: true },
    });
    if (!specialist) throw ApiException.notFound('Praticien introuvable');
    await this.assertMayWrite(specialistId, parentId, 'PARENT');

    const conversation = await this.prisma.conversation.upsert({
      where: { parentId_specialistId: { parentId, specialistId } },
      create: { parentId, specialistId },
      update: {},
    });
    return this.thread(conversation.id, parentId);
  }

  async sendMessage(
    conversationId: string,
    userId: string,
    input: SendMessageInput,
  ): Promise<MessageDto> {
    const { conversation, side } = await this.participantOf(conversationId, userId);
    await this.assertMayWrite(conversation.specialistId, userId, side);

    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: { conversationId, senderId: userId, content: input.content, kind: 'TEXT' },
        include: MESSAGE_INCLUDE,
      });
      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: created.createdAt },
      });
      return created;
    });

    // Le destinataire est l'autre côté du fil, jamais l'auteur.
    const recipientId =
      side === 'PARENT' ? conversation.specialist.ownerId : conversation.parentId;
    const authorName =
      side === 'PARENT' ? conversation.parent.displayName : conversation.specialist.displayName;
    if (recipientId) {
      await this.notifications.notify({
        userId: recipientId,
        kind: 'MESSAGE_RECEIVED',
        title: `Message de ${authorName}`,
        // Un extrait suffit : le contenu médical n'a pas à sortir de l'application.
        body: excerpt(input.content),
        targetType: 'CONVERSATION',
        targetId: conversationId,
      });
    }

    return toMessage(message, userId);
  }

  /**
   * Demande de rendez-vous : ouvre le fil s'il n'existe pas encore, et y dépose
   * un message structuré. C'est le formulaire qui transforme un déblocage payant
   * en rendez-vous — sans lui, le parent n'a qu'un numéro de téléphone.
   */
  async unreadCount(userId: string): Promise<{ unread: number }> {
    const unread = await this.prisma.message.count({
      where: {
        readAt: null,
        senderId: { not: userId },
        conversation: { OR: [{ parentId: userId }, { specialist: { ownerId: userId } }] },
      },
    });
    return { unread };
  }

  // ── Interne ────────────────────────────────────────────────────────────────

  async hasExchanged(parentId: string, specialistId: string): Promise<boolean> {
    const count = await this.prisma.conversation.count({ where: { parentId, specialistId } });
    return count > 0;
  }
}
