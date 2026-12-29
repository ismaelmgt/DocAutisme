import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { parentProfileSchema } from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { useParentProfile, useSaveParentProfile } from '../api/hooks';
import { Button, Card, SectionLabel } from '../components/ui';
import {
  EMPTY_IDENTITY,
  ParentIdentityForm,
  fromIsoDate,
  toIsoDate,
  type ParentIdentityValues,
} from '../components/ParentIdentityForm';
import { CLAVIER } from '../components/clavier';

interface Props {
  onDone: () => void;
}

/**
 * Mes informations.
 *
 * Sert à deux situations : corriger sa fiche, et la compléter pour les comptes
 * ouverts avant qu'elle soit exigée. Le formulaire est le même que celui de
 * l'inscription, et il est validé par le même schéma.
 */
export function ParentProfileScreen({ onDone }: Props) {
  const insets = useSafeAreaInsets();
  const { data: profile, isLoading } = useParentProfile(true);
  const save = useSaveParentProfile();

  const [values, setValues] = useState<ParentIdentityValues>(EMPTY_IDENTITY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);

  // Une seule recopie : sans ce garde, un rafraîchissement en arrière-plan
  // écraserait ce que l'utilisateur est en train de taper.
  useEffect(() => {
    if (loaded || isLoading) return;
    if (profile) {
      setValues({
        firstName: profile.firstName,
        lastName: profile.lastName,
        birthDate: fromIsoDate(profile.birthDate),
        relationship: profile.relationship,
        addressLine: profile.addressLine,
        postalCode: profile.postalCode,
        city: profile.city,
      });
    }
    setLoaded(true);
  }, [profile, isLoading, loaded]);

  const submit = () => {
    const parsed = parentProfileSchema.safeParse({
      ...values,
      birthDate: toIsoDate(values.birthDate),
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '_');
        next[key] ??= issue.message;
      }
      if (toIsoDate(values.birthDate) === '') {
        next.birthDate = 'Date attendue au format JJ/MM/AAAA';
      }
      setErrors(next);
      return;
    }

    setErrors({});
    save.mutate(parsed.data, {
      onSuccess: onDone,
      onError: error =>
        Alert.alert('Enregistrement impossible', (error as Error).message),
    });
  };

  if (isLoading) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }

  return (
    <ScrollView
      {...CLAVIER}
      style={[styles.container, { paddingTop: insets.top }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}
    >
      <View style={styles.intro}>
        <Text style={styles.title}>Mes informations</Text>
        <Text style={styles.subtitle}>
          {profile
            ? 'Elles accompagnent vos demandes de rendez-vous.'
            : 'Votre compte a été créé avant que ces informations soient demandées.'}
        </Text>
      </View>

      <Card>
        <SectionLabel>Identité</SectionLabel>
        <ParentIdentityForm
          values={values}
          onChange={setValues}
          errors={errors}
        />
      </Card>

      {profile ? (
        <View style={styles.department}>
          <Text style={styles.departmentLabel}>Secteur de recherche</Text>
          <Text style={styles.departmentValue}>
            {profile.department} — {profile.departmentLabel}
          </Text>
          <Text style={styles.departmentHint}>
            Déduit de votre code postal, utilisé pour trier l'annuaire par
            proximité.
          </Text>
        </View>
      ) : null}

      <Button
        label="Enregistrer"
        fullWidth
        loading={save.isPending}
        onPress={submit}
        style={styles.submit}
      />
      <Button label="Annuler" variant="outline" fullWidth onPress={onDone} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  loader: { marginTop: spacing.xxl * 2 },
  intro: { gap: 4 },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.small, color: colors.textMuted, lineHeight: 18 },
  department: {
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
  },
  departmentLabel: {
    ...typography.micro,
    color: colors.primaryDark,
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  departmentValue: { ...typography.bodyStrong, color: colors.text },
  departmentHint: {
    ...typography.micro,
    color: colors.textMuted,
    lineHeight: 16,
  },
  submit: { marginTop: spacing.xs },
});
