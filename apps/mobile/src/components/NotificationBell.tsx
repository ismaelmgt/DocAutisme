import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, typography } from '../theme/tokens';
import { Icon } from './Icon';

/**
 * Cloche des notifications, à côté du bouton de compte.
 *
 * La pastille ne porte un nombre que s'il reste lisible : au-delà, « 9+ » dit
 * la même chose sans déborder du cercle.
 */
export function NotificationBell({
  unread,
  onPress,
  tone = 'light',
}: {
  unread: number;
  onPress: () => void;
  /** `light` sur fond sombre, `dark` sur fond clair. */
  tone?: 'light' | 'dark';
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        unread > 0 ? `Notifications, ${unread} non lues` : 'Notifications'
      }
      hitSlop={8}
      style={[styles.button, tone === 'dark' && styles.buttonDark]}
    >
      <Icon
        name="bell"
        size={19}
        color={tone === 'dark' ? colors.primaryDark : '#fff'}
      />
      {unread > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
        </View>
      ) : null}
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
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...typography.micro, fontSize: 10, color: '#fff' },
});
