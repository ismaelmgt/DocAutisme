import React from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SpecialistSummary } from '@paps/shared';
import { TAB_BAR_HEIGHT, colors, spacing, typography } from '../theme/tokens';
import { useFavorites, useToggleFavorite } from '../api/hooks';
import { SpecialistCard } from '../components/SpecialistCard';
import {EmptyState } from '../components/ui';

interface Props {
  onOpenSpecialist: (specialist: SpecialistSummary) => void;
  onContact: (specialist: SpecialistSummary) => void;
}

export function FavoritesScreen({ onOpenSpecialist, onContact }: Props) {
  const insets = useSafeAreaInsets();
  const { data, isLoading } = useFavorites();
  const toggleFavorite = useToggleFavorite();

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
            <Text style={styles.title}>Vos praticiens favoris</Text>
            <Text style={styles.subtitle}>
              Les fiches que vous avez mises de côté pour votre enfant.
            </Text>
          </View>
        }
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator style={styles.loader} color={colors.primary} />
          ) : (
            <EmptyState
              title="Aucun favori"
              message="Touchez le cœur d'une fiche dans l'annuaire pour la retrouver ici."
            />
          )
        }
        renderItem={({ item }) => (
          <SpecialistCard
            specialist={item}
            onPress={() => onOpenSpecialist(item)}
            onContact={() => onContact(item)}
            onToggleFavorite={() =>
              toggleFavorite.mutate(
                { id: item.id, isFavorite: item.isFavorite },
                {
                  onError: error =>
                    Alert.alert('Favori impossible', (error as Error).message),
                },
              )
            }
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  header: { gap: 4, marginBottom: spacing.xs },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.small, color: colors.textMuted },
  loader: { marginTop: spacing.xxl },
});
