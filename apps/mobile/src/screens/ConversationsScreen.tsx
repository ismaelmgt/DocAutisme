import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ConversationSummary } from '@paps/shared';
import { TAB_BAR_HEIGHT, colors, radius, spacing, typography } from '../theme/tokens';
import { useConversations } from '../api/hooks';
import { Button, EmptyState } from '../components/ui';

interface Props {
  onOpen: (conversation: ConversationSummary) => void;
  onBrowse: () => void;
}

/** Horodatage relatif : « 14:30 » aujourd'hui, « Hier », puis la date. */
function timeLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Hier';
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function ConversationsScreen({ onOpen, onBrowse }: Props) {
  const insets = useSafeAreaInsets();
  const { data, isLoading } = useConversations(true);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FlatList
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + TAB_BAR_HEIGHT + spacing.lg },
        ]}
        data={data ?? []}
        keyExtractor={item => item.id}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Mes échanges</Text>
            <Text style={styles.subtitle}>
              Vos conversations avec les praticiens que vous avez contactés.
            </Text>
          </View>
        }
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator style={styles.loader} color={colors.primary} />
          ) : (
            <EmptyState
              title="Aucun échange"
              message="Débloquez les coordonnées d'un praticien pour lui adresser une demande de rendez-vous."
              action={
                <Button label="Parcourir l'annuaire" onPress={onBrowse} />
              }
            />
          )
        }
        renderItem={({ item }) => {
          const unread = item.unreadCount > 0;
          return (
            <Pressable
              onPress={() => onOpen(item)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.row,
                pressed && styles.rowPressed,
              ]}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {item.counterpart.displayName
                    .replace(/^(Dr\.|M\.|Mme)\s*/i, '')
                    .split(/\s+/)
                    .slice(0, 2)
                    .map(part => part[0]?.toUpperCase() ?? '')
                    .join('')}
                </Text>
              </View>

              <View style={styles.body}>
                <View style={styles.line}>
                  <Text
                    style={[styles.name, unread && styles.nameUnread]}
                    numberOfLines={1}
                  >
                    {item.counterpart.displayName}
                  </Text>
                  <Text style={styles.time}>{timeLabel(item.updatedAt)}</Text>
                </View>
                <Text style={styles.subtitleRow} numberOfLines={1}>
                  {item.counterpart.subtitle}
                </Text>
                <View style={styles.line}>
                  <Text
                    style={[styles.preview, unread && styles.previewUnread]}
                    numberOfLines={1}
                  >
                    {item.lastMessage?.isMine ? 'Vous : ' : ''}
                    {item.lastMessage?.content.split('\n')[0] ??
                      'Aucun message'}
                  </Text>
                  {unread ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{item.unreadCount}</Text>
                    </View>
                  ) : null}
                </View>
                {item.appointment ? (
                  <View style={styles.tag}>
                    <Text style={styles.tagText}>
                      {item.appointment.status === 'CONFIRMED'
                        ? 'Rendez-vous confirmé'
                        : 'Demande à confirmer'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl },
  header: { gap: 4, marginBottom: spacing.sm },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.small, color: colors.textMuted },
  loader: { marginTop: spacing.xxl },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    minHeight: 76,
  },
  rowPressed: { backgroundColor: colors.surfaceMuted },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...typography.smallStrong, color: colors.primaryDark },
  body: { flex: 1, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { ...typography.title, color: colors.text, flex: 1 },
  nameUnread: { fontWeight: '800' },
  time: { ...typography.micro, color: colors.textFaint },
  subtitleRow: { ...typography.micro, color: colors.textMuted },
  preview: { ...typography.small, color: colors.textMuted, flex: 1 },
  previewUnread: { color: colors.text, fontWeight: '700' },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 999,
    paddingHorizontal: 6,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '800', color: '#fff' },
  tag: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 2,
    marginTop: 3,
  },
  tagText: { fontSize: 10, fontWeight: '700', color: colors.primaryDark },
});
