import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  APPROACH_LABELS,
  SPECIALIZATION_LABELS,
  type SpecialistSummary,
} from '@paps/shared';
import {
  colors,
  formatPrice,
  radius,
  spacing,
  typography,
} from '../theme/tokens';
import { Icon } from './Icon';
import { Card, Chip, PremiumBadge, Rating } from './ui';

interface Props {
  specialist: SpecialistSummary;
  onPress: () => void;
  onToggleFavorite: () => void;
  onContact: () => void;
}

/**
 * Carte de l'annuaire.
 *
 * Elle n'affiche jamais de coordonnées : le type `SpecialistSummary` n'en
 * contient pas, si bien qu'une recherche ne rend pas l'annuaire aspirable en
 * une requête. Le bouton mène à la fiche, où l'on réserve.
 */
export function SpecialistCard({
  specialist,
  onPress,
  onToggleFavorite,
  onContact,
}: Props) {
  const initials = specialist.displayName
    .replace(/^(Dr\.|M\.|Mme)\s*/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <Card highlighted={specialist.isPremium} style={styles.card}>
      <Pressable onPress={onPress} accessibilityRole="button">
        <View style={styles.header}>
          <View style={styles.avatarWrap}>
            {specialist.avatarUrl ? (
              <Image
                source={{ uri: specialist.avatarUrl }}
                style={styles.avatar}
              />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarInitials}>{initials}</Text>
              </View>
            )}
            {specialist.acceptingNewPatients ? (
              <View
                style={styles.availableDot}
                accessibilityLabel="Prend de nouveaux patients"
              />
            ) : null}
          </View>

          <View style={styles.headerText}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {specialist.displayName}
              </Text>
              {specialist.isPremium ? <PremiumBadge compact /> : null}
            </View>
            <Text style={styles.specialization}>
              {SPECIALIZATION_LABELS[specialist.specialization]}
            </Text>
          </View>

          <Pressable
            onPress={onToggleFavorite}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={
              specialist.isFavorite
                ? 'Retirer des favoris'
                : 'Ajouter aux favoris'
            }
            style={[
              styles.favoriteButton,
              specialist.isFavorite && styles.favoriteButtonActive,
            ]}
          >
            <Icon
              name="heart"
              size={18}
              color={specialist.isFavorite ? colors.favorite : colors.textFaint}
              filled={specialist.isFavorite}
            />
          </Pressable>
        </View>

        <Text style={styles.bio} numberOfLines={2}>
          {specialist.bio}
        </Text>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Icon name="mapPin" size={13} color={colors.primary} />
            <Text style={styles.metaText}>
              {specialist.city}
              {specialist.distanceKm !== undefined
                ? ` · ${specialist.distanceKm.toFixed(1).replace('.', ',')} km`
                : ` (${specialist.department.split(' - ')[0]})`}
            </Text>
          </View>
        </View>

        <View style={styles.approaches}>
          {specialist.approaches.slice(0, 3).map(approach => (
            <Chip key={approach} label={APPROACH_LABELS[approach]} />
          ))}
        </View>
      </Pressable>

      {specialist.match && specialist.match.reasons.length > 0 ? (
        <View style={styles.match}>
          {specialist.match.reasons.slice(0, 2).map(reason => (
            <View key={reason} style={styles.matchRow}>
              <Icon name="check" size={12} color={colors.primaryDark} />
              <Text style={styles.matchText}>{reason}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.footer}>
        <View>
          <Rating value={specialist.rating} count={specialist.reviewCount} />
          <Text style={styles.price}>
            {formatPrice(specialist.hourlyRateCents)}
            <Text style={styles.priceUnit}> / heure</Text>
          </Text>
        </View>

        <Pressable
          onPress={onContact}
          accessibilityRole="button"
          style={[styles.action, styles.actionOpen]}
        >
          <Icon name="calendar" size={14} color="#fff" />
          <Text style={styles.actionText}>Rendez-vous</Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  match: {
    backgroundColor: colors.primaryTint,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  matchRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  matchText: {
    ...typography.micro,
    color: colors.primaryDark,
    flex: 1,
    lineHeight: 15,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  avatarWrap: { position: 'relative' },
  avatar: { width: 52, height: 52, borderRadius: radius.md },
  avatarFallback: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { ...typography.title, color: colors.primaryDark },
  availableDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  headerText: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...typography.h3, color: colors.text, flexShrink: 1 },
  specialization: {
    ...typography.micro,
    color: colors.primaryDark,
    backgroundColor: colors.primaryLight,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  favoriteButton: {
    padding: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  favoriteButtonActive: {
    backgroundColor: colors.favoriteLight,
    borderColor: '#fecdd3',
  },
  bio: {
    ...typography.small,
    color: colors.textMuted,
    lineHeight: 18,
    fontStyle: 'italic',
  },
  metaRow: { flexDirection: 'row', gap: spacing.lg, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { ...typography.small, color: colors.text },
  approaches: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  price: { ...typography.bodyStrong, color: colors.text, marginTop: 2 },
  priceUnit: {
    ...typography.small,
    color: colors.textMuted,
    fontWeight: '400',
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    minHeight: 44,
  },
  actionOpen: { backgroundColor: colors.primary },
  actionLocked: { backgroundColor: colors.locked },
  actionText: { color: '#fff', ...typography.smallStrong },
});
