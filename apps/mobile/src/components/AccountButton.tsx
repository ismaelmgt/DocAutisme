import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, typography } from '../theme/tokens';

/**
 * Bouton rond d'accès au compte, en haut de l'écran d'accueil.
 *
 * Le compte n'occupe plus un onglet : ce n'est pas une destination qu'on
 * visite, c'est un réglage qu'on ouvre. Les initiales suffisent à le rendre
 * identifiable sans photo.
 */
export function AccountButton({
  displayName,
  onPress,
  tone = 'light',
}: {
  displayName: string;
  onPress: () => void;
  /** `light` sur fond sombre (bandeau de l'annuaire), `dark` sur fond clair. */
  tone?: 'light' | 'dark';
}) {
  const initials = displayName
    .split(' ')
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Mon compte"
      hitSlop={8}
      style={[styles.button, tone === 'dark' && styles.buttonDark]}
    >
      <Text style={[styles.text, tone === 'dark' && styles.textDark]}>
        {initials}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDark: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  text: { ...typography.smallStrong, color: '#fff' },
  textDark: { color: colors.primaryDark },
});
