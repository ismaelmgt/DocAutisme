import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Icon } from './Icon';

interface Props {
  /** Nombre de créneaux par jour, indexé par clé AAAA-MM-JJ. */
  marks: Record<string, number>;
  selected: string | null;
  onSelect: (dateKey: string) => void;
  /** Bornes navigables, en clés AAAA-MM-JJ. */
  minDate: string;
  maxDate: string;
}

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/**
 * Calendrier mensuel.
 *
 * Une liste de jours ne dit pas « quand puis-je », elle dit « voici les
 * quatorze prochains ». Sur un mois affiché d'un bloc, les jours ouverts se
 * repèrent d'un coup d'œil, et une disponibilité lointaine reste atteignable.
 *
 * Les clés sont manipulées comme des chaînes AAAA-MM-JJ : aucune conversion de
 * fuseau ne vient décaler une case.
 */
export function MonthCalendar({
  marks,
  selected,
  onSelect,
  minDate,
  maxDate,
}: Props) {
  const [cursor, setCursor] = useState(() =>
    monthOf(selected ?? firstMarked(marks) ?? minDate),
  );

  const minMonth = monthOf(minDate);
  const maxMonth = monthOf(maxDate);
  const canPrev = cursor > minMonth;
  const canNext = cursor < maxMonth;

  const cells = useMemo(() => buildGrid(cursor), [cursor]);
  const todayKey = todayLocalKey();

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Pressable
          onPress={() => canPrev && setCursor(shiftMonth(cursor, -1))}
          disabled={!canPrev}
          accessibilityRole="button"
          accessibilityLabel="Mois précédent"
          hitSlop={10}
          style={[styles.nav, !canPrev && styles.navOff]}
        >
          <Icon
            name="chevronLeft"
            size={18}
            color={canPrev ? colors.text : colors.textFaint}
          />
        </Pressable>

        <Text style={styles.month}>{monthLabel(cursor)}</Text>

        <Pressable
          onPress={() => canNext && setCursor(shiftMonth(cursor, 1))}
          disabled={!canNext}
          accessibilityRole="button"
          accessibilityLabel="Mois suivant"
          hitSlop={10}
          style={[styles.nav, !canNext && styles.navOff]}
        >
          <Icon
            name="chevronRight"
            size={18}
            color={canNext ? colors.text : colors.textFaint}
          />
        </Pressable>
      </View>

      <View style={styles.weekdays}>
        {WEEKDAYS.map((letter, index) => (
          <Text key={index} style={styles.weekday}>
            {letter}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((key, index) => {
          if (!key) return <View key={`void-${index}`} style={styles.cell} />;

          const count = marks[key] ?? 0;
          const open = count > 0;
          const on = key === selected;

          return (
            <Pressable
              key={key}
              onPress={() => open && onSelect(key)}
              disabled={!open}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: !open }}
              accessibilityLabel={`${key}${open ? `, ${count} créneaux` : ', aucun créneau'}`}
              style={styles.cell}
            >
              <View
                style={[
                  styles.day,
                  on && styles.dayOn,
                  !on && key === todayKey && styles.dayToday,
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    !open && styles.dayTextOff,
                    on && styles.dayTextOn,
                  ]}
                >
                  {Number(key.slice(8))}
                </Text>
              </View>
              <View
                style={[
                  styles.dot,
                  open && styles.dotOpen,
                  open && count >= 5 && styles.dotFull,
                  on && styles.dotOn,
                ]}
              />
            </Pressable>
          );
        })}
      </View>

      <View style={styles.legend}>
        <View style={[styles.dot, styles.dotOpen]} />
        <Text style={styles.legendText}>Quelques créneaux</Text>
        <View style={[styles.dot, styles.dotFull, styles.legendSpacer]} />
        <Text style={styles.legendText}>Large choix</Text>
      </View>
    </View>
  );
}

// ─── Clés et grilles ──────────────────────────────────────────────────────────

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function todayLocalKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** « AAAA-MM » : comparable avec `<` et `>` sans repasser par une Date. */
function monthOf(dateKey: string): string {
  return dateKey.slice(0, 7);
}

function shiftMonth(month: string, delta: number): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1 + delta;
  return `${year + Math.floor(index / 12)}-${pad(((index % 12) + 12) % 12 + 1)}`;
}

function monthLabel(month: string): string {
  const date = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
  return date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function firstMarked(marks: Record<string, number>): string | null {
  const keys = Object.keys(marks).sort();
  return keys[0] ?? null;
}

/** Grille de 7 colonnes, semaine commençant lundi, cases vides en tête. */
function buildGrid(month: string): (string | null)[] {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1;
  const first = new Date(year, index, 1);
  const lead = (first.getDay() + 6) % 7; // dimanche = 0 côté JS
  const length = new Date(year, index + 1, 0).getDate();

  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= length; day += 1) {
    cells.push(`${year}-${pad(index + 1)}-${pad(day)}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nav: { padding: 4 },
  navOff: { opacity: 0.35 },
  month: {
    ...typography.bodyStrong,
    color: colors.text,
    textTransform: 'capitalize',
  },
  weekdays: { flexDirection: 'row' },
  weekday: {
    ...typography.micro,
    color: colors.textFaint,
    width: `${100 / 7}%`,
    textAlign: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: `${100 / 7}%`,
    alignItems: 'center',
    paddingVertical: 3,
    gap: 3,
  },
  day: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayOn: { backgroundColor: colors.primaryDark },
  dayToday: { borderWidth: 1, borderColor: colors.border },
  dayText: { ...typography.small, color: colors.text },
  dayTextOff: { color: colors.textFaint },
  dayTextOn: { color: '#fff', fontWeight: '700' },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  dotOpen: { backgroundColor: colors.primaryLight },
  dotFull: { backgroundColor: colors.primary },
  dotOn: { backgroundColor: colors.primaryDark },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  legendSpacer: { marginLeft: spacing.md },
  legendText: { ...typography.micro, color: colors.textFaint },
});
