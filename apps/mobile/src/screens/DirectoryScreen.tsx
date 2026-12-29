import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPROACHES,
  APPROACH_LABELS,
  SPECIALIZATIONS,
  SPECIALIZATION_LABELS,
  SORT_OPTIONS,
  SORT_OPTION_LABELS,
  type Approach,
  type SortOption,
  type Specialization,
  type ChildDto,
  type SpecialistSummary,
} from '@paps/shared';
import { TAB_BAR_HEIGHT, colors, radius, spacing, typography } from '../theme/tokens';
import {
  useChildren,
  useSpecialists,
  useToggleFavorite,
  type DirectoryFilters,
} from '../api/hooks';
import { SpecialistCard } from '../components/SpecialistCard';
import { Chip, EmptyState, SectionLabel } from '../components/ui';
import { AccountButton } from '../components/AccountButton';
import { NotificationBell } from '../components/NotificationBell';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  /** Nom du titulaire, pour les initiales du bouton de compte. */
  accountName: string;
  onOpenAccount: () => void;
  onOpenNotifications: () => void;
  unreadNotifications: number;
  onOpenSpecialist: (specialist: SpecialistSummary) => void;
  onContact: (specialist: SpecialistSummary) => void;
}

/** Annuaire : recherche, filtres et résultats. C'est l'écran d'entrée du produit. */
export function DirectoryScreen({
  accountName,
  onOpenAccount,
  onOpenNotifications,
  unreadNotifications,
  onOpenSpecialist,
  onContact,
}: Props) {
  const insets = useSafeAreaInsets();
  const [filters, setFilters] = useState<DirectoryFilters>({
    sortBy: 'PREMIUM',
  });
  const [showFilters, setShowFilters] = useState(false);

  const { data, isLoading, isError, error, refetch, isRefetching } =
    useSpecialists(filters);
  const { data: children } = useChildren(true);
  const toggleFavorite = useToggleFavorite();

  const update = (patch: DirectoryFilters) =>
    setFilters(current => ({ ...current, ...patch }));

  /** Un second appui sur un filtre actif le retire : pas de piège sans issue. */
  const toggle = <K extends keyof DirectoryFilters>(
    key: K,
    value: DirectoryFilters[K],
  ) =>
    update({
      [key]: filters[key] === value ? undefined : value,
    } as DirectoryFilters);

  const results = data?.items ?? [];

  const header = (
    <View style={styles.header}>
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <NotificationBell
            unread={unreadNotifications}
            onPress={onOpenNotifications}
          />
          <AccountButton displayName={accountName} onPress={onOpenAccount} />
        </View>
        <Image
          source={require('../../assets/brand/logo-lockup-light.png')}
          style={styles.heroLogo}
          resizeMode="contain"
          accessibilityLabel="Doc Autiste"
        />
        <Text style={styles.heroTitle}>
          Trouvez le bon spécialiste près de chez vous
        </Text>
        <Text style={styles.heroSubtitle}>
          Orthophonistes, psychomotriciens, éducateurs ABA/PECS, pédopsychiatres
          — vérifiés et géolocalisés en France.
        </Text>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <Icon name="search" size={16} color={colors.textFaint} />
          <TextInput
            value={filters.q ?? ''}
            onChangeText={text => update({ q: text || undefined })}
            placeholder="Praticien, méthode (PECS, ABA)…"
            placeholderTextColor={colors.textFaint}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
          />
        </View>
        <View style={styles.searchField}>
          <Icon name="mapPin" size={16} color={colors.primary} />
          <TextInput
            value={filters.location ?? ''}
            onChangeText={text => update({ location: text || undefined })}
            placeholder="Ville ou code postal"
            placeholderTextColor={colors.textFaint}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
          />
        </View>
      </View>

      {(children ?? []).length > 0 ? (
        <View style={styles.forChild}>
          <SectionLabel>Chercher pour</SectionLabel>
          <ScrollView
      {...CLAVIER} horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.childRow}>
              {(children ?? []).map((child: ChildDto) => (
                <Chip
                  key={child.id}
                  label={`${child.firstName} · ${child.ageLabel}`}
                  tone="primary"
                  selected={filters.childId === child.id}
                  onPress={() =>
                    update(
                      filters.childId === child.id
                        ? { childId: undefined, sortBy: 'PREMIUM' }
                        : { childId: child.id, sortBy: 'RELEVANCE' },
                    )
                  }
                />
              ))}
            </View>
          </ScrollView>
          {filters.childId ? (
            <Text style={styles.forChildHint}>
              Classement selon les besoins déclarés dans sa fiche.
            </Text>
          ) : null}
        </View>
      ) : null}

      <ScrollView
      {...CLAVIER}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickFilters}
      >
        <Chip
          label="Filtres"
          tone="neutral"
          selected={showFilters}
          onPress={() => setShowFilters(v => !v)}
        />
        <Chip
          label="Premium"
          tone="premium"
          selected={filters.onlyPremium === true}
          onPress={() =>
            update({ onlyPremium: filters.onlyPremium ? undefined : true })
          }
        />
        <Chip
          label="Prend des patients"
          tone="primary"
          selected={filters.acceptingOnly === true}
          onPress={() =>
            update({ acceptingOnly: filters.acceptingOnly ? undefined : true })
          }
        />
        {SPECIALIZATIONS.map(specialization => (
          <Chip
            key={specialization}
            label={SPECIALIZATION_LABELS[specialization]}
            selected={filters.specialization === specialization}
            onPress={() =>
              toggle('specialization', specialization as Specialization)
            }
          />
        ))}
      </ScrollView>

      {showFilters ? (
        <View style={styles.panel}>
          <SectionLabel>Ordre d'affichage</SectionLabel>
          <View style={styles.panelRow}>
            {SORT_OPTIONS.filter(option => option !== 'DISTANCE').map(
              option => (
                <Chip
                  key={option}
                  label={SORT_OPTION_LABELS[option].split(' (')[0] ?? option}
                  selected={filters.sortBy === option}
                  onPress={() => update({ sortBy: option as SortOption })}
                />
              ),
            )}
          </View>

          <View style={styles.panelSection}>
            <SectionLabel>Approches &amp; méthodes</SectionLabel>
            <View style={styles.panelRow}>
              {APPROACHES.map(approach => (
                <Chip
                  key={approach}
                  label={APPROACH_LABELS[approach]}
                  selected={filters.approach === approach}
                  onPress={() => toggle('approach', approach as Approach)}
                />
              ))}
            </View>
          </View>

          <View style={styles.panelSection}>
            <SectionLabel>Mode de consultation</SectionLabel>
            <View style={styles.panelRow}>
              <Chip
                label="Au cabinet"
                selected={filters.consultationType === 'CABINET'}
                onPress={() => toggle('consultationType', 'CABINET')}
              />
              <Chip
                label="À domicile"
                selected={filters.consultationType === 'DOMICILE'}
                onPress={() => toggle('consultationType', 'DOMICILE')}
              />
              <Chip
                label="Téléconsultation"
                selected={filters.consultationType === 'VISIO'}
                onPress={() => toggle('consultationType', 'VISIO')}
              />
            </View>
          </View>
        </View>
      ) : null}

      <View style={styles.resultsBar}>
        <Text style={styles.resultsCount}>
          {isLoading
            ? 'Recherche…'
            : `${data?.total ?? 0} praticien${
                (data?.total ?? 0) > 1 ? 's' : ''
              }`}
        </Text>
        {filters.childId ? (
          <Text style={styles.resultsHint}>Les plus adaptés d'abord</Text>
        ) : filters.sortBy === 'PREMIUM' ? (
          // Mention de classement : dire que la mise en avant est payée est
          // ce qui rend la pratique licite.
          <Text style={styles.resultsHint}>Sponsorisés Premium en premier</Text>
        ) : null}
      </View>
    </View>
  );

  if (isError) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <EmptyState
          title="Serveur injoignable"
          message={
            error instanceof Error
              ? `${error.message}\n\nVérifiez que l'API tourne : make api`
              : 'Impossible de joindre le serveur.'
          }
        />
      </View>
    );
  }

  return (
    // La zone sûre est portée par un conteneur, pas par la liste : sinon le
    // contenu défile sous la barre d'état au lieu de s'arrêter dessous.
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FlatList
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + TAB_BAR_HEIGHT + spacing.lg },
        ]}
        data={results}
        keyExtractor={item => item.id}
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator style={styles.loader} color={colors.primary} />
          ) : (
            <EmptyState
              title="Aucun praticien trouvé"
              message="Élargissez vos filtres ou changez de ville."
            />
          )
        }
        renderItem={({ item }) => (
          <SpecialistCard
            specialist={item}
            onPress={() => onOpenSpecialist(item)}
            onContact={() => onContact(item)}
            onToggleFavorite={() =>
              // Un échec silencieux laissait le cœur inerte sans rien dire.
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
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  header: { gap: spacing.md, marginBottom: spacing.xs },
  hero: {
    backgroundColor: colors.primaryDark,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: 6,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
  },
  heroLogo: { width: 168, height: 127, marginBottom: 2, marginLeft: -8 },
  heroTitle: { ...typography.h1, color: '#fff', lineHeight: 32 },
  heroSubtitle: { ...typography.small, color: '#ccfbf1', lineHeight: 19 },
  searchRow: { gap: spacing.sm },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.text,
    paddingVertical: 10,
  },
  forChild: { gap: 6 },
  childRow: { flexDirection: 'row', gap: 8, paddingRight: spacing.lg },
  forChildHint: { ...typography.micro, color: colors.textMuted },
  quickFilters: { gap: 8, paddingVertical: 2, paddingRight: spacing.lg },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  panelSection: { marginTop: spacing.lg },
  panelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  resultsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  resultsCount: {
    ...typography.smallStrong,
    color: colors.text,
    textTransform: 'uppercase',
  },
  resultsHint: { ...typography.small, color: colors.premiumDark },
  loader: { marginTop: spacing.xxl },
});
