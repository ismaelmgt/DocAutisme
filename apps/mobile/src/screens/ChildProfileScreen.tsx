import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { childInputSchema } from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { useCreateChild } from '../api/hooks';
import { Button } from '../components/ui';
import { Icon } from '../components/Icon';
import {
  CHILD_FORM_VIDE,
  ChildForm,
  type ChildFormValues,
} from '../components/ChildForm';
import { toIsoDate } from '../components/ParentIdentityForm';
import { ConsentementSante } from '../components/ConsentementSante';
import { CLAVIER } from '../components/clavier';

interface Props {
  onDone: () => void;
  onSkip: () => void;
}

/**
 * Profil de l'enfant, deuxième étape de l'entrée dans l'app.
 *
 * Ce n'est pas un formulaire de plus : il alimente la demande de rendez-vous,
 * ce qui évite au parent de réécrire l'histoire de son enfant à chaque
 * praticien. On demande une date de naissance et non un âge, parce qu'un âge
 * saisi une fois devient faux l'année suivante.
 */
export function ChildProfileScreen({ onDone, onSkip }: Props) {
  const insets = useSafeAreaInsets();
  const createChild = useCreateChild();

  const [values, setValues] = useState<ChildFormValues>(CHILD_FORM_VIDE);
  const [accord, setAccord] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = () => {
    const parsed = childInputSchema.safeParse({
      firstName: values.firstName,
      birthDate: toIsoDate(values.birthDate),
      diagnosisStatus: values.diagnosisStatus,
      needs: values.needs,
      approachesTried: values.approachesTried,
      notes: values.notes.trim() || undefined,
      healthConsent: accord,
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
    createChild.mutate(parsed.data, {
      onSuccess: onDone,
      onError: error =>
        Alert.alert('Enregistrement impossible', (error as Error).message),
    });
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
      {...CLAVIER}
        contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}
      >
        <View style={styles.progress}>
          <View style={[styles.step, styles.stepDone]} />
          <View style={[styles.step, styles.stepDone]} />
          <View style={styles.step} />
          <Text style={styles.stepLabel}>Étape 2 sur 3</Text>
        </View>

        <Text style={styles.title}>Parlez-nous de votre enfant</Text>
        <Text style={styles.subtitle}>
          Ces informations restent privées. Elles servent à trier l'annuaire et
          à donner du contexte quand vous écrivez à un praticien.
        </Text>

        <ChildForm values={values} onChange={setValues} errors={errors} />

        <ConsentementSante
          accepte={accord}
          onChange={setAccord}
          erreur={errors.healthConsent}
        />

        <View style={styles.privacy}>
          <Icon name="check" size={16} color={colors.success} />
          <Text style={styles.privacyText}>
            Données de santé au sens du RGPD. Elles ne sont jamais transmises à
            un praticien sans votre action, et vous pouvez les supprimer à tout
            moment.
          </Text>
        </View>
      </ScrollView>

      <View
        style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}
      >
        <Button
          label="Continuer"
          fullWidth
          disabled={!accord}
          loading={createChild.isPending}
          onPress={submit}
        />
        <Pressable
          onPress={onSkip}
          accessibilityRole="button"
          style={styles.skip}
        >
          <Text style={styles.skipText}>Passer pour l'instant</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.md,
  },
  step: {
    width: 46,
    height: 4,
    borderRadius: 999,
    backgroundColor: colors.border,
  },
  stepDone: { backgroundColor: colors.primary },
  stepLabel: { ...typography.micro, color: colors.textFaint, marginLeft: 4 },
  title: { ...typography.h1, color: colors.text, marginBottom: 6 },
  subtitle: {
    ...typography.small,
    color: colors.textMuted,
    lineHeight: 19,
    marginBottom: spacing.lg,
  },
  privacy: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    backgroundColor: colors.successLight,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.lg,
  },
  privacyText: {
    flex: 1,
    ...typography.micro,
    color: colors.success,
    lineHeight: 16,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  skip: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  skipText: { ...typography.small, color: colors.textMuted, fontWeight: '600' },
});
