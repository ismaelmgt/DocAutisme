import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  PARENT_RELATIONSHIPS,
  PARENT_RELATIONSHIP_LABELS,
  type ParentRelationship,
} from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { DateField } from './DateField';

// Réexport : plusieurs écrans importent encore ces fonctions depuis ici.
export { formatFrenchDate, fromIsoDate, toIsoDate } from './dates';
import { SectionLabel, Field } from './ui';

/** État du formulaire : tout en texte, converti au moment de la validation. */
export interface ParentIdentityValues {
  firstName: string;
  lastName: string;
  birthDate: string;
  relationship: ParentRelationship;
  addressLine: string;
  postalCode: string;
  city: string;
}

export const EMPTY_IDENTITY: ParentIdentityValues = {
  firstName: '',
  lastName: '',
  birthDate: '',
  relationship: 'MOTHER',
  addressLine: '',
  postalCode: '',
  city: '',
};

interface Props {
  values: ParentIdentityValues;
  onChange: (values: ParentIdentityValues) => void;
  errors: Record<string, string>;
}

/**
 * Identité civile du parent.
 *
 * Le même formulaire sert à l'inscription et à la correction depuis l'espace
 * parent : les règles et les libellés ne peuvent pas diverger entre les deux.
 */
export function ParentIdentityForm({ values, onChange, errors }: Props) {
  const set = <K extends keyof ParentIdentityValues>(
    key: K,
    value: ParentIdentityValues[K],
  ) => onChange({ ...values, [key]: value });

  return (
    <View>
      <View style={styles.row}>
        <View style={styles.rowItem}>
          <Field
            label="Prénom"
            value={values.firstName}
            onChange={v => set('firstName', v)}
            placeholder="Marie"
            error={errors.firstName}
          />
        </View>
        <View style={styles.rowItem}>
          <Field
            label="Nom"
            value={values.lastName}
            onChange={v => set('lastName', v)}
            placeholder="Dupont"
            error={errors.lastName}
          />
        </View>
      </View>

      <DateField
        label="Votre date de naissance"
        value={values.birthDate}
        onChange={v => set('birthDate', v)}
        error={errors.birthDate}
      />

      <View style={styles.field}>
        <SectionLabel>Vous êtes</SectionLabel>
        <View style={styles.optionRow}>
          {PARENT_RELATIONSHIPS.map(relationship => {
            const selected = values.relationship === relationship;
            return (
              <Pressable
                key={relationship}
                onPress={() => set('relationship', relationship)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.option, selected && styles.optionOn]}
              >
                <Text
                  style={[styles.optionText, selected && styles.optionTextOn]}
                >
                  {PARENT_RELATIONSHIP_LABELS[relationship]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {errors.relationship ? (
          <Text style={styles.error}>{errors.relationship}</Text>
        ) : null}
      </View>

      <Field
        label="Adresse"
        value={values.addressLine}
        onChange={v => set('addressLine', v)}
        placeholder="14 rue de Belleville"
        error={errors.addressLine}
      />

      <View style={styles.row}>
        <View style={styles.rowNarrow}>
          <Field
            label="Code postal"
            value={values.postalCode}
            onChange={v => set('postalCode', v.replace(/\D/g, '').slice(0, 5))}
            placeholder="75020"
            keyboardType="number-pad"
            maxLength={5}
            error={errors.postalCode}
          />
        </View>
        <View style={styles.rowItem}>
          <Field
            label="Ville"
            value={values.city}
            onChange={v => set('city', v)}
            placeholder="Paris"
            error={errors.city}
          />
        </View>
      </View>

      <Text style={styles.privacy}>
        Ces informations ne sont jamais publiées dans l'annuaire. Un praticien
        les voit uniquement lorsque vous le contactez.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  rowItem: { flex: 1 },
  rowNarrow: { width: 110 },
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
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  optionOn: {
    backgroundColor: colors.primaryTint,
    borderColor: colors.primary,
  },
  optionText: { ...typography.small, color: colors.textMuted },
  optionTextOn: { color: colors.primaryDark, fontWeight: '700' },
  privacy: { ...typography.micro, color: colors.textFaint, lineHeight: 16 },
});
