import { Platform } from 'react-native';
import notifee, {
  AndroidImportance,
  AuthorizationStatus,
  TriggerType,
  type TimestampTrigger,
} from '@notifee/react-native';

/**
 * Notifications de l'appareil : bandeau, pastille sur l'icône, son.
 *
 * Ce sont des notifications **locales** : l'application les pose elle-même.
 * Celles qui sont programmées (les rappels de rendez-vous) s'affichent même
 * application fermée, car le système les garde. En revanche, une notification
 * provoquée par l'autre partie à l'instant même ne peut atteindre un téléphone
 * dont l'application est fermée qu'avec un service de push (FCM / APNs), qui
 * demande des clés Google et Apple.
 */

const CHANNEL_ID = 'doc-autisme';

let channelReady = false;

async function ensureChannel(): Promise<void> {
  if (channelReady || Platform.OS !== 'android') {
    channelReady = true;
    return;
  }
  await notifee.createChannel({
    id: CHANNEL_ID,
    name: 'Rendez-vous et messages',
    importance: AndroidImportance.HIGH,
  });
  channelReady = true;
}

/** Demande l'autorisation une fois ; renvoie false si elle est refusée. */
export async function ensureNotificationPermission(): Promise<boolean> {
  const settings = await notifee.requestPermission();
  return (
    settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
    settings.authorizationStatus === AuthorizationStatus.PROVISIONAL
  );
}

/**
 * Présentation quand l'application est au premier plan.
 *
 * Sans ces options, iOS supprime purement et simplement la notification tant
 * que l'application est ouverte : ni bandeau, ni trace dans le centre. `list`
 * est celle qui la fait persister dans le centre de notifications.
 */
const IOS_FOREGROUND = {
  banner: true,
  list: true,
  badge: true,
  sound: true,
} as const;

/** Bandeau immédiat. L'identifiant reprend celui du serveur pour pouvoir
 *  retirer ensuite la notification système en même temps que celle de l'app. */
export async function showLocalNotification(
  id: string,
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<void> {
  await ensureChannel();
  await notifee.displayNotification({
    id,
    title,
    body,
    data,
    android: {
      channelId: CHANNEL_ID,
      pressAction: { id: 'default' },
      // Android n'affiche qu'une silhouette : l'icône doit être monochrome et
      // transparente, sinon le lanceur complet donne un carré plein.
      smallIcon: 'ic_notification',
      color: '#0f766e',
    },
    ios: { sound: 'default', foregroundPresentationOptions: IOS_FOREGROUND },
  });
}

/**
 * Retire du centre système ce qui vient d'être ouvert dans l'application.
 *
 * Sans cela, une notification consommée côté application resterait affichée
 * sur le téléphone : deux centres qui se contredisent.
 */
export async function clearSystemNotifications(ids?: string[]): Promise<void> {
  try {
    if (ids && ids.length > 0) {
      await Promise.all(ids.map(id => notifee.cancelDisplayedNotification(id)));
    } else {
      await notifee.cancelDisplayedNotifications();
    }
  } catch {
    // Rien à retirer : ce n'est pas une panne.
  }
}

/** Pastille sur l'icône de l'application. */
export async function setAppBadge(count: number): Promise<void> {
  try {
    if (count > 0) await notifee.setBadgeCount(count);
    else await notifee.setBadgeCount(0);
  } catch {
    // Certains lanceurs Android n'affichent pas de pastille : ce n'est pas une panne.
  }
}

/**
 * Rappel programmé : posé sur l'appareil, il s'affiche même application fermée.
 * Un identifiant stable évite de doubler le rappel d'un même rendez-vous.
 */
export async function scheduleReminder(
  id: string,
  at: Date,
  title: string,
  body: string,
): Promise<void> {
  if (at.getTime() <= Date.now()) return;
  await ensureChannel();
  const trigger: TimestampTrigger = {
    type: TriggerType.TIMESTAMP,
    timestamp: at.getTime(),
  };
  await notifee.createTriggerNotification(
    {
      id,
      title,
      body,
      android: {
        channelId: CHANNEL_ID,
        pressAction: { id: 'default' },
        smallIcon: 'ic_notification',
        color: '#0f766e',
      },
      ios: { sound: 'default', foregroundPresentationOptions: IOS_FOREGROUND },
    },
    trigger,
  );
}

/** Annule les rappels d'un rendez-vous déplacé ou annulé. */
export async function cancelReminders(ids: string[]): Promise<void> {
  await Promise.all(ids.map(id => notifee.cancelTriggerNotification(id)));
}

export async function scheduledReminderIds(): Promise<string[]> {
  return notifee.getTriggerNotificationIds();
}
