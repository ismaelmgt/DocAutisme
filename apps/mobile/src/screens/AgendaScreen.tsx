import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPOINTMENT_PURPOSE_LABELS,
  APPOINTMENT_STATUS_LABELS,
  CONSULTATION_TYPE_LABELS,
  SPECIALIZATION_LABELS,
  type AppointmentSummaryDto,
} from '@paps/shared';
import { TAB_BAR_HEIGHT, colors, radius, spacing, typography } from '../theme/tokens';
import {
  useAgenda,
  useCancelAppointment,
  useMarkReminderRead,
  usePathways,
  useReminders,
} from '../api/hooks';
import { addAppointmentToPhoneCalendar } from '../api/calendar';
import { Button, EmptyState } from '../components/ui';
import { PathwayCard } from '../components/PathwayCard';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  onOpenSpecialist: (specialistId: string, specialistName: string) => void;
  onReschedule: (appointment: AppointmentSummaryDto) => void;
  onBrowse: () => void;
}

/**
 * Agenda du parent : ce qui vient, puis ce qui a eu lieu.
 *
 * Le partage entre les deux est fait par le serveur — l'app ne compare aucune
 * date, elle affiche les deux listes telles qu'elle les reçoit.
 */
export function AgendaScreen({
  onOpenSpecialist,
  onReschedule,
  onBrowse,
}: Props) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<'upcoming' | 'past' | 'pathways'>('upcoming');
  const { data, isLoading, refetch, isRefetching } = useAgenda(true);
  const cancel = useCancelAppointment();
  const { data: reminders } = useReminders(true);
  const { data: pathways } = usePathways(true);
  const markRead = useMarkReminderRead();

  // Afficher l'agenda vaut lecture : inutile de demander un geste de plus.
  useEffect(() => {
    for (const reminder of reminders ?? []) {
      if (!reminder.read) markRead.mutate(reminder.id);
    }
    // `markRead` change d'identité à chaque rendu : l'exclure évite la boucle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminders]);

  const list = data ? (tab === 'upcoming' ? data.upcoming : data.past) : [];
  const nextOne = data?.upcoming[0] ?? null;

  // Le rappel ne s'affiche plus comme un bandeau de plus : il devient une
  // pastille sur le rendez-vous qu'il concerne. Le plus urgent l'emporte.
  const nextReminder = (reminders ?? [])
    .filter(reminder => reminder.appointment.id === nextOne?.id)
    .sort((a, b) =>
      a.kind === 'ONE_DAY' ? -1 : b.kind === 'ONE_DAY' ? 1 : 0,
    )[0];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
      {...CLAVIER}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + TAB_BAR_HEIGHT + spacing.lg },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={colors.primary}
          />
        }
      >
        <Text style={styles.title}>Mes rendez-vous</Text>

        {/* Le prochain rendez-vous daté, mis en avant : c'est l'information
            qu'on vient chercher en ouvrant cet écran. */}
        {nextOne ? (
          <Pressable
            onPress={() =>
              onOpenSpecialist(
                nextOne.specialist.id,
                nextOne.specialist.displayName,
              )
            }
            accessibilityRole="button"
            style={styles.next}
          >
            <View style={styles.nextHead}>
              <Icon name="calendar" size={15} color={colors.primaryLight} />
              <Text style={styles.nextLabel}>Prochain rendez-vous</Text>
              {nextReminder ? (
                <View style={styles.nextBadge}>
                  <Text style={styles.nextBadgeText}>{nextReminder.label}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.nextDate}>{formatSlot(nextOne.startsAt)}</Text>
            <Text style={styles.nextWho}>
              {nextOne.specialist.displayName} ·{' '}
              {SPECIALIZATION_LABELS[nextOne.specialist.specialization]}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.tabs}>
          {(['upcoming', 'past', 'pathways'] as const).map(key => (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
              style={[styles.tab, tab === key && styles.tabOn]}
            >
              <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>
                {key === 'upcoming'
                  ? `À venir (${data?.upcoming.length ?? 0})`
                  : key === 'past'
                  ? `Passés (${data?.past.length ?? 0})`
                  : `Suivi (${pathways?.length ?? 0})`}
              </Text>
            </Pressable>
          ))}
        </View>

        {tab === 'pathways' ? (
          (pathways ?? []).length === 0 ? (
            <EmptyState
              title="Aucun suivi"
              message="Un suivi s'ouvre dès votre première séance réservée pour un enfant chez un praticien. Il rassemble ensuite toutes les séances."
              action={<Button label="Voir l'annuaire" onPress={onBrowse} />}
            />
          ) : (
            (pathways ?? []).map(pathway => (
              <PathwayCard
                key={pathway.id}
                pathway={pathway}
                side="PARENT"
                onPress={() =>
                  onOpenSpecialist(
                    pathway.specialist.id,
                    pathway.specialist.displayName,
                  )
                }
              />
            ))
          )
        ) : isLoading ? (
          <ActivityIndicator style={styles.loader} color={colors.primary} />
        ) : list.length === 0 ? (
          <EmptyState
            title={
              tab === 'upcoming'
                ? 'Aucun rendez-vous prévu'
                : 'Aucun rendez-vous passé'
            }
            message={
              tab === 'upcoming'
                ? "Trouvez un praticien dans l'annuaire et demandez-lui un rendez-vous."
                : 'Les rendez-vous terminés, refusés ou annulés apparaîtront ici.'
            }
            action={
              tab === 'upcoming' ? (
                <Button label="Voir l'annuaire" onPress={onBrowse} />
              ) : undefined
            }
          />
        ) : (
          list.map(item => (
            <AppointmentRow
              key={item.id}
              appointment={item}
              busy={cancel.isPending}
              onPress={() =>
                onOpenSpecialist(
                  item.specialist.id,
                  item.specialist.displayName,
                )
              }
              onReschedule={() => onReschedule(item)}
              onCancel={() =>
                Alert.alert(
                  'Annuler ce rendez-vous ?',
                  `${formatSlot(item.startsAt)} avec ${
                    item.specialist.displayName
                  }.`,
                  [
                    { text: 'Garder', style: 'cancel' },
                    {
                      text: 'Annuler le rendez-vous',
                      style: 'destructive',
                      onPress: () =>
                        cancel.mutate(
                          { id: item.id },
                          {
                            onError: error =>
                              Alert.alert(
                                'Annulation impossible',
                                (error as Error).message,
                              ),
                          },
                        ),
                    },
                  ],
                )
              }
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}

function AppointmentRow({
  appointment,
  busy,
  onPress,
  onReschedule,
  onCancel,
}: {
  appointment: AppointmentSummaryDto;
  busy: boolean;
  onPress: () => void;
  onReschedule: () => void;
  onCancel: () => void;
}) {
  const tone = STATUS_TONES[appointment.status];

  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.rowWho}>
          <Text style={styles.rowName}>
            {appointment.specialist.displayName}
          </Text>
          <Text style={styles.rowTitle}>
            {SPECIALIZATION_LABELS[appointment.specialist.specialization]} ·{' '}
            {appointment.specialist.city}
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: tone.background }]}>
          <Text style={[styles.badgeText, { color: tone.text }]}>
            {APPOINTMENT_STATUS_LABELS[appointment.status]}
          </Text>
        </View>
      </View>

      <View style={styles.rowSlot}>
        <Icon name="calendar" size={14} color={colors.primaryDark} />
        <Text style={styles.rowSlotText}>
          {formatSlot(appointment.startsAt)} · {appointment.durationMinutes} min
        </Text>
      </View>

      <Text style={styles.rowMeta}>
        {APPOINTMENT_PURPOSE_LABELS[appointment.purpose]} ·{' '}
        {CONSULTATION_TYPE_LABELS[appointment.consultationType]}
        {appointment.child ? ` · pour ${appointment.child.firstName}` : ''}
      </Text>

      {appointment.parentNote ? (
        <Text style={styles.rowNote}>« {appointment.parentNote} »</Text>
      ) : null}
      {appointment.cancelReason ? (
        <Text style={styles.rowDecline}>{appointment.cancelReason}</Text>
      ) : null}

      {appointment.rescheduledFrom ? (
        <Text style={styles.rowMoved}>
          Déplacé depuis le{' '}
          {new Date(appointment.rescheduledFrom).toLocaleString('fr-FR', {
            day: 'numeric',
            month: 'long',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </Text>
      ) : null}

      {appointment.status === 'CONFIRMED' ||
      appointment.status === 'PENDING' ? (
        <Text
          onPress={() => void addAppointmentToPhoneCalendar(appointment)}
          accessibilityRole="button"
          style={styles.rowCalendar}
        >
          Ajouter à mon agenda
        </Text>
      ) : null}

      {appointment.cancellable ? (
        <View style={styles.rowActions}>
          <Text
            onPress={onReschedule}
            accessibilityRole="button"
            style={styles.rowMove}
          >
            Déplacer
          </Text>
          <Text
            onPress={onCancel}
            accessibilityRole="button"
            style={styles.rowCancel}
          >
            {busy ? 'Annulation…' : 'Annuler'}
          </Text>
        </View>
      ) : appointment.status === 'CONFIRMED' ||
        appointment.status === 'PENDING' ? (
        // Passé le délai, tout changement passe par le praticien : le dire
        // vaut mieux qu'un bouton qui échouerait.
        <Text style={styles.rowLocked}>
          Moins de 24 h : écrivez au praticien pour tout changement.
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Date lisible en français. */
function formatSlot(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const STATUS_TONES: Record<
  AppointmentSummaryDto['status'],
  { background: string; text: string }
> = {
  PENDING: { background: colors.premiumLight, text: colors.premiumDark },
  CONFIRMED: { background: colors.successLight, text: colors.success },
  DECLINED: { background: colors.dangerLight, text: colors.danger },
  CANCELLED_BY_PARENT: {
    background: colors.surfaceMuted,
    text: colors.textFaint,
  },
  CANCELLED_BY_PRO: { background: colors.dangerLight, text: colors.danger },
  RESCHEDULED: { background: colors.surfaceMuted, text: colors.textMuted },
  HONORED: { background: colors.primaryTint, text: colors.primaryDark },
  NO_SHOW: { background: colors.dangerLight, text: colors.danger },
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  title: { ...typography.h1, color: colors.text },
  loader: { marginTop: spacing.xxl },
  next: {
    backgroundColor: colors.primaryDark,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: 4,
  },
  nextHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nextBadge: {
    backgroundColor: colors.premiumLight,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 'auto',
  },
  nextBadgeText: { fontSize: 10, fontWeight: '800', color: colors.premiumDark },
  nextLabel: {
    ...typography.micro,
    color: colors.primaryLight,
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  nextDate: { ...typography.title, color: '#fff', textTransform: 'capitalize' },
  nextWho: { ...typography.small, color: '#ccfbf1' },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  tabOn: { backgroundColor: colors.surface },
  tabText: { ...typography.small, color: colors.textMuted, fontWeight: '600' },
  tabTextOn: { color: colors.text, fontWeight: '700' },
  row: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  rowWho: { flex: 1, gap: 2 },
  rowName: { ...typography.title, color: colors.text },
  rowTitle: { ...typography.micro, color: colors.textMuted },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 10, fontWeight: '800' },
  rowSlot: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowSlotText: {
    ...typography.smallStrong,
    color: colors.text,
    textTransform: 'capitalize',
    flex: 1,
  },
  rowMeta: { ...typography.micro, color: colors.textMuted },
  rowNote: {
    ...typography.small,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  rowDecline: { ...typography.micro, color: colors.danger },
  rowCalendar: {
    ...typography.small,
    color: colors.primaryDark,
    fontWeight: '700',
    paddingVertical: 6,
  },
  rowActions: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.xs },
  rowMove: {
    ...typography.small,
    color: colors.primaryDark,
    fontWeight: '700',
    paddingVertical: 6,
  },
  rowCancel: {
    ...typography.small,
    color: colors.danger,
    fontWeight: '700',
    paddingVertical: 6,
  },
  rowLocked: {
    ...typography.micro,
    color: colors.textFaint,
    marginTop: spacing.xs,
  },
  rowMoved: {
    ...typography.micro,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  reminder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.premiumTint,
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  reminderText: {
    ...typography.small,
    color: colors.premiumDark,
    flex: 1,
    lineHeight: 18,
  },
});
