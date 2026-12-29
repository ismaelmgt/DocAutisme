import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CONSULTATION_TYPE_LABELS,
  WEEKDAYS,
  WEEKDAY_LABELS,
  type Weekday,
} from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import {
  useAvailabilityExceptions,
  useAvailabilityRules,
  useCreateAvailabilityException,
  useCreateAvailabilityRule,
  useDeleteAvailabilityException,
  useDeleteAvailabilityRule,
  useMySpecialist,
  useSlots,
} from '../api/hooks';
import { Button, Card, SectionLabel } from '../components/ui';
import { Icon } from '../components/Icon';
import { FermetureSheet } from '../components/FermetureSheet';
import { MonthCalendar } from '../components/MonthCalendar';
import {
  AvailabilityRuleSheet,
  type RuleDraft,
} from '../components/AvailabilityRuleSheet';
import { CLAVIER } from '../components/clavier';

/** Deux mois d'agenda : au-delà, plus personne ne planifie. */
const AGENDA_DAYS = 60;

/**
 * Disponibilités du praticien, en une seule page.
 *
 * Elle suit l'ordre dans lequel on y pense : la **semaine type**, qui vaut
 * toutes les semaines ; les **fermetures**, qui l'entaillent ponctuellement ou
 * chaque semaine ; puis l'**agenda**, qui montre ce qu'un parent verra une fois
 * les deux combinés.
 *
 * Deux onglets séparaient auparavant la règle et l'exception. Ils obligeaient à
 * savoir d'avance dans lequel chercher — et une fonction qu'on ne trouve qu'en
 * la connaissant n'existe pas pour celui qui la cherche.
 */
export function PracticeAvailabilityScreen() {
  const insets = useSafeAreaInsets();
  const { data: rules, isLoading } = useAvailabilityRules(true);
  const { data: exceptions } = useAvailabilityExceptions(true);
  const createRule = useCreateAvailabilityRule();
  const deleteRule = useDeleteAvailabilityRule();
  const createException = useCreateAvailabilityException();
  const deleteException = useDeleteAvailabilityException();
  const [feuilleOuverte, setFeuilleOuverte] = useState(false);

  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // L'agenda montre ce qu'un parent verrait : la grille moins ce qui est pris.
  const { from, to } = useMemo(() => {
    const now = new Date();
    const end = new Date(now.getTime() + AGENDA_DAYS * 86_400_000);
    return {
      from: now.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    };
  }, []);
  const { data: fiches } = useMySpecialist(true);
  const mine = fiches?.[0];
  const { data: agenda } = useSlots(mine?.id ?? '', from, to, Boolean(mine));

  const marks = useMemo(
    () =>
      Object.fromEntries(
        (agenda?.days ?? []).map(entry => [entry.date, entry.slots.length]),
      ),
    [agenda],
  );
  const openDay =
    (agenda?.days ?? []).find(entry => entry.date === pickedDay) ??
    (agenda?.days ?? [])[0];

  const byDay = WEEKDAYS.map(day => ({
    day,
    rules: (rules ?? []).filter(rule => rule.weekday === day),
  }));
  const weekTotal = (rules ?? []).reduce((sum, rule) => sum + rule.slotsPerWeek, 0);
  const openDays = byDay.filter(entry => entry.rules.length > 0).length;

  /** Une plage posée sur trois jours, c'est trois règles : le serveur les veut une par une. */
  const submitRule = async (draft: RuleDraft) => {
    try {
      for (const weekday of draft.weekdays) {
        await createRule.mutateAsync({
          weekday: weekday as Weekday,
          startMinute: draft.startMinute,
          endMinute: draft.endMinute,
          slotMinutes: draft.slotMinutes,
          breakMinutes: draft.breakMinutes,
          consultationType: draft.consultationType,
          validFrom: draft.validFrom ? new Date(draft.validFrom) : undefined,
          validUntil: draft.validUntil ? new Date(draft.validUntil) : undefined,
        });
      }
      setSheetOpen(false);
    } catch (error) {
      Alert.alert('Plage refusée', (error as Error).message);
    }
  };

  const closeDay = (dateKey: string) => {
    Alert.alert(
      'Fermer cette journée ?',
      `${formatLongDay(dateKey)} ne sera plus réservable.`,
      [
        { text: 'Garder', style: 'cancel' },
        { text: 'Autre fermeture…', onPress: () => setFeuilleOuverte(true) },
        {
          text: 'Fermer',
          style: 'destructive',
          onPress: () =>
            createException.mutate(
              { date: new Date(dateKey), isOpening: false },
              {
                onError: error =>
                  Alert.alert('Refusé', (error as Error).message),
              },
            ),
        },
      ],
    );
  };

  if (isLoading) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }

  return (
    <>
    <ScrollView
      {...CLAVIER} style={styles.container} contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}>
      <Text style={styles.pageTitle}>Mes disponibilités</Text>

      {(rules ?? []).length === 0 ? (
        <View style={styles.warning}>
          <Icon name="calendar" size={16} color={colors.premiumDark} />
          <Text style={styles.warningText}>
            Sans plage publiée, personne ne peut réserver. Décrivez votre
            semaine type.
          </Text>
        </View>
      ) : null}


      <View style={styles.section}>
        <Text style={styles.sectionTitre}>Semaine type</Text>
        <Text style={styles.sectionChapeau}>La règle générale : ce qui vaut toutes les semaines.</Text>
      </View>
          <Text style={styles.summary}>
            {weekTotal} créneau{weekTotal > 1 ? 'x' : ''} par semaine, sur{' '}
            {openDays} jour{openDays > 1 ? 's' : ''}.
          </Text>

          {byDay.map(entry => (
            <Card key={entry.day}>
              <View style={styles.dayHead}>
                <SectionLabel>{WEEKDAY_LABELS[entry.day]}</SectionLabel>
                {entry.rules.length === 0 ? (
                  <Text style={styles.closed}>Fermé</Text>
                ) : null}
              </View>

              {entry.rules.map(rule => (
                <View key={rule.id} style={styles.line}>
                  <View style={styles.lineInfo}>
                    <Text style={styles.lineTitle}>{rule.rangeLabel}</Text>
                    <Text style={styles.lineMeta}>
                      {CONSULTATION_TYPE_LABELS[rule.consultationType]} ·{' '}
                      {rule.slotMinutes} min
                      {rule.breakMinutes > 0 ? ` + ${rule.breakMinutes} min` : ''} ·{' '}
                      {rule.slotsPerWeek} créneau{rule.slotsPerWeek > 1 ? 'x' : ''}
                    </Text>
                    {rule.validFrom || rule.validUntil ? (
                      <Text style={styles.validity}>
                        {rule.validFrom
                          ? `à partir du ${formatLongDay(rule.validFrom)}`
                          : ''}
                        {rule.validFrom && rule.validUntil ? ' · ' : ''}
                        {rule.validUntil
                          ? `jusqu'au ${formatLongDay(rule.validUntil)}`
                          : ''}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    onPress={() =>
                      Alert.alert(
                        'Retirer cette plage ?',
                        `${WEEKDAY_LABELS[entry.day]} ${rule.rangeLabel}`,
                        [
                          { text: 'Garder', style: 'cancel' },
                          {
                            text: 'Retirer',
                            style: 'destructive',
                            onPress: () => deleteRule.mutate(rule.id),
                          },
                        ],
                      )
                    }
                    accessibilityRole="button"
                    style={styles.remove}
                  >
                    Retirer
                  </Text>
                </View>
              ))}
            </Card>
          ))}

          <Button
            label="Ajouter une plage"
            icon="calendar"
            fullWidth
            onPress={() => setSheetOpen(true)}
          />

      <View style={styles.section}>
        <Text style={styles.sectionTitre}>Congés et fermetures</Text>
        <Text style={styles.sectionChapeau}>Les exceptions : une journée, une période, ou un jour chaque semaine.</Text>
      </View>
          <Card>
            {(exceptions ?? []).length === 0 ? (
              <Text style={styles.empty}>Aucune fermeture prévue.</Text>
            ) : (
              (exceptions ?? []).map(exception => (
                <View key={exception.id} style={styles.line}>
                  <View style={styles.lineInfo}>
                    <Text style={styles.lineTitle}>{exception.label}</Text>
                    {exception.reason ? (
                      <Text style={styles.lineMeta}>{exception.reason}</Text>
                    ) : null}
                  </View>
                  <Text
                    onPress={() => deleteException.mutate(exception.id)}
                    accessibilityRole="button"
                    style={styles.remove}
                  >
                    Retirer
                  </Text>
                </View>
              ))
            )}
            <Text style={styles.hint}>
              Une journée, une période, ou un jour chaque semaine — congés,
              formation, jour non travaillé.
            </Text>
            <Button
              label="Ajouter une fermeture"
              icon="calendar"
              fullWidth
              onPress={() => setFeuilleOuverte(true)}
              style={styles.actionCarte}
            />
          </Card>

      <View style={styles.section}>
        <Text style={styles.sectionTitre}>Agenda</Text>
        <Text style={styles.sectionChapeau}>Ce qu’un parent voit : votre semaine type, moins les fermetures et les rendez-vous pris.</Text>
      </View>
          <MonthCalendar
            marks={marks}
            selected={openDay?.date ?? null}
            onSelect={setPickedDay}
            minDate={from}
            maxDate={to}
          />

          {openDay ? (
            <Card>
              <SectionLabel>{openDay.label}</SectionLabel>
              <View style={styles.slotGrid}>
                {openDay.slots.map(slot => (
                  <View key={slot.startsAt} style={styles.slot}>
                    <Text style={styles.slotTime}>
                      {new Date(slot.startsAt).toLocaleTimeString('fr-FR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                    <Text
                      style={styles.slotMode}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {CONSULTATION_TYPE_LABELS[slot.consultationType]}
                    </Text>
                  </View>
                ))}
              </View>
              <Text style={styles.hint}>
                Ce qu'un parent peut réserver ce jour-là : votre semaine type,
                moins les rendez-vous déjà pris.
              </Text>
              <Button
                label="Fermer cette journée"
                variant="outline"
                fullWidth
                onPress={() => closeDay(openDay.date)}
                style={styles.spaced}
              />
            </Card>
          ) : (
            <Card>
              <Text style={styles.hint}>
                Aucun créneau ouvert sur les deux prochains mois.
              </Text>
            </Card>
          )}

      <AvailabilityRuleSheet
        visible={sheetOpen}
        pending={createRule.isPending}
        onClose={() => setSheetOpen(false)}
        onSubmit={submitRule}
      />
    </ScrollView>

      <FermetureSheet
        visible={feuilleOuverte}
        enCours={createException.isPending}
        onClose={() => setFeuilleOuverte(false)}
        onValider={input =>
          createException.mutate(input, {
            onSuccess: () => setFeuilleOuverte(false),
            onError: error => Alert.alert('Refusé', (error as Error).message),
          })
        }
      />
    </>
  );
}

/** « 2026-10-14 » → « mardi 14 octobre ». */
function formatLongDay(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  loader: { marginTop: spacing.xxl * 2 },
  // Une seule page, rythmée par ses titres de section : le praticien décrit sa
  // semaine type, pose ses exceptions, puis vérifie le résultat. Deux onglets
  // l'obligeaient à savoir dans lequel chercher.
  section: { marginTop: spacing.md, gap: 2 },
  sectionTitre: { ...typography.h2, color: colors.text },
  sectionChapeau: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  pageTitle: { ...typography.h1, color: colors.text, marginBottom: spacing.xs },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.premiumTint,
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  warningText: {
    ...typography.micro,
    color: colors.premiumDark,
    flex: 1,
    lineHeight: 16,
  },
  summary: { ...typography.small, color: colors.textMuted },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.sm,
  },
  // Trois par ligne, tous de la même taille. Avec une simple largeur minimale,
  // « Téléconsultation » produisait une boîte plus large qu'« Au cabinet » et
  // la grille devenait irrégulière — alors que ces créneaux sont équivalents et
  // doivent se lire comme tels.
  slot: {
    width: '31%',
    height: 54,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotTime: { ...typography.bodyStrong, color: colors.text },
  slotMode: { fontSize: 10, color: colors.textMuted, textAlign: 'center' },
  actionCarte: { marginTop: spacing.md },
  hint: { ...typography.micro, color: colors.textFaint, lineHeight: 16 },
  spaced: { marginTop: spacing.sm },
  dayHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closed: { ...typography.micro, color: colors.textFaint },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  lineInfo: { flex: 1, gap: 2 },
  lineTitle: { ...typography.bodyStrong, color: colors.text },
  lineMeta: { ...typography.micro, color: colors.textMuted },
  validity: { ...typography.micro, color: colors.primaryDark },
  remove: { ...typography.smallStrong, color: colors.danger },
  empty: { ...typography.small, color: colors.textFaint, paddingVertical: 6 },
});
