import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PatientSummaryDto } from '@paps/shared';
import { TAB_BAR_HEIGHT, colors, radius, spacing, typography } from '../theme/tokens';
import { usePracticePatients } from '../api/hooks';
import { EmptyState } from '../components/ui';
import { Icon } from '../components/Icon';

interface Props {
  onOpenPatient: (parentId: string, name: string) => void;
}

/**
 * Annuaire des patients du praticien.
 *
 * Un patient n'est pas une inscription : c'est une famille avec qui au moins
 * un rendez-vous a existé. Ceux qui reviennent bientôt passent devant.
 */
export function PracticePatientsScreen({ onOpenPatient }: Props) {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const { data, isLoading, isError } = usePracticePatients(true);

  const results = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data ?? [];
    return (data ?? []).filter(
      patient =>
        patient.displayName.toLowerCase().includes(term) ||
        (patient.fullName ?? '').toLowerCase().includes(term) ||
        patient.childrenNames.some(name => name.toLowerCase().includes(term)),
    );
  }, [data, search]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FlatList
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + TAB_BAR_HEIGHT + spacing.lg },
        ]}
        data={results}
        keyExtractor={item => item.parentId}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Mes patients</Text>
            <Text style={styles.subtitle}>
              {data?.length ?? 0} famille{(data?.length ?? 0) > 1 ? 's' : ''}{' '}
              suivie
              {(data?.length ?? 0) > 1 ? 's' : ''}
            </Text>
            <View style={styles.searchField}>
              <Icon name="search" size={16} color={colors.textFaint} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Nom du parent ou de l'enfant"
                placeholderTextColor={colors.textFaint}
                style={styles.searchInput}
                autoCorrect={false}
              />
            </View>
          </View>
        }
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator style={styles.loader} color={colors.primary} />
          ) : isError ? (
            <EmptyState
              title="Aucune fiche praticien"
              message="Votre dossier de vérification doit être validé avant de suivre des familles."
            />
          ) : (
            <EmptyState
              title={search ? 'Aucun résultat' : 'Aucun patient'}
              message={
                search
                  ? 'Aucune famille ne correspond à cette recherche.'
                  : 'Les familles apparaîtront ici dès leur premier rendez-vous.'
              }
            />
          )
        }
        renderItem={({ item }) => (
          <PatientRow
            patient={item}
            onPress={() => onOpenPatient(item.parentId, item.displayName)}
          />
        )}
      />
    </View>
  );
}

function PatientRow({
  patient,
  onPress,
}: {
  patient: PatientSummaryDto;
  onPress: () => void;
}) {
  const initials = (patient.fullName ?? patient.displayName)
    .split(' ')
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.row}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initials}</Text>
      </View>
      <View style={styles.info}>
        <Text style={styles.name}>
          {patient.fullName ?? patient.displayName}
        </Text>
        <Text style={styles.children}>
          {patient.childrenNames.length > 0
            ? patient.childrenNames.join(', ')
            : 'Aucune fiche enfant'}
          {patient.city ? ` · ${patient.city}` : ''}
        </Text>
        <Text style={styles.stats}>
          {patient.honoredCount > 0
            ? `${patient.honoredCount} séance${
                patient.honoredCount > 1 ? 's' : ''
              } · `
            : ''}
          {patient.appointmentCount} rendez-vous
        </Text>
      </View>
      {patient.nextAppointmentAt ? (
        <View style={styles.next}>
          <Text style={styles.nextLabel}>Prochain</Text>
          <Text style={styles.nextValue}>
            {new Date(patient.nextAppointmentAt).toLocaleDateString('fr-FR', {
              day: 'numeric',
              month: 'short',
            })}
          </Text>
        </View>
      ) : (
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl },
  header: { gap: 4, marginBottom: spacing.xs },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.small, color: colors.textMuted },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    marginTop: spacing.sm,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.text,
    paddingVertical: 10,
  },
  loader: { marginTop: spacing.xxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...typography.smallStrong, color: colors.primaryDark },
  info: { flex: 1, gap: 2 },
  name: { ...typography.title, color: colors.text },
  children: { ...typography.micro, color: colors.primaryDark },
  stats: { ...typography.micro, color: colors.textMuted },
  next: { alignItems: 'flex-end', gap: 1 },
  nextLabel: {
    fontSize: 9,
    color: colors.textFaint,
    textTransform: 'uppercase',
  },
  nextValue: { ...typography.smallStrong, color: colors.primaryDark },
});
