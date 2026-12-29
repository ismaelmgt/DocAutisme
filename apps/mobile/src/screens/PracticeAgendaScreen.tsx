import React, { useMemo, useState } from 'react';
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
  CONSULTATION_TYPE_LABELS,
  type PracticeAppointmentDto,
} from '@paps/shared';
import { TAB_BAR_HEIGHT, colors, radius, spacing, typography } from '../theme/tokens';
import {
  useAnswerBooking,
  usePracticeAgenda,
  useSetOutcome,
} from '../api/hooks';
import { Button, EmptyState } from '../components/ui';
import { AccountButton } from '../components/AccountButton';
import { NotificationBell } from '../components/NotificationBell';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  accountName: string;
  onOpenAccount: () => void;
  onOpenNotifications: () => void;
  unreadNotifications: number;
  onOpenPatient: (parentId: string, name: string) => void;
}

/** Une semaine : la fenêtre qu'un praticien regarde le matin. */
const HORIZON_DAYS = 7;

/**
 * Agenda du praticien.
 *
 * Les demandes à confirmer passent avant la semaine : ce sont elles qui
 * appellent une action, le reste est déjà réglé.
 */
export function PracticeAgendaScreen({
  accountName,
  onOpenAccount,
  onOpenNotifications,
  unreadNotifications,
  onOpenPatient,
}: Props) {
  const insets = useSafeAreaInsets();
  const [weekOffset, setWeekOffset] = useState(0);

  const { from, to, label } = useMemo(() => {
    const start = new Date(Date.now() + weekOffset * HORIZON_DAYS * 86_400_000);
    const end = new Date(start.getTime() + HORIZON_DAYS * 86_400_000);
    return {
      from: start.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
      label:
        weekOffset === 0
          ? 'Sept prochains jours'
          : `Semaine du ${start.toLocaleDateString('fr-FR', {
              day: 'numeric',
              month: 'long',
            })}`,
    };
  }, [weekOffset]);

  const { data, isLoading, isError, refetch, isRefetching } = usePracticeAgenda(
    from,
    to,
    true,
  );
  const answer = useAnswerBooking();
  const outcome = useSetOutcome();

  const decide = (
    appointment: PracticeAppointmentDto,
    action: 'confirm' | 'decline',
  ) => {
    const run = (reason?: string) =>
      answer.mutate(
        { id: appointment.id, action, reason },
        {
          onError: error =>
            Alert.alert('Action impossible', (error as Error).message),
        },
      );

    if (action === 'confirm') {
      run();
      return;
    }
    Alert.alert(
      'Refuser cette demande ?',
      `${appointment.parent.displayName} — ${formatSlot(appointment.startsAt)}`,
      [
        { text: 'Garder', style: 'cancel' },
        {
          text: 'Agenda complet',
          onPress: () => run('Agenda complet sur cette période.'),
        },
        { text: 'Refuser', style: 'destructive', onPress: () => run() },
      ],
    );
  };

  /**
   * Annulation d'un rendez-vous confirmé.
   *
   * Même route que le refus d'une demande : c'est le serveur qui décide du
   * statut selon l'état de départ. Le motif proposé évite d'écrire à la main
   * ce qu'on écrit neuf fois sur dix, sans l'imposer.
   */
  const cancelAppointment = (appointment: PracticeAppointmentDto) => {
    const run = (reason?: string) =>
      answer.mutate(
        { id: appointment.id, action: 'decline', reason },
        {
          onError: error =>
            Alert.alert('Annulation impossible', (error as Error).message),
        },
      );

    Alert.alert(
      'Annuler ce rendez-vous ?',
      `${appointment.parent.displayName} — ${formatSlot(appointment.startsAt)}\n\n`
        + 'La famille en sera prévenue par notification et par courriel.',
      [
        { text: 'Garder', style: 'cancel' },
        {
          text: 'Empêchement',
          onPress: () => run('Empêchement de dernière minute.'),
        },
        { text: 'Annuler le RDV', style: 'destructive', onPress: () => run() },
      ],
    );
  };

  if (isLoading) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }
  // Le serveur répond 404 tant qu'aucune fiche n'est rattachée au compte.
  if (isError) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <EmptyState
          title="Aucune fiche praticien"
          message="Votre dossier de vérification doit être validé avant de recevoir des rendez-vous."
        />
      </View>
    );
  }

  const pending = data?.pending ?? [];
  const toQualify = data?.toQualify ?? [];
  const days = data?.days ?? [];

  const qualify = (
    appointment: PracticeAppointmentDto,
    value: 'HONORED' | 'NO_SHOW',
  ) =>
    outcome.mutate(
      { id: appointment.id, outcome: value },
      {
        onError: error =>
          Alert.alert('Action impossible', (error as Error).message),
      },
    );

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
        <View style={styles.head}>
          <Text style={styles.title}>Mon agenda</Text>
          <View style={styles.headActions}>
            <NotificationBell
              unread={unreadNotifications}
              onPress={onOpenNotifications}
              tone="dark"
            />
            <AccountButton
              displayName={accountName}
              onPress={onOpenAccount}
              tone="dark"
            />
          </View>
        </View>

        <View style={styles.head}>
          <View style={[styles.mode, data?.autoConfirm && styles.modeAuto]}>
            <Text
              style={[
                styles.modeText,
                data?.autoConfirm && styles.modeTextAuto,
              ]}
            >
              {data?.autoConfirm
                ? 'Confirmation automatique'
                : 'Confirmation manuelle'}
            </Text>
          </View>
        </View>

        {pending.length > 0 ? (
          <View style={styles.pendingBlock}>
            <Text style={styles.pendingTitle}>
              {pending.length} demande{pending.length > 1 ? 's' : ''} à traiter
            </Text>
            {pending.map(item => (
              <View key={item.id} style={styles.pendingCard}>
                <AppointmentBody
                  appointment={item}
                  onPress={() =>
                    onOpenPatient(item.parent.id, item.parent.displayName)
                  }
                />
                <View style={styles.actions}>
                  <Button
                    label="Confirmer"
                    onPress={() => decide(item, 'confirm')}
                    loading={answer.isPending}
                    style={styles.action}
                  />
                  <Button
                    label="Refuser"
                    variant="outline"
                    onPress={() => decide(item, 'decline')}
                    style={styles.action}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {toQualify.length > 0 ? (
          <View style={styles.qualifyBlock}>
            <Text style={styles.qualifyTitle}>
              {toQualify.length} séance{toQualify.length > 1 ? 's' : ''} à
              qualifier
            </Text>
            <Text style={styles.qualifyHint}>
              L'heure est passée : dites si la séance a eu lieu. C'est ce qui
              alimente le suivi de chaque famille.
            </Text>
            {toQualify.map(item => (
              <View key={item.id} style={styles.pendingCard}>
                <AppointmentBody
                  appointment={item}
                  onPress={() =>
                    onOpenPatient(item.parent.id, item.parent.displayName)
                  }
                />
                <View style={styles.actions}>
                  <Button
                    label="Séance effectuée"
                    onPress={() => qualify(item, 'HONORED')}
                    loading={outcome.isPending}
                    style={styles.action}
                  />
                  <Button
                    label="Absence"
                    variant="outline"
                    onPress={() => qualify(item, 'NO_SHOW')}
                    style={styles.action}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.weekNav}>
          <Pressable
            onPress={() => setWeekOffset(v => v - 1)}
            accessibilityRole="button"
            hitSlop={10}
            style={styles.navButton}
          >
            <Text style={styles.navText}>‹</Text>
          </Pressable>
          <Text style={styles.weekLabel}>{label}</Text>
          <Pressable
            onPress={() => setWeekOffset(v => v + 1)}
            accessibilityRole="button"
            hitSlop={10}
            style={styles.navButton}
          >
            <Text style={styles.navText}>›</Text>
          </Pressable>
        </View>

        {days.length === 0 ? (
          <EmptyState
            title="Aucun rendez-vous"
            message={
              pending.length > 0
                ? 'Confirmez les demandes ci-dessus pour les voir apparaître ici.'
                : 'Vérifiez vos disponibilités dans « Ma fiche » : sans plage publiée, personne ne peut réserver.'
            }
          />
        ) : (
          days.map(day => (
            <View key={day.date} style={styles.day}>
              <Text style={styles.dayLabel}>{day.label}</Text>
              {day.appointments.map(item => (
                <View key={item.id} style={styles.card}>
                  <AppointmentBody
                    appointment={item}
                    onPress={() =>
                      onOpenPatient(item.parent.id, item.parent.displayName)
                    }
                  />
                  {item.status === 'PENDING' || item.status === 'CONFIRMED' ? (
                    <Text
                      onPress={() => cancelAppointment(item)}
                      accessibilityRole="button"
                      style={styles.cancelLink}
                    >
                      Annuler ce rendez-vous
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

function AppointmentBody({
  appointment,
  onPress,
}: {
  appointment: PracticeAppointmentDto;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.body}>
      <View style={styles.timeCol}>
        <Text style={styles.time}>{formatTime(appointment.startsAt)}</Text>
        <Text style={styles.duration}>{appointment.durationMinutes} min</Text>
      </View>
      <View style={styles.infoCol}>
        <Text style={styles.parent}>{appointment.parent.displayName}</Text>
        {appointment.child ? (
          <Text style={styles.child}>
            {appointment.child.firstName} · {appointment.child.ageLabel} ·{' '}
            {appointment.child.diagnosisLabel}
          </Text>
        ) : (
          <Text style={styles.childNone}>Aucune fiche enfant jointe</Text>
        )}
        <Text style={styles.purpose}>
          {APPOINTMENT_PURPOSE_LABELS[appointment.purpose]} ·{' '}
          {CONSULTATION_TYPE_LABELS[appointment.consultationType]}
        </Text>
        {appointment.parentNote ? (
          <Text style={styles.note}>« {appointment.parentNote} »</Text>
        ) : null}
      </View>
      <Icon name="chevronRight" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSlot(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const styles = StyleSheet.create({
  cancelLink: {
    ...typography.smallStrong,
    color: colors.danger,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  loader: { marginTop: spacing.xxl * 2 },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { ...typography.h1, color: colors.text },
  mode: {
    backgroundColor: colors.premiumLight,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  modeAuto: { backgroundColor: colors.successLight },
  modeText: { fontSize: 10, fontWeight: '800', color: colors.premiumDark },
  modeTextAuto: { color: colors.success },
  pendingBlock: {
    backgroundColor: colors.premiumTint,
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  pendingTitle: {
    ...typography.smallStrong,
    color: colors.premiumDark,
    textTransform: 'uppercase',
  },
  qualifyBlock: {
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  qualifyTitle: {
    ...typography.smallStrong,
    color: colors.primaryDark,
    textTransform: 'uppercase',
  },
  qualifyHint: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  pendingCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
  weekNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  navButton: { width: 36, alignItems: 'center', paddingVertical: 4 },
  navText: { fontSize: 24, color: colors.primaryDark, lineHeight: 26 },
  weekLabel: {
    ...typography.smallStrong,
    color: colors.text,
    textTransform: 'capitalize',
  },
  day: { gap: spacing.sm },
  dayLabel: {
    ...typography.smallStrong,
    color: colors.textMuted,
    textTransform: 'capitalize',
    marginTop: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  body: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  timeCol: { width: 58, gap: 1 },
  time: { ...typography.bodyStrong, color: colors.primaryDark },
  duration: { fontSize: 10, color: colors.textFaint },
  infoCol: { flex: 1, gap: 2 },
  parent: { ...typography.title, color: colors.text },
  child: { ...typography.micro, color: colors.primaryDark },
  childNone: {
    ...typography.micro,
    color: colors.textFaint,
    fontStyle: 'italic',
  },
  purpose: { ...typography.micro, color: colors.textMuted },
  note: {
    ...typography.micro,
    color: colors.textMuted,
    fontStyle: 'italic',
    marginTop: 2,
  },
});
