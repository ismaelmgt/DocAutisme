import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NotificationDto } from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import {
  useDismissNotifications,
  useMarkNotificationsRead,
  useNotifications,
} from '../api/hooks';
import { Card, EmptyState } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  onClose: () => void;
  /** Ouvre la cible : un rendez-vous, un fil, une prise en charge. */
  onOpen: (notification: NotificationDto) => void;
}

/** Une icône par famille d'événement : le motif se lit avant le texte. */
const KIND_ICONS: Record<string, IconName> = {
  APPOINTMENT_REQUESTED: 'calendar',
  APPOINTMENT_CONFIRMED: 'check',
  APPOINTMENT_DECLINED: 'close',
  APPOINTMENT_CANCELLED: 'close',
  APPOINTMENT_RESCHEDULED: 'calendar',
  APPOINTMENT_COMPLETED: 'check',
  APPOINTMENT_REMINDER: 'bell',
  MESSAGE_RECEIVED: 'message',
  REVIEW_RECEIVED: 'star',
  FAVORITE_ADDED: 'heart',
  PATHWAY_UPDATED: 'user',
  VERIFICATION_APPROVED: 'check',
  VERIFICATION_REJECTED: 'close',
};

/**
 * Notifications reçues.
 *
 * Ouvrir l'écran vaut lecture : ce qui a été montré n'a pas à être marqué une
 * seconde fois à la main. Les éléments restent lisibles ensuite, simplement
 * sans pastille.
 */
export function NotificationsScreen({ onClose, onOpen }: Props) {
  const insets = useSafeAreaInsets();
  const { data, isLoading } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const dismiss = useDismissNotifications();

  const hasUnread = (data ?? []).some(entry => !entry.read);

  useEffect(() => {
    if (hasUnread) markRead.mutate(undefined);
    // Une seule fois par ouverture : `markRead` change d'identité à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasUnread]);

  return (
    <ScrollView
      {...CLAVIER}
      style={[styles.container, { paddingTop: insets.top }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}
    >
      <View style={styles.head}>
        <Text style={styles.title}>Notifications</Text>
        <View style={styles.headActions}>
          {(data ?? []).length > 0 ? (
            <Text
              onPress={() => dismiss.mutate(undefined)}
              accessibilityRole="button"
              style={styles.clearAll}
            >
              Tout effacer
            </Text>
          ) : null}
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
            <Icon name="close" size={22} color={colors.textMuted} />
          </Pressable>
        </View>
      </View>

      {isLoading ? (
        <ActivityIndicator style={styles.loader} color={colors.primary} />
      ) : (data ?? []).length === 0 ? (
        <EmptyState
          title="Rien de neuf"
          message="Les demandes, confirmations, annulations et messages apparaissent ici, et en quittent une fois ouverts."
        />
      ) : (
        (data ?? []).map(entry => (
          <Pressable
            key={entry.id}
            onPress={() => {
              // Ouvrir consomme : la notification quitte le centre.
              dismiss.mutate([entry.id]);
              if (entry.targetType) onOpen(entry);
            }}
            accessibilityRole="button"
          >
            <Card style={entry.read ? undefined : styles.unread}>
              <View style={styles.row}>
                <View style={styles.icon}>
                  <Icon
                    name={KIND_ICONS[entry.kind] ?? 'bell'}
                    size={18}
                    color={colors.primaryDark}
                  />
                </View>
                <View style={styles.text}>
                  <Text style={styles.entryTitle}>{entry.title}</Text>
                  <Text style={styles.body}>{entry.body}</Text>
                  <Text style={styles.when}>{relative(entry.createdAt)}</Text>
                </View>
                {entry.targetType ? (
                  <Icon
                    name="chevronRight"
                    size={16}
                    color={colors.textFaint}
                  />
                ) : null}
              </View>
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

/** « il y a 3 h » plutôt qu'une date : c'est la fraîcheur qui compte ici. */
function relative(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `il y a ${days} j`;
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
  });
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl },
  loader: { marginTop: spacing.xxl },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  title: { ...typography.h1, color: colors.text },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  clearAll: { ...typography.smallStrong, color: colors.primaryDark },
  unread: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 3 },
  entryTitle: { ...typography.bodyStrong, color: colors.text },
  body: { ...typography.small, color: colors.textMuted, lineHeight: 18 },
  when: { ...typography.micro, color: colors.textFaint },
});
