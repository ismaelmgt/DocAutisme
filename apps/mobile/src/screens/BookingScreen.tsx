import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPOINTMENT_PURPOSES,
  APPOINTMENT_PURPOSE_LABELS,
  CONSULTATION_TYPES,
  CONSULTATION_TYPE_LABELS,
  type AppointmentPurpose,
  type ConsultationType,
  type DaySlotsDto,
  type SlotDto,
} from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { ApiRequestError } from '../api/client';
import {
  useBookAppointment,
  useChildren,
  useRescheduleAppointment,
  useSlots,
} from '../api/hooks';
import { Button, Card, EmptyState, SectionLabel } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { MonthCalendar } from '../components/MonthCalendar';
import { CLAVIER } from '../components/clavier';

interface Props {
  specialistId: string;
  specialistName: string;
  /** Renseigné quand on déplace un rendez-vous plutôt que d'en prendre un. */
  rescheduleOf?: { id: string; startsAt: string };
  onBooked: () => void;
  onCancel: () => void;
}

/**
 * Deux mois : le calendrier rend une date lointaine atteignable, là où une
 * liste de quinze jours fermait la porte. Le serveur borne la fenêtre à 62.
 */
const WINDOW_DAYS = 60;

/**
 * Le mode de consultation n'est pas un détail du créneau : c'est la première
 * décision du parent. Se déplacer au cabinet ou ouvrir une visio n'engage pas
 * la même journée. On le demande donc avant la grille, et la grille ne montre
 * ensuite que ce qui correspond.
 */
const MODE_ICONS: Record<ConsultationType, IconName> = {
  CABINET: 'mapPin',
  DOMICILE: 'home',
  VISIO: 'video',
};

const MODE_HINTS: Record<ConsultationType, string> = {
  CABINET: 'Vous vous déplacez au cabinet du praticien.',
  DOMICILE: 'Le praticien se déplace chez vous.',
  VISIO: 'En vidéo, sans vous déplacer.',
};

type Step = 'mode' | 'slot' | 'details';

/**
 * Prise de rendez-vous, en trois temps : comment, quand, pourquoi.
 *
 * Le parent choisit un créneau réel, affiché depuis la grille du praticien.
 * Il ne formule plus un vœu de demi-journée que le praticien devait traduire
 * en date au fil d'une discussion.
 */
export function BookingScreen({
  specialistId,
  specialistName,
  rescheduleOf,
  onBooked,
  onCancel,
}: Props) {
  const insets = useSafeAreaInsets();

  const { from, to } = useMemo(() => {
    const now = new Date();
    const end = new Date(now.getTime() + WINDOW_DAYS * 86_400_000);
    return {
      from: now.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    };
  }, []);

  const { data, isLoading } = useSlots(specialistId, from, to);
  const { data: children } = useChildren(true);
  const book = useBookAppointment(specialistId);
  const move = useRescheduleAppointment();

  const [step, setStep] = useState<Step>('mode');
  const [mode, setMode] = useState<ConsultationType | null>(null);
  const [dayDate, setDayDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<SlotDto | null>(null);
  const [purpose, setPurpose] =
    useState<AppointmentPurpose>('FIRST_ASSESSMENT');
  const [childId, setChildId] = useState<string | undefined>();
  const [note, setNote] = useState('');

  const days = useMemo(() => data?.days ?? [], [data]);

  /**
   * Les modes proposés se déduisent des créneaux réellement libres : inutile
   * d'offrir « à domicile » si le praticien n'a rien ouvert dans ce mode.
   */
  const modes = useMemo(() => {
    const seen = new Map<ConsultationType, { count: number; next: string }>();
    for (const entry of days) {
      for (const s of entry.slots) {
        const found = seen.get(s.consultationType);
        if (found) found.count += 1;
        else seen.set(s.consultationType, { count: 1, next: s.startsAt });
      }
    }
    return CONSULTATION_TYPES.filter(type => seen.has(type)).map(type => ({
      type,
      ...seen.get(type)!,
    }));
  }, [days]);

  const singleMode = modes.length === 1;

  // Un seul mode : la question ne se pose pas, on ouvre directement la grille.
  useEffect(() => {
    if (singleMode && !mode) {
      setMode(modes[0].type);
      setStep('slot');
    }
  }, [singleMode, mode, modes]);

  const modeDays = useMemo<DaySlotsDto[]>(() => {
    if (!mode) return [];
    return days
      .map(entry => ({
        ...entry,
        slots: entry.slots.filter(s => s.consultationType === mode),
      }))
      .filter(entry => entry.slots.length > 0);
  }, [days, mode]);

  const day = modeDays.find(entry => entry.date === dayDate) ?? modeDays[0];

  const marks = useMemo(
    () =>
      Object.fromEntries(
        modeDays.map(entry => [entry.date, entry.slots.length]),
      ),
    [modeDays],
  );

  const chooseMode = (type: ConsultationType) => {
    setMode(type);
    setDayDate(null);
    setSlot(null);
    setStep('slot');
  };

  const goBack = () => {
    if (step === 'details') setStep('slot');
    else if (step === 'slot' && !singleMode) setStep('mode');
    else onCancel();
  };

  // Sur Android, le retour matériel recule d'une étape : fermer la feuille
  // entière parce qu'on veut corriger le mode fait tout recommencer.
  useEffect(() => {
    const atFirstStep = step === 'mode' || (singleMode && step === 'slot');
    if (atFirstStep) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep(step === 'details' ? 'slot' : 'mode');
      return true;
    });
    return () => listener.remove();
  }, [step, singleMode]);

  const submit = () => {
    if (!slot) return;

    if (rescheduleOf) {
      move.mutate(
        {
          id: rescheduleOf.id,
          startsAt: new Date(slot.startsAt),
          consultationType: slot.consultationType,
        },
        {
          onSuccess: appointment => {
            Alert.alert(
              'Rendez-vous déplacé',
              `${formatSlot(appointment.startsAt)} avec ${specialistName}.`,
              [{ text: 'Voir mes rendez-vous', onPress: onBooked }],
            );
          },
          onError: error => {
            Alert.alert('Déplacement impossible', (error as Error).message);
            setSlot(null);
            setStep('slot');
          },
        },
      );
      return;
    }

    book.mutate(
      {
        startsAt: new Date(slot.startsAt),
        consultationType: slot.consultationType,
        purpose,
        childId,
        note: note.trim() || undefined,
      },
      {
        onSuccess: appointment => {
          Alert.alert(
            appointment.awaitingConfirmation
              ? 'Demande envoyée'
              : 'Rendez-vous confirmé',
            appointment.awaitingConfirmation
              ? `${specialistName} vous confirmera ce créneau. Vous le retrouvez dans « Rendez-vous ».`
              : `${formatSlot(appointment.startsAt)} avec ${specialistName}.`,
            [{ text: 'Voir mes rendez-vous', onPress: onBooked }],
          );
        },
        onError: error => {
          // Le créneau a pu partir pendant l'hésitation : on remet la liste à jour.
          const message =
            error instanceof ApiRequestError
              ? error.message
              : (error as Error).message;
          Alert.alert('Réservation impossible', message);
          setSlot(null);
          setStep('slot');
        },
      },
    );
  };

  if (isLoading) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }

  const empty = days.length === 0;
  const atRoot = step === 'mode' || (singleMode && step === 'slot');
  const rawIndex = step === 'mode' ? 1 : step === 'slot' ? 2 : 3;
  const shownIndex = singleMode ? rawIndex - 1 : rawIndex;
  const shownCount = (rescheduleOf ? 2 : 3) - (singleMode ? 1 : 0);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={goBack} accessibilityRole="button" hitSlop={12}>
          <Icon
            name={atRoot ? 'close' : 'chevronLeft'}
            size={22}
            color={colors.textMuted}
          />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.title}>
            {rescheduleOf ? 'Déplacer le rendez-vous' : 'Prendre rendez-vous'}
          </Text>
          <Text style={styles.subtitle}>
            {rescheduleOf
              ? `${specialistName} · actuellement ${formatSlot(
                  rescheduleOf.startsAt,
                )}`
              : specialistName}
          </Text>
        </View>
        {empty || shownCount < 2 ? null : (
          <Text style={styles.stepBadge}>
            {shownIndex}/{shownCount}
          </Text>
        )}
      </View>

      {empty ? (
        <EmptyState
          title="Aucun créneau sur quinze jours"
          message={`${specialistName} n'a pas de disponibilité publiée pour le moment. Écrivez-lui depuis l'onglet Échanges.`}
          action={<Button label="Fermer" variant="outline" onPress={onCancel} />}
        />
      ) : (
        <ScrollView
      {...CLAVIER}
          contentContainerStyle={styles.content}
        >
          {step === 'mode' ? (
            <>
              <Text style={styles.question}>
                Comment souhaitez-vous consulter ?
              </Text>

              {modes.map(entry => (
                <Pressable
                  key={entry.type}
                  onPress={() => chooseMode(entry.type)}
                  accessibilityRole="button"
                  style={styles.modeCard}
                >
                  <View style={styles.modeIcon}>
                    <Icon
                      name={MODE_ICONS[entry.type]}
                      size={22}
                      color={colors.primaryDark}
                    />
                  </View>
                  <View style={styles.modeText}>
                    <Text style={styles.modeTitle}>
                      {CONSULTATION_TYPE_LABELS[entry.type]}
                    </Text>
                    <Text style={styles.modeHint}>{MODE_HINTS[entry.type]}</Text>
                    <Text style={styles.modeNext}>
                      {entry.count} créneau{entry.count > 1 ? 'x' : ''} · dès{' '}
                      {formatShort(entry.next)}
                    </Text>
                  </View>
                  <Icon name="chevronRight" size={18} color={colors.textFaint} />
                </Pressable>
              ))}

              {data?.autoConfirm ? (
                <View style={styles.instant}>
                  <Icon name="check" size={15} color={colors.success} />
                  <Text style={styles.instantText}>Confirmation immédiate</Text>
                </View>
              ) : (
                <View style={styles.pending}>
                  <Icon name="calendar" size={15} color={colors.premiumDark} />
                  <Text style={styles.pendingText}>
                    {specialistName} confirme chaque demande avant de bloquer le
                    créneau.
                  </Text>
                </View>
              )}
            </>
          ) : null}

          {step !== 'mode' && mode ? (
            <Pressable
              onPress={() => setStep('mode')}
              disabled={singleMode}
              accessibilityRole="button"
              style={styles.chosenMode}
            >
              <Icon
                name={MODE_ICONS[mode]}
                size={16}
                color={colors.primaryDark}
              />
              <Text style={styles.chosenModeText}>
                {CONSULTATION_TYPE_LABELS[mode]}
              </Text>
              {singleMode ? null : (
                <Text style={styles.chosenModeEdit}>Modifier</Text>
              )}
            </Pressable>
          ) : null}

          {step === 'slot' && day ? (
            <>
              <Text style={styles.question}>Quel jour ?</Text>

              <MonthCalendar
                marks={marks}
                selected={day.date}
                onSelect={key => {
                  setDayDate(key);
                  setSlot(null);
                }}
                minDate={from}
                maxDate={to}
              />

              <Text style={styles.chosenDay}>{day.label}</Text>

              {splitHalves(day.slots).map(group =>
                group.slots.length === 0 ? null : (
                  <Card key={group.label}>
                    <SectionLabel>{group.label}</SectionLabel>
                    <View style={styles.slotGrid}>
                      {group.slots.map(entry => {
                        const selected = slot?.startsAt === entry.startsAt;
                        return (
                          <Pressable
                            key={entry.startsAt}
                            onPress={() => setSlot(entry)}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            style={[styles.slot, selected && styles.slotOn]}
                          >
                            <Text
                              style={[
                                styles.slotTime,
                                selected && styles.slotTimeOn,
                              ]}
                            >
                              {formatTime(entry.startsAt)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </Card>
                ),
              )}
            </>
          ) : null}

          {/* Motif, enfant et mot libre ne se ressaisissent pas quand on
              déplace : ils suivent le rendez-vous d'origine. */}
          {step === 'details' && slot ? (
            <>
              <Pressable
                onPress={() => setStep('slot')}
                accessibilityRole="button"
                style={styles.recapCard}
              >
                <Icon name="calendar" size={18} color={colors.primaryDark} />
                <Text style={styles.recapCardText}>
                  {formatSlot(slot.startsAt)}
                </Text>
                <Text style={styles.chosenModeEdit}>Modifier</Text>
              </Pressable>

              <Card>
                <SectionLabel>Motif</SectionLabel>
                <View style={styles.purposeRow}>
                  {APPOINTMENT_PURPOSES.map(value => {
                    const selected = purpose === value;
                    return (
                      <Pressable
                        key={value}
                        onPress={() => setPurpose(value)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        style={[styles.purpose, selected && styles.purposeOn]}
                      >
                        <Text
                          style={[
                            styles.purposeText,
                            selected && styles.purposeTextOn,
                          ]}
                        >
                          {APPOINTMENT_PURPOSE_LABELS[value]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>

              {children && children.length > 0 ? (
                <Card>
                  <SectionLabel>Pour quel enfant ?</SectionLabel>
                  <View style={styles.purposeRow}>
                    {children.map(child => {
                      const selected = childId === child.id;
                      return (
                        <Pressable
                          key={child.id}
                          onPress={() =>
                            setChildId(selected ? undefined : child.id)
                          }
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          style={[styles.purpose, selected && styles.purposeOn]}
                        >
                          <Text
                            style={[
                              styles.purposeText,
                              selected && styles.purposeTextOn,
                            ]}
                          >
                            {child.firstName} · {child.ageLabel}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={styles.childHint}>
                    Le praticien verra la fiche de l'enfant : il n'aura pas à
                    refaire l'anamnèse.
                  </Text>
                </Card>
              ) : null}

              <Card>
                <SectionLabel>Un mot pour le praticien (facultatif)</SectionLabel>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Ce qui vous amène, en deux phrases."
                  placeholderTextColor={colors.textFaint}
                  multiline
                  style={styles.note}
                />
              </Card>
            </>
          ) : null}
        </ScrollView>
      )}

      {empty || step === 'mode' ? null : (
        <View
          style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}
        >
          <Text style={styles.recap}>
            {slot ? formatSlot(slot.startsAt) : 'Choisissez un créneau'}
          </Text>
          <Button
            label={
              rescheduleOf
                ? 'Déplacer ici'
                : step === 'slot'
                  ? 'Continuer'
                  : data?.autoConfirm
                    ? 'Réserver'
                    : 'Envoyer la demande'
            }
            fullWidth
            disabled={!slot}
            loading={book.isPending || move.isPending}
            onPress={
              step === 'slot' && !rescheduleOf
                ? () => setStep('details')
                : submit
            }
          />
        </View>
      )}
    </View>
  );
}

/** Midi coupe la journée en deux : c'est ainsi qu'on choisit une heure. */
function splitHalves(slots: SlotDto[]): { label: string; slots: SlotDto[] }[] {
  const morning: SlotDto[] = [];
  const afternoon: SlotDto[] = [];
  for (const entry of slots) {
    (new Date(entry.startsAt).getHours() < 13 ? morning : afternoon).push(entry);
  }
  return [
    { label: 'Matin', slots: morning },
    { label: 'Après-midi', slots: afternoon },
  ];
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShort(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSlot(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loader: { marginTop: spacing.xxl * 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerText: { flex: 1, gap: 2 },
  title: { ...typography.h2, color: colors.text },
  subtitle: { ...typography.small, color: colors.textMuted },
  stepBadge: {
    ...typography.micro,
    color: colors.textMuted,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  question: { ...typography.title, color: colors.text },
  chosenDay: {
    ...typography.smallStrong,
    color: colors.textMuted,
    textTransform: 'capitalize',
  },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  modeIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: { flex: 1, gap: 2 },
  modeTitle: { ...typography.bodyStrong, color: colors.text },
  modeHint: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  modeNext: {
    ...typography.micro,
    color: colors.primaryDark,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  chosenMode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chosenModeText: { ...typography.smallStrong, color: colors.primaryDark },
  chosenModeEdit: {
    ...typography.micro,
    color: colors.primaryDark,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  instant: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.successLight,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  instantText: { ...typography.smallStrong, color: colors.success },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.premiumTint,
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  pendingText: {
    ...typography.micro,
    color: colors.premiumDark,
    flex: 1,
    lineHeight: 16,
  },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minWidth: 92,
    alignItems: 'center',
  },
  slotOn: { backgroundColor: colors.primaryTint, borderColor: colors.primary },
  slotTime: { ...typography.bodyStrong, color: colors.text },
  slotTimeOn: { color: colors.primaryDark },
  recapCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  recapCardText: {
    ...typography.smallStrong,
    color: colors.primaryDark,
    flex: 1,
    textTransform: 'capitalize',
  },
  purposeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  purpose: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  purposeOn: {
    backgroundColor: colors.primaryTint,
    borderColor: colors.primary,
  },
  purposeText: { ...typography.small, color: colors.textMuted },
  purposeTextOn: { color: colors.primaryDark, fontWeight: '700' },
  childHint: {
    ...typography.micro,
    color: colors.textFaint,
    marginTop: spacing.sm,
    lineHeight: 16,
  },
  note: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: 84,
    textAlignVertical: 'top',
    ...typography.body,
    color: colors.text,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  recap: {
    ...typography.smallStrong,
    color: colors.text,
    textAlign: 'center',
    textTransform: 'capitalize',
  },
});
