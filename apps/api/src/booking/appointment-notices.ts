import type { NotifyInput } from '../notifications/notifications.service';

/** Ce que l'on sait d'un rendez-vous au moment de prévenir quelqu'un. */
export interface NoticeSubject {
  id: string;
  startsAt: Date;
  parent: { id: string; displayName: string };
  specialist: { ownerId: string | null; displayName: string };
}

/** « mardi 22 septembre à 09:00 », tel qu'on le dirait au téléphone. */
export function whenLabel(date: Date): string {
  return date.toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });
}

function toParent(subject: NoticeSubject, rest: Omit<NotifyInput, 'userId'>): NotifyInput {
  return { userId: subject.parent.id, ...rest };
}

function toPro(subject: NoticeSubject, rest: Omit<NotifyInput, 'userId'>): NotifyInput[] {
  // Une fiche sans titulaire (compte supprimé) n'a personne à prévenir.
  return subject.specialist.ownerId
    ? [{ userId: subject.specialist.ownerId, ...rest }]
    : [];
}

/**
 * Libellés des notifications liées à un rendez-vous.
 *
 * Composés côté serveur, en une seule place : un même événement ne doit pas se
 * raconter de deux façons selon le module qui l'annonce.
 */
/**
 * Motif tel qu'on l'ajoute à un message.
 *
 * Un motif saisi à la main se termine souvent déjà par un point ou un point
 * d'exclamation ; en rajouter un produit « … replanifier.. » dans la
 * notification comme dans le courriel.
 */
function motif(reason: string | null): string {
  const texte = reason?.trim();
  if (!texte) return '';
  return /[.!?…]$/.test(texte) ? ` Motif : ${texte}` : ` Motif : ${texte}.`;
}

export const appointmentNotices = {
  requested(subject: NoticeSubject): NotifyInput[] {
    return toPro(subject, {
      kind: 'APPOINTMENT_REQUESTED',
      title: 'Nouvelle demande de rendez-vous',
      body: `${subject.parent.displayName} demande un rendez-vous ${whenLabel(subject.startsAt)}. Confirmez-le ou proposez un autre créneau.`,
      targetType: 'APPOINTMENT',
      targetId: subject.id,
    });
  },

  booked(subject: NoticeSubject): NotifyInput[] {
    return toPro(subject, {
      kind: 'APPOINTMENT_CONFIRMED',
      title: 'Nouveau rendez-vous',
      body: `${subject.parent.displayName} a réservé ${whenLabel(subject.startsAt)}.`,
      targetType: 'APPOINTMENT',
      targetId: subject.id,
    });
  },

  confirmed(subject: NoticeSubject): NotifyInput[] {
    return [
      toParent(subject, {
        kind: 'APPOINTMENT_CONFIRMED',
        title: 'Rendez-vous confirmé',
        body: `${subject.specialist.displayName} confirme votre rendez-vous ${whenLabel(subject.startsAt)}.`,
        targetType: 'APPOINTMENT',
        targetId: subject.id,
      }),
    ];
  },

  declined(subject: NoticeSubject, reason: string | null): NotifyInput[] {
    return [
      toParent(subject, {
        kind: 'APPOINTMENT_DECLINED',
        title: 'Demande déclinée',
        body:
          `${subject.specialist.displayName} ne peut pas vous recevoir ${whenLabel(subject.startsAt)}.` +
          motif(reason) +
          ' Un autre créneau est peut-être libre.',
        targetType: 'APPOINTMENT',
        targetId: subject.id,
      }),
    ];
  },

  cancelledByPro(subject: NoticeSubject, reason: string | null): NotifyInput[] {
    return [
      toParent(subject, {
        kind: 'APPOINTMENT_CANCELLED',
        title: 'Rendez-vous annulé',
        body:
          `${subject.specialist.displayName} annule le rendez-vous du ${whenLabel(subject.startsAt)}.` +
          motif(reason),
        targetType: 'APPOINTMENT',
        targetId: subject.id,
      }),
    ];
  },

  cancelledByParent(subject: NoticeSubject, reason: string | null): NotifyInput[] {
    return toPro(subject, {
      kind: 'APPOINTMENT_CANCELLED',
      title: 'Rendez-vous annulé',
      body:
        `${subject.parent.displayName} annule le rendez-vous du ${whenLabel(subject.startsAt)}.` +
        motif(reason) +
        ' Le créneau est de nouveau réservable.',
      targetType: 'APPOINTMENT',
      targetId: subject.id,
    });
  },

  /** `movedByPro` dit qui a bougé la date : l'autre partie est prévenue. */
  rescheduled(subject: NoticeSubject, previous: Date, movedByPro: boolean): NotifyInput[] {
    const body =
      `Le rendez-vous du ${whenLabel(previous)} est déplacé au ${whenLabel(subject.startsAt)}.`;
    return movedByPro
      ? [
          toParent(subject, {
            kind: 'APPOINTMENT_RESCHEDULED',
            title: 'Rendez-vous déplacé',
            body: `${subject.specialist.displayName} a déplacé votre rendez-vous. ${body}`,
            targetType: 'APPOINTMENT',
            targetId: subject.id,
          }),
        ]
      : toPro(subject, {
          kind: 'APPOINTMENT_RESCHEDULED',
          title: 'Rendez-vous déplacé',
          body: `${subject.parent.displayName} a déplacé son rendez-vous. ${body}`,
          targetType: 'APPOINTMENT',
          targetId: subject.id,
        });
  },

  closed(subject: NoticeSubject, noShow: boolean): NotifyInput[] {
    return [
      toParent(subject, {
        kind: 'APPOINTMENT_COMPLETED',
        title: noShow ? 'Rendez-vous noté comme manqué' : 'Rendez-vous terminé',
        body: noShow
          ? `${subject.specialist.displayName} a noté une absence au rendez-vous du ${whenLabel(subject.startsAt)}. Si c'est une erreur, écrivez-lui.`
          : `Votre rendez-vous du ${whenLabel(subject.startsAt)} avec ${subject.specialist.displayName} est terminé. Vous pouvez laisser un avis.`,
        targetType: 'APPOINTMENT',
        targetId: subject.id,
      }),
    ];
  },
};
