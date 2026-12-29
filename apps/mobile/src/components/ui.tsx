import React, { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, radius, shadow, spacing, typography } from '../theme/tokens';
import { Icon } from './Icon';

// ─── Badge Premium ────────────────────────────────────────────────────────────


// ─── Chip ─────────────────────────────────────────────────────────────────────

interface ChipProps {
  label: string;
  selected?: boolean;
  tone?: 'neutral' | 'primary' | 'premium';
  onPress?: () => void;
}

export function Chip({
  label,
  selected = false,
  tone = 'neutral',
  onPress,
}: ChipProps) {
  const toneStyles = {
    neutral: {
      bg: colors.surfaceMuted,
      text: colors.textMuted,
      activeBg: colors.primary,
    },
    primary: {
      bg: colors.primaryLight,
      text: colors.primaryDark,
      activeBg: colors.primary,
    },
    premium: {
      bg: colors.premiumLight,
      text: colors.premiumDark,
      activeBg: colors.premium,
    },
  }[tone];

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected } : undefined}
      style={[
        styles.chip,
        { backgroundColor: selected ? toneStyles.activeBg : toneStyles.bg },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          {
            color: selected ? '#fff' : toneStyles.text,
            fontWeight: selected ? '700' : '600',
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ─── Bouton ───────────────────────────────────────────────────────────────────

interface ButtonProps {
  label: string;
  onPress: () => void;
  /**
   * `premium` signale toujours une dépense : ne pas l'utiliser ailleurs.
   * `danger` signale un acte irréversible, pour qu'il ne se confonde pas avec
   * l'enregistrement voisin.
   */
  variant?: 'primary' | 'premium' | 'outline' | 'dark' | 'danger';
  icon?: React.ComponentProps<typeof Icon>['name'];
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
}: ButtonProps) {
  const palette = {
    primary: { bg: colors.primary, fg: '#fff', border: colors.primary },
    premium: { bg: colors.premium, fg: '#fff', border: colors.premium },
    dark: { bg: colors.locked, fg: '#fff', border: colors.locked },
    danger: { bg: colors.danger, fg: '#fff', border: colors.danger },
    outline: {
      bg: 'transparent',
      fg: colors.text,
      border: colors.borderStrong,
    },
  }[variant];

  const inactive = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
        },
        fullWidth && styles.buttonFull,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={16} color={palette.fg} /> : null}
          <Text style={[styles.buttonText, { color: palette.fg }]}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

// ─── Carte ────────────────────────────────────────────────────────────────────

/**
 * Badge d'une fiche sponsorisée.
 *
 * Il n'est pas décoratif : c'est l'annonce exigée quand une rémunération
 * influence le classement. Le retirer en gardant l'avantage rendrait la
 * pratique indéfendable.
 */
export function PremiumBadge({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[styles.premiumBadge, compact && styles.premiumBadgeCompact]}>
      <Icon name="crown" size={compact ? 10 : 12} color="#fff" filled />
      <Text style={styles.premiumBadgeText}>PREMIUM</Text>
    </View>
  );
}

export function Card({
  children,
  highlighted = false,
  style,
}: {
  children: ReactNode;
  highlighted?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.card,
        highlighted && styles.cardHighlighted,
        highlighted ? shadow.premium : shadow.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

// ─── Note ─────────────────────────────────────────────────────────────────────

export function Rating({
  value,
  count,
}: {
  value: number | null;
  count: number;
}) {
  if (value === null || count === 0) {
    return <Text style={styles.ratingEmpty}>Pas encore d'avis</Text>;
  }
  return (
    <View style={styles.ratingRow}>
      <Icon name="star" size={14} color={colors.premium} filled />
      <Text style={styles.ratingValue}>
        {value.toFixed(1).replace('.', ',')}
      </Text>
      <Text style={styles.ratingCount}>({count} avis)</Text>
    </View>
  );
}

// ─── États ────────────────────────────────────────────────────────────────────

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <Icon name="search" size={36} color={colors.textFaint} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyMessage}>{message}</Text>
      {action}
    </View>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

const styles = StyleSheet.create({
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.premium,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  premiumBadgeCompact: { paddingHorizontal: 6, paddingVertical: 2 },
  premiumBadgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  chip: {
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { fontSize: 12 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minHeight: 44, // cible tactile minimale
  },
  buttonFull: { alignSelf: 'stretch' },
  buttonText: { fontSize: 14, fontWeight: '700' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  cardHighlighted: { borderColor: '#fcd34d', borderWidth: 1.5 },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingValue: { ...typography.smallStrong, color: colors.text },
  ratingCount: { ...typography.small, color: colors.textFaint },
  ratingEmpty: {
    ...typography.small,
    color: colors.textFaint,
    fontStyle: 'italic',
  },
  empty: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxl * 1.5,
    paddingHorizontal: spacing.xl,
  },
  emptyTitle: { ...typography.h3, color: colors.text, marginTop: spacing.sm },
  emptyMessage: {
    ...typography.small,
    color: colors.textMuted,
    textAlign: 'center',
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.textFaint,
    marginBottom: spacing.sm,
  },
});

/**
 * Champ de saisie.
 *
 * Vit ici plutôt que dans un écran : l'identité, la fiche enfant et la
 * suppression de compte en ont tous besoin, et trois copies dériveraient à la
 * première correction.
 */
export function Field({
  label,
  value,
  onChange,
  placeholder,
  error,
  aide,
  keyboardType,
  maxLength,
  secureTextEntry,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  /** Une phrase sous le champ, quand la règle de saisie ne va pas de soi. */
  aide?: string;
  keyboardType?: 'number-pad' | 'phone-pad' | 'email-address';
  maxLength?: number;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'words' | 'sentences';
}) {
  return (
    <View style={fieldStyles.field}>
      <SectionLabel>{label}</SectionLabel>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        keyboardType={keyboardType}
        maxLength={maxLength}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize ?? (keyboardType ? 'none' : 'words')}
        autoCorrect={false}
        style={[fieldStyles.input, error ? fieldStyles.inputError : null]}
      />
      {aide && !error ? <Text style={fieldStyles.aide}>{aide}</Text> : null}
      {error ? <Text style={fieldStyles.error}>{error}</Text> : null}
    </View>
  );
}

/**
 * Valeur en lecture seule : visible, mais pas saisissable.
 *
 * L'état normal d'une donnée enregistrée est la lecture ; la modifier est un
 * acte que l'on demande, pas un effet de bord d'un curseur mal placé.
 */
export function ReadRow({ label, value }: { label: string; value: string | null }) {
  return (
    <View style={fieldStyles.readRow}>
      <Text style={fieldStyles.readLabel}>{label}</Text>
      <Text style={fieldStyles.readValue} numberOfLines={3}>
        {value && value.length > 0 ? value : 'Non renseigné'}
      </Text>
    </View>
  );
}

const fieldStyles = StyleSheet.create({
  field: { marginBottom: spacing.md },
  input: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    minHeight: 46,
    ...typography.body,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  error: { ...typography.micro, color: colors.danger, marginTop: 4 },
  aide: { ...typography.micro, color: colors.textMuted, marginTop: 4, lineHeight: 16 },
  readRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  readLabel: { ...typography.small, color: colors.textMuted },
  readValue: {
    ...typography.body,
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
});
