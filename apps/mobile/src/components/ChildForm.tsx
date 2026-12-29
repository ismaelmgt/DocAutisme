import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  APPROACHES,
  APPROACH_LABELS,
  CHILD_NEEDS,
  CHILD_NEED_LABELS,
  DIAGNOSIS_STATUSES,
  DIAGNOSIS_STATUS_HINTS,
  DIAGNOSIS_STATUS_LABELS,
  type Approach,
  type ChildNeed,
  type DiagnosisStatus,
} from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Chip, SectionLabel } from './ui';
import { DateField } from './DateField';

/** Saisie d'une fiche enfant, telle qu'elle circule dans l'écran. */
export interface ChildFormValues {
  firstName: string;
  /** Au format JJ/MM/AAAA, converti à la soumission. */
  birthDate: string;
  diagnosisStatus: DiagnosisStatus;
  needs: ChildNeed[];
  approachesTried: Approach[];
  notes: string;
}

export const CHILD_FORM_VIDE: ChildFormValues = {
  firstName: '',
  birthDate: '',
  diagnosisStatus: 'DIAGNOSED',
  needs: [],
  approachesTried: [],
  notes: '',
};

function bascule<T>(liste: T[], valeur: T): T[] {
  return liste.includes(valeur) ? liste.filter(v => v !== valeur) : [...liste, valeur];
}

/**
 * Les champs d'une fiche enfant, partagés par l'ajout et la modification.
 *
 * La fiche porte tout ce qui sert à orienter : le diagnostic situe la famille
 * dans son parcours, les besoins déterminent les spécialités pertinentes, et
 * les approches déjà tentées évitent qu'on repropose ce qui a échoué. Deux
 * copies de ce formulaire dériveraient à la première correction.
 */
export function ChildForm({
  values,
  onChange,
  errors,
}: {
  values: ChildFormValues;
  onChange: (suite: ChildFormValues) => void;
  errors: Record<string, string>;
}) {
  const set = <K extends keyof ChildFormValues>(
    clef: K,
    valeur: ChildFormValues[K],
  ) => onChange({ ...values, [clef]: valeur });

  return (
    <>
      <View style={styles.section}>
        <SectionLabel>Prénom</SectionLabel>
        <TextInput
          value={values.firstName}
          onChangeText={valeur => set('firstName', valeur)}
          placeholder="Lucas"
          placeholderTextColor={colors.textFaint}
          style={[styles.input, errors.firstName ? styles.inputError : null]}
        />
        {errors.firstName ? (
          <Text style={styles.error}>{errors.firstName}</Text>
        ) : null}
      </View>

      <DateField
        label="Date de naissance"
        value={values.birthDate}
        onChange={valeur => set('birthDate', valeur)}
        error={errors.birthDate}
        // Une fiche enfant : inutile de proposer un siècle d'années.
        anneesEnArriere={25}
      />

      <View style={styles.section}>
        <SectionLabel>Où en êtes-vous ?</SectionLabel>
        <View style={styles.optionList}>
          {DIAGNOSIS_STATUSES.map(status => {
            const selected = values.diagnosisStatus === status;
            return (
              <Pressable
                key={status}
                onPress={() => set('diagnosisStatus', status)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.option, selected && styles.optionOn]}
              >
                <View style={[styles.radio, selected && styles.radioOn]} />
                <View style={styles.optionText}>
                  <Text style={styles.optionTitle}>
                    {DIAGNOSIS_STATUS_LABELS[status]}
                  </Text>
                  <Text
                    style={[styles.optionHint, selected && styles.optionHintOn]}
                  >
                    {DIAGNOSIS_STATUS_HINTS[status]}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <SectionLabel>Besoins prioritaires</SectionLabel>
        <View style={styles.chips}>
          {CHILD_NEEDS.map(need => (
            <Chip
              key={need}
              label={CHILD_NEED_LABELS[need]}
              selected={values.needs.includes(need)}
              onPress={() => set('needs', bascule(values.needs, need))}
            />
          ))}
        </View>
        {errors.needs ? <Text style={styles.error}>{errors.needs}</Text> : null}
      </View>

      <View style={styles.section}>
        <SectionLabel>Approches déjà suivies</SectionLabel>
        <View style={styles.chips}>
          {APPROACHES.map(approach => (
            <Chip
              key={approach}
              label={APPROACH_LABELS[approach]}
              selected={values.approachesTried.includes(approach)}
              onPress={() =>
                set('approachesTried', bascule(values.approachesTried, approach))
              }
            />
          ))}
        </View>
        <Text style={styles.hint}>
          Facultatif — pour ne pas vous reproposer ce qui a échoué.
        </Text>
      </View>

      <View style={styles.section}>
        <SectionLabel>Quelque chose à préciser ?</SectionLabel>
        <TextInput
          value={values.notes}
          onChangeText={valeur => set('notes', valeur)}
          placeholder="Lucas utilise quelques signes mais très peu de mots."
          placeholderTextColor={colors.textFaint}
          multiline
          style={[styles.input, styles.textarea]}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: spacing.md, gap: 6 },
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
  textarea: { minHeight: 90, textAlignVertical: 'top', paddingTop: 12 },
  error: { ...typography.micro, color: colors.danger },
  hint: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionList: { gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.border,
    marginTop: 2,
  },
  radioOn: { borderColor: colors.primary, borderWidth: 6 },
  optionText: { flex: 1, gap: 2 },
  optionTitle: { ...typography.bodyStrong, color: colors.text },
  optionHint: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  optionHintOn: { color: colors.primaryDark },
});
