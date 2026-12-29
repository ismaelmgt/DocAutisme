import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  APPOINTMENT_PURPOSE_LABELS,
  SPECIALIZATION_LABELS,
  type CarePathwaySummaryDto,
} from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Icon } from './Icon';

/**
 * Carte d'une prise en charge.
 *
 * Elle répond à la question que se pose une famille : où en est-on ? Le nombre
 * de séances faites et la date de la prochaine valent mieux qu'une liste de
 * rendez-vous à recompter soi-même.
 */
export function PathwayCard({
  pathway,
  side,
  onPress,
}: {
  pathway: CarePathwaySummaryDto;
  /** Côté parent on nomme le praticien ; côté praticien, l'enfant. */
  side: 'PARENT' | 'PRO';
  onPress?: () => void;
}) {
  const active = pathway.status === 'ACTIVE';

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={[styles.card, !active && styles.cardClosed]}
    >
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.title}>
            {side === 'PARENT'
              ? pathway.specialist.displayName
              : pathway.child.firstName}
          </Text>
          <Text style={styles.subtitle}>
            {side === 'PARENT'
              ? `${
                  SPECIALIZATION_LABELS[pathway.specialist.specialization]
                } · pour ${pathway.child.firstName}`
              : `${pathway.child.ageLabel} · ${
                  APPOINTMENT_PURPOSE_LABELS[pathway.purpose]
                }`}
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            active ? styles.badgeActive : styles.badgeClosed,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              active ? styles.badgeTextActive : styles.badgeTextClosed,
            ]}
          >
            {pathway.statusLabel}
          </Text>
        </View>
      </View>

      <Text style={styles.summary}>{pathway.summary}</Text>

      <View style={styles.stats}>
        <Stat value={pathway.honoredCount} label="séance(s) faite(s)" />
        {pathway.noShowCount > 0 ? (
          <Stat
            value={pathway.noShowCount}
            label="absence(s)"
            tone={colors.danger}
          />
        ) : null}
        <Stat
          value={pathway.totalCount}
          label="rendez-vous"
          tone={colors.textMuted}
        />
      </View>

      {pathway.nextSessionAt ? (
        <View style={styles.next}>
          <Icon name="calendar" size={13} color={colors.primaryDark} />
          <Text style={styles.nextText}>
            Prochaine séance{' '}
            {new Date(pathway.nextSessionAt).toLocaleString('fr-FR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </Text>
        </View>
      ) : pathway.endReason ? (
        <Text style={styles.endReason}>{pathway.endReason}</Text>
      ) : null}
    </Pressable>
  );
}

function Stat({
  value,
  label,
  tone,
}: {
  value: number;
  label: string;
  tone?: string;
}) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, tone ? { color: tone } : null]}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardClosed: { backgroundColor: colors.surfaceMuted },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  headText: { flex: 1, gap: 2 },
  title: { ...typography.title, color: colors.text },
  subtitle: { ...typography.micro, color: colors.textMuted },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeActive: { backgroundColor: colors.primaryLight },
  badgeClosed: { backgroundColor: colors.border },
  badgeText: { fontSize: 10, fontWeight: '800' },
  badgeTextActive: { color: colors.primaryDark },
  badgeTextClosed: { color: colors.textMuted },
  summary: { ...typography.bodyStrong, color: colors.text },
  stats: { flexDirection: 'row', gap: spacing.xl },
  stat: { gap: 1 },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.primaryDark },
  statLabel: { fontSize: 10, color: colors.textFaint },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  nextText: {
    ...typography.micro,
    color: colors.primaryDark,
    flex: 1,
    textTransform: 'capitalize',
  },
  endReason: {
    ...typography.micro,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
});
