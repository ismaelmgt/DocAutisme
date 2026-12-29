import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CONSULTATION_TYPES,
  CONSULTATION_TYPE_LABELS,
  SLOT_DURATIONS,
  WEEKDAYS,
  WEEKDAY_LABELS,
  formatMinuteOfDay,
  type ConsultationType,
  type Weekday,
} from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Button, SectionLabel } from './ui';
import { Icon } from './Icon';
import { formatFrenchDate, toIsoDate } from './ParentIdentityForm';
import { CLAVIER } from './clavier';

export interface RuleDraft {
  weekdays: Weekday[];
  startMinute: number;
  endMinute: number;
  slotMinutes: number;
  breakMinutes: number;
  consultationType: ConsultationType;
  validFrom: string | null;
  validUntil: string | null;
}

interface Props {
  visible: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (draft: RuleDraft) => void;
}

/** Bornes raisonnables d'une journée de consultation. */
const DAY_START = 7 * 60;
const DAY_END = 21 * 60;
const STEP = 15;

/**
 * Pose d'une plage de disponibilité.
 *
 * Dans une feuille à part : la grille de la semaine se lit, elle ne se lit pas
 * à travers un formulaire de six lignes de pastilles. Et la plage se pose sur
 * plusieurs jours d'un coup — « le lundi, le mardi et le jeudi de 9 h à 12 h 30 »
 * est une seule décision, pas trois saisies.
 */
export function AvailabilityRuleSheet({ visible, pending, onClose, onSubmit }: Props) {
  const insets = useSafeAreaInsets();

  const [weekdays, setWeekdays] = useState<Weekday[]>([1]);
  const [startMinute, setStartMinute] = useState(9 * 60);
  const [endMinute, setEndMinute] = useState(12 * 60 + 30);
  const [slotMinutes, setSlotMinutes] = useState<number>(45);
  const [breakMinutes, setBreakMinutes] = useState(15);
  const [consultationType, setConsultationType] = useState<ConsultationType>('CABINET');
  const [showPeriod, setShowPeriod] = useState(false);
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Ce que la plage produira : le praticien doit le voir avant de valider.
  const perDay = useMemo(() => {
    const step = slotMinutes + breakMinutes;
    let count = 0;
    for (let m = startMinute; m + slotMinutes <= endMinute; m += step) count += 1;
    return count;
  }, [startMinute, endMinute, slotMinutes, breakMinutes]);

  const toggleDay = (day: Weekday) =>
    setWeekdays(current =>
      current.includes(day) ? current.filter(d => d !== day) : [...current, day].sort(),
    );

  const submit = () => {
    if (weekdays.length === 0) {
      setError('Choisissez au moins un jour.');
      return;
    }
    if (perDay === 0) {
      setError('La plage est trop courte pour une consultation.');
      return;
    }
    const fromIso = validFrom.trim() ? toIsoDate(validFrom) : null;
    const untilIso = validUntil.trim() ? toIsoDate(validUntil) : null;
    if ((validFrom.trim() && !fromIso) || (validUntil.trim() && !untilIso)) {
      setError('Dates de période attendues au format JJ/MM/AAAA.');
      return;
    }
    setError(null);
    onSubmit({
      weekdays,
      startMinute,
      endMinute,
      slotMinutes,
      breakMinutes,
      consultationType,
      validFrom: fromIso,
      validUntil: untilIso,
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.head}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
            <Icon name="close" size={22} color={colors.textMuted} />
          </Pressable>
          <Text style={styles.title}>Nouvelle plage</Text>
        </View>

        <ScrollView
      {...CLAVIER} contentContainerStyle={styles.content}>
          <View style={styles.block}>
            <SectionLabel>Quels jours ?</SectionLabel>
            <View style={styles.dayRow}>
              {WEEKDAYS.map(day => {
                const on = weekdays.includes(day);
                return (
                  <Pressable
                    key={day}
                    onPress={() => toggleDay(day)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={WEEKDAY_LABELS[day]}
                    style={[styles.day, on && styles.dayOn]}
                  >
                    <Text style={[styles.dayText, on && styles.dayTextOn]}>
                      {WEEKDAY_LABELS[day].slice(0, 3)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.hint}>
              La plage sera posée à l'identique sur chaque jour coché.
            </Text>
          </View>

          <View style={styles.block}>
            <SectionLabel>De quelle heure à quelle heure ?</SectionLabel>
            <View style={styles.timeRow}>
              <Stepper
                label="Début"
                value={startMinute}
                min={DAY_START}
                max={endMinute - slotMinutes}
                onChange={setStartMinute}
              />
              <Stepper
                label="Fin"
                value={endMinute}
                min={startMinute + slotMinutes}
                max={DAY_END}
                onChange={setEndMinute}
              />
            </View>
          </View>

          <View style={styles.block}>
            <SectionLabel>Une consultation dure</SectionLabel>
            <View style={styles.chipRow}>
              {SLOT_DURATIONS.map(duration => (
                <Choice
                  key={duration}
                  label={`${duration} min`}
                  selected={slotMinutes === duration}
                  onPress={() => setSlotMinutes(duration)}
                />
              ))}
            </View>
            <SectionLabel>Battement entre deux</SectionLabel>
            <View style={styles.chipRow}>
              {[0, 10, 15, 30].map(value => (
                <Choice
                  key={value}
                  label={value === 0 ? 'Aucun' : `${value} min`}
                  selected={breakMinutes === value}
                  onPress={() => setBreakMinutes(value)}
                />
              ))}
            </View>
          </View>

          <View style={styles.block}>
            <SectionLabel>Où ?</SectionLabel>
            <View style={styles.chipRow}>
              {CONSULTATION_TYPES.map(type => (
                <Choice
                  key={type}
                  label={CONSULTATION_TYPE_LABELS[type]}
                  selected={consultationType === type}
                  onPress={() => setConsultationType(type)}
                />
              ))}
            </View>
          </View>

          <Pressable
            onPress={() => setShowPeriod(v => !v)}
            accessibilityRole="button"
            style={styles.periodToggle}
          >
            <Text style={styles.periodToggleText}>
              {showPeriod ? 'Sans limite de date' : 'Limiter à une période'}
            </Text>
            <Icon
              name={showPeriod ? 'close' : 'calendar'}
              size={15}
              color={colors.primaryDark}
            />
          </Pressable>

          {showPeriod ? (
            <View style={styles.block}>
              <View style={styles.timeRow}>
                <TextInput
                  value={validFrom}
                  onChangeText={value => setValidFrom(formatFrenchDate(value, validFrom))}
                  placeholder="Du JJ/MM/AAAA"
                  placeholderTextColor={colors.textFaint}
                  keyboardType="number-pad"
                  maxLength={10}
                  style={styles.input}
                />
                <TextInput
                  value={validUntil}
                  onChangeText={value => setValidUntil(formatFrenchDate(value, validUntil))}
                  placeholder="Au JJ/MM/AAAA"
                  placeholderTextColor={colors.textFaint}
                  keyboardType="number-pad"
                  maxLength={10}
                  style={styles.input}
                />
              </View>
            </View>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <Text style={styles.preview}>
            {perDay === 0
              ? 'Plage trop courte pour une consultation'
              : `${perDay} créneau${perDay > 1 ? 'x' : ''} par jour · ${
                  weekdays.length
                } jour${weekdays.length > 1 ? 's' : ''} = ${perDay * weekdays.length} par semaine`}
          </Text>
          <Button
            label={weekdays.length > 1 ? 'Ajouter ces plages' : 'Ajouter la plage'}
            fullWidth
            loading={pending}
            disabled={perDay === 0 || weekdays.length === 0}
            onPress={submit}
          />
        </View>
      </View>
    </Modal>
  );
}

/** Réglage d'une heure au quart d'heure : deux touches, pas une liste de 27. */
function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const canDown = value - STEP >= min;
  const canUp = value + STEP <= max;
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperRow}>
        <Pressable
          onPress={() => canDown && onChange(value - STEP)}
          disabled={!canDown}
          accessibilityRole="button"
          accessibilityLabel={`${label} moins un quart d'heure`}
          hitSlop={8}
          style={[styles.stepperButton, !canDown && styles.stepperOff]}
        >
          <Text style={styles.stepperSign}>−</Text>
        </Pressable>
        <Text style={styles.stepperValue}>{formatMinuteOfDay(value)}</Text>
        <Pressable
          onPress={() => canUp && onChange(value + STEP)}
          disabled={!canUp}
          accessibilityRole="button"
          accessibilityLabel={`${label} plus un quart d'heure`}
          hitSlop={8}
          style={[styles.stepperButton, !canUp && styles.stepperOff]}
        >
          <Text style={styles.stepperSign}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { ...typography.h2, color: colors.text },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  block: { gap: spacing.sm },
  hint: { ...typography.micro, color: colors.textFaint, lineHeight: 16 },
  dayRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  day: {
    width: 46,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dayOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  dayText: { ...typography.smallStrong, color: colors.text },
  dayTextOn: { color: '#fff' },
  timeRow: { flexDirection: 'row', gap: spacing.md },
  stepper: { flex: 1, gap: 4 },
  stepperLabel: { ...typography.micro, color: colors.textMuted },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  stepperButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperOff: { opacity: 0.35 },
  stepperSign: { ...typography.title, color: colors.primaryDark },
  stepperValue: { ...typography.bodyStrong, color: colors.text },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipOn: { backgroundColor: colors.primaryTint, borderColor: colors.primary },
  chipText: { ...typography.small, color: colors.textMuted },
  chipTextOn: { color: colors.primaryDark, fontWeight: '700' },
  periodToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingVertical: 6,
  },
  periodToggleText: {
    ...typography.smallStrong,
    color: colors.primaryDark,
    textDecorationLine: 'underline',
  },
  input: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    ...typography.body,
    color: colors.text,
  },
  error: { ...typography.small, color: colors.danger },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  preview: { ...typography.smallStrong, color: colors.text, textAlign: 'center' },
});
