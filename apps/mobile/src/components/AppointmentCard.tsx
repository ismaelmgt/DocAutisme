import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  APPOINTMENT_PURPOSE_LABELS,
  APPOINTMENT_STATUS_LABELS,
  CONSULTATION_TYPE_LABELS,
  type AppointmentDto,
} from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Icon } from './Icon';

/**
 * Carte de rendez-vous dans un fil de discussion.
 *
 * Elle rappelle ce qui a été réservé ailleurs : la prise de rendez-vous se
 * fait sur la grille du praticien, plus par une négociation écrite. Il n'y a
 * donc plus rien à y actionner.
 */
export function AppointmentCard({
  appointment,
}: {
  appointment: AppointmentDto;
}) {
  const confirmed = appointment.status === 'CONFIRMED';
  const closed =
    appointment.status === 'DECLINED' ||
    appointment.status === 'CANCELLED_BY_PARENT' ||
    appointment.status === 'CANCELLED_BY_PRO';

  return (
    <View
      style={[
        styles.card,
        confirmed && styles.cardConfirmed,
        closed && styles.cardClosed,
      ]}
    >
      <View style={styles.header}>
        <Icon
          name={confirmed ? 'check' : 'calendar'}
          size={15}
          color={confirmed ? colors.success : colors.primaryDark}
        />
        <Text
          style={[styles.headerText, confirmed && styles.headerTextConfirmed]}
        >
          {APPOINTMENT_STATUS_LABELS[appointment.status]}
        </Text>
      </View>

      <Text style={[styles.slot, closed && styles.slotClosed]}>
        {new Date(appointment.startsAt).toLocaleString('fr-FR', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </Text>

      <Text style={styles.meta}>
        {APPOINTMENT_PURPOSE_LABELS[appointment.purpose]} ·{' '}
        {CONSULTATION_TYPE_LABELS[appointment.consultationType]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 4,
  },
  cardConfirmed: {
    backgroundColor: colors.successLight,
    borderColor: colors.successBorder,
  },
  cardClosed: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerText: {
    ...typography.micro,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  headerTextConfirmed: { color: colors.success },
  slot: {
    ...typography.bodyStrong,
    color: colors.text,
    textTransform: 'capitalize',
  },
  slotClosed: { color: colors.textMuted, textDecorationLine: 'line-through' },
  meta: { ...typography.micro, color: colors.textMuted },
});
