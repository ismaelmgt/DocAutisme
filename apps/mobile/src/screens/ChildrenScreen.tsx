import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPROACH_LABELS,
  CHILD_NEED_LABELS,
  DIAGNOSIS_STATUS_LABELS,
  childInputSchema,
  type ChildDto,
} from '@paps/shared';
import { colors, spacing, typography } from '../theme/tokens';
import { useChildren, useDeleteChild, useUpdateChild } from '../api/hooks';
import { Button, Card, ReadRow, SectionLabel } from '../components/ui';
import { Icon } from '../components/Icon';
import {
  ChildForm,
  type ChildFormValues,
} from '../components/ChildForm';
import { fromIsoDate, toIsoDate } from '../components/ParentIdentityForm';
import { CLAVIER } from '../components/clavier';

interface Props {
  onClose: () => void;
  onAddChild: () => void;
}

/**
 * Mes enfants : consulter, corriger, retirer.
 *
 * L'app savait créer une fiche et ne savait rien en faire ensuite. Or c'est
 * elle qui détermine les spécialités proposées et les créneaux adaptés : une
 * fiche fausse oriente mal, et une fiche qu'on ne peut pas retirer est une
 * donnée de santé qu'on ne peut pas effacer (RGPD art. 16 et 17).
 */
export function ChildrenScreen({ onClose, onAddChild }: Props) {
  const insets = useSafeAreaInsets();
  const { data: enfants, isLoading } = useChildren(true);
  const [enEdition, setEnEdition] = useState<string | null>(null);

  return (
    <ScrollView
      {...CLAVIER}
      style={[styles.container, { paddingTop: insets.top }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}
    >
      <View style={styles.head}>
        <Text style={styles.title}>Mes enfants</Text>
        <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
          <Icon name="close" size={22} color={colors.textMuted} />
        </Pressable>
      </View>

      {isLoading ? (
        <ActivityIndicator style={styles.loader} color={colors.primary} />
      ) : !enfants || enfants.length === 0 ? (
        <Card>
          <SectionLabel>Aucune fiche</SectionLabel>
          <Text style={styles.vide}>
            C'est la fiche enfant qui détermine les spécialités proposées et les
            créneaux adaptés : sans elle, l'annuaire ne peut rien orienter.
          </Text>
        </Card>
      ) : (
        enfants.map(enfant => (
          <FicheEnfant
            key={enfant.id}
            enfant={enfant}
            ouvert={enEdition === enfant.id}
            onOuvrir={() => setEnEdition(enfant.id)}
            onFermer={() => setEnEdition(null)}
          />
        ))
      )}

      <Button
        label="Ajouter un enfant"
        icon="user"
        variant="outline"
        fullWidth
        onPress={onAddChild}
      />
    </ScrollView>
  );
}

/** Une fiche : lecture par défaut, modification à la demande. */
function FicheEnfant({
  enfant,
  ouvert,
  onOuvrir,
  onFermer,
}: {
  enfant: ChildDto;
  ouvert: boolean;
  onOuvrir: () => void;
  onFermer: () => void;
}) {
  const modifier = useUpdateChild();
  const retirer = useDeleteChild();
  const [values, setValues] = useState<ChildFormValues>({
    firstName: enfant.firstName,
    birthDate: fromIsoDate(enfant.birthDate),
    diagnosisStatus: enfant.diagnosisStatus,
    needs: enfant.needs,
    approachesTried: enfant.approachesTried,
    notes: enfant.notes ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const enregistrer = () => {
    const parsed = childInputSchema.safeParse({
      firstName: values.firstName,
      birthDate: toIsoDate(values.birthDate),
      diagnosisStatus: values.diagnosisStatus,
      needs: values.needs,
      approachesTried: values.approachesTried,
      notes: values.notes.trim() || undefined,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '_');
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }

    setErrors({});
    modifier.mutate(
      { id: enfant.id, ...parsed.data },
      {
        onSuccess: onFermer,
        onError: error =>
          Alert.alert('Enregistrement impossible', (error as Error).message),
      },
    );
  };

  // Une fiche enfant porte des données de santé : on ne la retire pas sur un
  // effleurement, et on dit ce qui part.
  const demanderSuppression = () => {
    Alert.alert(
      `Supprimer la fiche de ${enfant.firstName} ?`,
      'Son diagnostic, ses besoins et ses notes seront effacés. Les rendez-vous déjà pris restent au dossier du praticien.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () =>
            retirer.mutate(enfant.id, {
              onError: error =>
                Alert.alert('Suppression impossible', (error as Error).message),
            }),
        },
      ],
    );
  };

  return (
    <Card>
      <View style={styles.ficheHead}>
        <View style={styles.ficheTitre}>
          <Text style={styles.nom}>{enfant.firstName}</Text>
          <Text style={styles.age}>{enfant.ageLabel}</Text>
        </View>
        {ouvert ? null : (
          <Text
            onPress={onOuvrir}
            accessibilityRole="button"
            style={styles.lien}
          >
            Modifier
          </Text>
        )}
      </View>

      {ouvert ? (
        <>
          <ChildForm values={values} onChange={setValues} errors={errors} />
          <Button
            label="Enregistrer"
            fullWidth
            loading={modifier.isPending}
            onPress={enregistrer}
          />
          <Button
            label="Annuler"
            variant="outline"
            fullWidth
            onPress={onFermer}
            style={styles.espace}
          />
        </>
      ) : (
        <>
          <ReadRow label="Date de naissance" value={fromIsoDate(enfant.birthDate)} />
          <ReadRow
            label="Diagnostic"
            value={DIAGNOSIS_STATUS_LABELS[enfant.diagnosisStatus]}
          />
          <ReadRow
            label="Besoins"
            value={enfant.needs.map(b => CHILD_NEED_LABELS[b]).join(', ')}
          />
          <ReadRow
            label="Approches suivies"
            value={enfant.approachesTried.map(a => APPROACH_LABELS[a]).join(', ')}
          />
          <ReadRow label="Notes" value={enfant.notes} />
          <Pressable
            onPress={demanderSuppression}
            accessibilityRole="button"
            style={styles.supprimer}
          >
            <Text style={styles.supprimerTexte}>
              {retirer.isPending ? 'Suppression…' : 'Supprimer cette fiche'}
            </Text>
          </Pressable>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { ...typography.h1, color: colors.text },
  loader: { marginTop: spacing.xl },
  vide: { ...typography.small, color: colors.textMuted, lineHeight: 18 },
  ficheHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  ficheTitre: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  nom: { ...typography.h2, color: colors.text },
  age: { ...typography.small, color: colors.textMuted },
  lien: { ...typography.smallStrong, color: colors.primary },
  espace: { marginTop: spacing.xs },
  supprimer: { marginTop: spacing.md, alignSelf: 'flex-start' },
  supprimerTexte: { ...typography.smallStrong, color: colors.danger },
});
