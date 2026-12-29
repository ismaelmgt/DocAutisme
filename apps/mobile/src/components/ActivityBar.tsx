import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useIsFetching, useIsMutating } from '@tanstack/react-query';
import { colors } from '../theme/tokens';

/**
 * Bandeau d'activité, sous la barre d'état.
 *
 * L'application recharge ses données à chaque affichage d'écran et à chaque
 * action : sans ce trait, l'attente était muette et l'interface semblait
 * figée. Il apparaît dès qu'une requête ou une écriture est en cours et
 * disparaît quand tout est revenu.
 */
export function ActivityBar() {
  const fetching = useIsFetching();
  const mutating = useIsMutating();
  const busy = fetching + mutating > 0;

  const slide = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: busy ? 1 : 0,
      duration: busy ? 120 : 240,
      useNativeDriver: true,
    }).start();

    if (!busy) return;
    const loop = Animated.loop(
      Animated.timing(slide, {
        toValue: 1,
        duration: 900,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );
    slide.setValue(0);
    loop.start();
    return () => loop.stop();
  }, [busy, opacity, slide]);

  return (
    <View style={styles.track} pointerEvents="none">
      <Animated.View
        style={[
          styles.bar,
          {
            opacity,
            transform: [
              {
                translateX: slide.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['-100%', '400%'],
                }),
              },
            ],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 2, backgroundColor: 'transparent', overflow: 'hidden' },
  bar: {
    width: '25%',
    height: 2,
    backgroundColor: colors.primary,
    borderRadius: 2,
  },
});
