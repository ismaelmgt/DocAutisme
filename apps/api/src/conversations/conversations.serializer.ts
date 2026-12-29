import type { Prisma } from '@prisma/client';
import {
  SPECIALIZATION_LABELS,
  type AppointmentDto,
  type ConversationSummary,
  type MessageDto,
} from '@paps/shared';

export type AppointmentRow = Prisma.AppointmentGetPayload<{
  include: { child: true };
}>;

export type MessageRow = Prisma.MessageGetPayload<{
  include: {
    sender: { select: { id: true; displayName: true } };
    appointment: { include: { child: true } };
  };
}>;

export type ConversationRow = Prisma.ConversationGetPayload<{
  include: {
    parent: { select: { id: true; displayName: true } };
    specialist: {
      select: {
        id: true;
        displayName: true;
        specialization: true;
        city: true;
        avatarKey: true;
        ownerId: true;
      };
    };
  };
}>;

/** Carte de rendez-vous déposée dans le fil : un rappel, pas un formulaire. */
export function toAppointment(row: AppointmentRow | null): AppointmentDto | null {
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    purpose: row.purpose,
    consultationType: row.consultationType,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toMessage(row: MessageRow, viewerId: string): MessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    kind: row.kind,
    senderId: row.senderId,
    senderDisplayName: row.sender.displayName,
    isMine: row.senderId === viewerId,
    content: row.content,
    appointment: toAppointment(row.appointment),
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Un fil n'a pas le même visage des deux côtés : le parent voit le praticien,
 * le praticien voit le parent. `counterpart` est toujours « l'autre », calculé
 * depuis l'identité de celui qui regarde — l'app n'a pas à faire ce choix.
 */
export function toConversation(
  row: ConversationRow,
  viewerId: string,
  options: {
    lastMessage: MessageRow | null;
    unreadCount: number;
    appointment: AppointmentRow | null;
    mediaBaseUrl: string;
  },
): ConversationSummary {
  const viewerIsParent = row.parentId === viewerId;

  const counterpart = viewerIsParent
    ? {
        id: row.specialist.id,
        displayName: row.specialist.displayName,
        subtitle: `${SPECIALIZATION_LABELS[row.specialist.specialization]} · ${row.specialist.city}`,
        avatarUrl: row.specialist.avatarKey
          ? `${options.mediaBaseUrl}/${row.specialist.avatarKey}`
          : null,
      }
    : {
        id: row.parent.id,
        displayName: row.parent.displayName,
        subtitle: 'Parent',
        avatarUrl: null,
      };

  return {
    id: row.id,
    counterpart,
    specialistId: row.specialistId,
    lastMessage: options.lastMessage ? toMessage(options.lastMessage, viewerId) : null,
    unreadCount: options.unreadCount,
    appointment: toAppointment(options.appointment),
    updatedAt: row.lastMessageAt.toISOString(),
  };
}
