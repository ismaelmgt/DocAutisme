import { PRACTICE_TIME_ZONE } from '@paps/shared';

/**
 * Conversions entre l'heure locale du praticien et les instants stockés.
 *
 * La grille hebdomadaire est saisie en heure locale (« mardi 9 h »), les
 * rendez-vous sont stockés en UTC. Sans ces conversions, un cabinet ouvrirait
 * une heure plus tôt six mois par an.
 *
 * Aucune dépendance : `Intl` sait déjà lire la base de fuseaux du système.
 */

const PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: PRACTICE_TIME_ZONE,
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Décalage local en minutes à cet instant précis (60 en hiver, 120 en été). */
export function offsetMinutes(instant: Date): number {
  const parts = Object.fromEntries(
    PARTS.formatToParts(instant)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  ) as Record<string, number>;
  const asIfUtc = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day!,
    // `en-CA` rend minuit « 24 » : ramené à 0, le jour est déjà le bon.
    parts.hour! % 24,
    parts.minute!,
    parts.second!,
  );
  return (asIfUtc - instant.getTime()) / 60_000;
}

/** Jour local au format AAAA-MM-JJ. */
export function localDateKey(instant: Date): string {
  const parts = PARTS.formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Minutes écoulées depuis minuit local. */
export function localMinuteOfDay(instant: Date): number {
  const parts = PARTS.formatToParts(instant);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return (get('hour') % 24) * 60 + get('minute');
}

/**
 * Instant UTC correspondant à une heure locale.
 *
 * Le décalage est celui de midi ce jour-là : les deux transitions annuelles ont
 * lieu à 2 h ou 3 h du matin, aucun cabinet n'y reçoit, et prendre midi évite
 * l'heure inexistante du passage à l'heure d'été.
 */
export function toUtc(dateKey: string, minuteOfDay: number): Date {
  const midnightUtc = Date.parse(`${dateKey}T00:00:00Z`);
  const offset = offsetMinutes(new Date(midnightUtc + 12 * 3_600_000));
  return new Date(midnightUtc + (minuteOfDay - offset) * 60_000);
}

/** Jour de la semaine ISO : 1 = lundi … 7 = dimanche. */
export function weekdayOf(dateKey: string): number {
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Suite des jours locaux couverts par une fenêtre, bornes comprises. */
export function eachLocalDate(from: Date, to: Date): string[] {
  const days: string[] = [];
  let cursor = Date.parse(`${localDateKey(from)}T12:00:00Z`);
  const last = Date.parse(`${localDateKey(to)}T12:00:00Z`);
  while (cursor <= last) {
    days.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 86_400_000;
  }
  return days;
}

const DAY_LABEL = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** « mardi 3 mars » — à partir d'une clé de jour, sans risque de décalage. */
export function formatDayLabel(dateKey: string): string {
  return DAY_LABEL.format(new Date(`${dateKey}T12:00:00Z`));
}
