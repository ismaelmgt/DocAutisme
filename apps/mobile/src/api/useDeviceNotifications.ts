import { useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppointmentSummaryDto, NotificationDto } from '@paps/shared';
import {
  cancelReminders,
  clearSystemNotifications,
  ensureNotificationPermission,
  scheduleReminder,
  scheduledReminderIds,
  setAppBadge,
  showLocalNotification,
} from './push';

/** Ce que l'appareil a déjà annoncé : annoncer deux fois est pire que rien. */
const SEEN_KEY = 'notifications.announced';

const ONE_DAY = 24 * 3_600_000;
const TWO_HOURS = 2 * 3_600_000;

/**
 * Relais des notifications vers l'appareil.
 *
 * Deux mécanismes, et ils ne couvrent pas la même chose :
 *
 * — Les notifications déjà reçues du serveur déclenchent un bandeau et
 *   alimentent la pastille de l'icône. Cela suppose que l'application ait pu
 *   interroger le serveur, donc qu'elle tourne.
 * — Les rendez-vous confirmés à venir font l'objet de rappels **programmés sur
 *   l'appareil**, la veille et deux heures avant. Ceux-là s'affichent même
 *   application fermée : c'est le système qui les garde.
 *
 * Pour qu'une demande de rendez-vous atteigne un téléphone dont l'application
 * est fermée, il faudra un service de push (FCM côté Android, APNs côté iOS) et
 * les clés qui vont avec.
 */
export function useDeviceNotifications(
  notifications: NotificationDto[] | undefined,
  unread: number,
  appointments: AppointmentSummaryDto[] | undefined,
): void {
  const asked = useRef(false);

  /**
   * iOS n'accorde qu'une seule demande : la poser au tout premier lancement,
   * avant que la personne ait vu l'application, c'est la faire refuser. On
   * attend qu'il y ait quelque chose à annoncer — une notification reçue, ou
   * un rendez-vous confirmé à rappeler.
   */
  useEffect(() => {
    if (asked.current) return;
    const worthAsking =
      (notifications?.length ?? 0) > 0 ||
      (appointments ?? []).some(entry => entry.status === 'CONFIRMED');
    if (!worthAsking) return;
    asked.current = true;
    void ensureNotificationPermission();
  }, [notifications, appointments]);

  // ── Bandeau pour ce qui vient d'arriver ────────────────────────────────────
  useEffect(() => {
    if (!notifications) return;
    let cancelled = false;

    void (async () => {
      const raw = await AsyncStorage.getItem(SEEN_KEY).catch(() => null);
      const seen = new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
      const fresh = notifications.filter(entry => !entry.read && !seen.has(entry.id));
      if (cancelled) return;

      for (const entry of fresh) {
        await showLocalNotification(entry.id, entry.title, entry.body, {
          id: entry.id,
        });
        seen.add(entry.id);
      }

      // Ce que le serveur ne renvoie plus a été ouvert ou effacé : la
      // notification système correspondante n'a plus de raison de rester.
      const live = new Set(notifications.map(entry => entry.id));
      const gone = [...seen].filter(id => !live.has(id));
      if (gone.length > 0) await clearSystemNotifications(gone);

      if (fresh.length > 0) {
        // Borner la mémoire : au-delà, les identifiants anciens ne servent plus.
        const kept = [...seen].slice(-200);
        await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(kept)).catch(() => {});
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [notifications]);

  // ── Pastille sur l'icône ───────────────────────────────────────────────────
  useEffect(() => {
    void setAppBadge(unread);
  }, [unread]);

  // ── Rappels programmés, qui survivent à la fermeture ───────────────────────
  useEffect(() => {
    if (!appointments) return;
    let cancelled = false;

    void (async () => {
      const live = appointments.filter(
        entry => entry.status === 'CONFIRMED' && Date.parse(entry.startsAt) > Date.now(),
      );
      const wanted = new Map<string, { at: Date; title: string; body: string }>();

      for (const entry of live) {
        const start = Date.parse(entry.startsAt);
        const when = new Date(start).toLocaleString('fr-FR', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
        });
        wanted.set(`${entry.id}:J1`, {
          at: new Date(start - ONE_DAY),
          title: 'Rendez-vous demain',
          body: `${entry.specialist.displayName} — ${when}.`,
        });
        wanted.set(`${entry.id}:H2`, {
          at: new Date(start - TWO_HOURS),
          title: 'Rendez-vous dans deux heures',
          body: `${entry.specialist.displayName} — ${when}.`,
        });
      }

      const existing = await scheduledReminderIds().catch(() => [] as string[]);
      if (cancelled) return;

      // Ce qui n'est plus attendu vient d'un rendez-vous annulé ou déplacé.
      const stale = existing.filter(id => !wanted.has(id));
      if (stale.length > 0) await cancelReminders(stale);

      for (const [id, entry] of wanted) {
        if (existing.includes(id)) continue;
        await scheduleReminder(id, entry.at, entry.title, entry.body);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [appointments]);
}
