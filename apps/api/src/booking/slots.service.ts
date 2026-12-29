import { Injectable } from '@nestjs/common';
import type { AvailabilityException, AvailabilityRule } from '@prisma/client';
import {
  LIVE_APPOINTMENT_STATUSES,
  MIN_BOOKING_NOTICE_MINUTES,
  type ConsultationType,
  type DaySlotsDto,
  type SlotDto,
  type SlotsResponseDto,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';
import { eachLocalDate, formatDayLabel, localDateKey, toUtc, weekdayOf } from './paris-time';

/** Plage ouvrable d'une journée, avant retrait des rendez-vous déjà pris. */
interface OpenRange {
  startMinute: number;
  endMinute: number;
  consultationType: ConsultationType;
  slotMinutes: number;
  breakMinutes: number;
}

interface BusyRange {
  start: number;
  end: number;
}

@Injectable()
export class SlotsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Créneaux libres d'un praticien sur une fenêtre.
   *
   * Calculés, jamais stockés : règles hebdomadaires, moins les fermetures,
   * plus les ouvertures exceptionnelles, moins les rendez-vous vivants, moins
   * ce qui est trop proche pour être organisé.
   */
  async forSpecialist(
    specialistId: string,
    from: Date,
    to: Date,
    consultationType?: ConsultationType,
  ): Promise<SlotsResponseDto> {
    const specialist = await this.prisma.specialist.findFirst({
      where: { id: specialistId, status: 'ACTIVE', deletedAt: null },
      select: { id: true, autoConfirmBookings: true, acceptingNewPatients: true },
    });
    if (!specialist) throw ApiException.notFound('Praticien introuvable');

    const [rules, exceptions, booked] = await Promise.all([
      this.prisma.availabilityRule.findMany({ where: { specialistId } }),
      this.prisma.availabilityException.findMany({
        where: { specialistId, date: { gte: startOfDay(from), lte: startOfDay(to) } },
      }),
      this.prisma.appointment.findMany({
        where: {
          specialistId,
          status: { in: [...LIVE_APPOINTMENT_STATUSES] },
          startsAt: { lt: to },
          endsAt: { gt: from },
        },
        select: { startsAt: true, endsAt: true },
      }),
    ]);

    const busy: BusyRange[] = booked.map((row) => ({
      start: row.startsAt.getTime(),
      end: row.endsAt.getTime(),
    }));

    // Le praticien doit pouvoir s'organiser : rien de réservable dans l'heure.
    const earliest = Date.now() + MIN_BOOKING_NOTICE_MINUTES * 60_000;

    const days: DaySlotsDto[] = [];
    for (const dateKey of eachLocalDate(from, to)) {
      const ranges = this.openRangesFor(dateKey, rules, exceptions, consultationType);
      const slots: SlotDto[] = [];

      for (const range of ranges) {
        const step = range.slotMinutes + range.breakMinutes;
        for (
          let minute = range.startMinute;
          minute + range.slotMinutes <= range.endMinute;
          minute += step
        ) {
          const startsAt = toUtc(dateKey, minute);
          const endsAt = toUtc(dateKey, minute + range.slotMinutes);
          if (startsAt.getTime() < earliest) continue;
          if (startsAt < from || endsAt > to) continue;
          if (overlaps(startsAt.getTime(), endsAt.getTime(), busy)) continue;
          slots.push({
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            consultationType: range.consultationType,
          });
        }
      }

      slots.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      if (slots.length > 0) {
        days.push({ date: dateKey, label: formatDayLabel(dateKey), slots });
      }
    }

    return {
      specialistId,
      autoConfirm: specialist.autoConfirmBookings,
      days,
      nextSlotAt: days[0]?.slots[0]?.startsAt ?? null,
    };
  }

  /** Vrai si ce créneau précis est réservable — le client n'est jamais cru sur parole. */
  /**
   * Prochain créneau libre de plusieurs praticiens, en une passe.
   *
   * `Specialist.nextAvailableAt` est une colonne que rien n'alimente : elle
   * vaut NULL partout, si bien que l'annuaire annonçait « aucun créneau » à des
   * praticiens qui en avaient des dizaines. On calcule donc la vraie valeur,
   * pour toute une page de résultats à la fois plutôt qu'une requête par carte.
   */
  async nextSlotFor(
    specialistIds: string[],
    windowDays = 30,
  ): Promise<Map<string, string | null>> {
    const found = new Map<string, string | null>(specialistIds.map((id) => [id, null]));
    if (specialistIds.length === 0) return found;

    const from = new Date();
    const to = new Date(from.getTime() + windowDays * 86_400_000);

    const [rules, exceptions, booked] = await Promise.all([
      this.prisma.availabilityRule.findMany({ where: { specialistId: { in: specialistIds } } }),
      this.prisma.availabilityException.findMany({
        where: {
          specialistId: { in: specialistIds },
          date: { gte: startOfDay(from), lte: startOfDay(to) },
        },
      }),
      this.prisma.appointment.findMany({
        where: {
          specialistId: { in: specialistIds },
          status: { in: [...LIVE_APPOINTMENT_STATUSES] },
          startsAt: { lt: to },
          endsAt: { gt: from },
        },
        select: { specialistId: true, startsAt: true, endsAt: true },
      }),
    ]);

    const earliest = Date.now() + MIN_BOOKING_NOTICE_MINUTES * 60_000;

    for (const id of specialistIds) {
      const ownRules = rules.filter((rule) => rule.specialistId === id);
      if (ownRules.length === 0) continue;

      const ownExceptions = exceptions.filter((row) => row.specialistId === id);
      const busy: BusyRange[] = booked
        .filter((row) => row.specialistId === id)
        .map((row) => ({ start: row.startsAt.getTime(), end: row.endsAt.getTime() }));

      let next: string | null = null;
      for (const dateKey of eachLocalDate(from, to)) {
        if (next) break;
        for (const range of this.openRangesFor(dateKey, ownRules, ownExceptions)) {
          const step = range.slotMinutes + range.breakMinutes;
          for (
            let minute = range.startMinute;
            minute + range.slotMinutes <= range.endMinute;
            minute += step
          ) {
            const startsAt = toUtc(dateKey, minute);
            const endsAt = toUtc(dateKey, minute + range.slotMinutes);
            if (startsAt.getTime() < earliest) continue;
            if (overlaps(startsAt.getTime(), endsAt.getTime(), busy)) continue;
            next = startsAt.toISOString();
            break;
          }
          if (next) break;
        }
      }
      found.set(id, next);
    }

    return found;
  }

  async isBookable(
    specialistId: string,
    startsAt: Date,
    consultationType: ConsultationType,
  ): Promise<SlotDto | null> {
    // Une fenêtre d'une journée suffit : on cherche un créneau nommément.
    const dayStart = new Date(startsAt.getTime() - 86_400_000);
    const dayEnd = new Date(startsAt.getTime() + 86_400_000);
    const response = await this.forSpecialist(specialistId, dayStart, dayEnd, consultationType);
    const wanted = startsAt.toISOString();
    for (const day of response.days) {
      const match = day.slots.find((slot) => slot.startsAt === wanted);
      if (match) return match;
    }
    return null;
  }

  /**
   * Plages ouvrables d'une journée.
   *
   * Une ouverture exceptionnelle remplace la grille du jour plutôt que de s'y
   * ajouter : un praticien qui ouvre un dimanche ne veut pas y voir apparaître
   * ses horaires de semaine.
   */
  private openRangesFor(
    dateKey: string,
    rules: AvailabilityRule[],
    exceptions: AvailabilityException[],
    consultationType?: ConsultationType,
  ): OpenRange[] {
    const dayExceptions = exceptions.filter((row) => localDateKey(row.date) === dateKey);
    const openings = dayExceptions.filter((row) => row.isOpening);
    const closings = dayExceptions.filter((row) => !row.isOpening);

    // Fermeture sans bornes = journée entière, rien à calculer.
    if (closings.some((row) => row.startMinute === null || row.endMinute === null)) return [];

    const weekday = weekdayOf(dateKey);
    const dayStart = new Date(`${dateKey}T12:00:00Z`);

    let ranges: OpenRange[] =
      openings.length > 0
        ? openings.map((row) => ({
            startMinute: row.startMinute!,
            endMinute: row.endMinute!,
            consultationType: row.consultationType!,
            slotMinutes: row.slotMinutes!,
            breakMinutes: 0,
          }))
        : rules
            .filter((rule) => rule.weekday === weekday)
            .filter((rule) => !rule.validFrom || rule.validFrom <= dayStart)
            .filter((rule) => !rule.validUntil || rule.validUntil >= dayStart)
            .map((rule) => ({
              startMinute: rule.startMinute,
              endMinute: rule.endMinute,
              consultationType: rule.consultationType,
              slotMinutes: rule.slotMinutes,
              breakMinutes: rule.breakMinutes,
            }));

    if (consultationType) {
      ranges = ranges.filter((range) => range.consultationType === consultationType);
    }

    // Les fermetures partielles découpent les plages restantes.
    for (const closing of closings) {
      const next: OpenRange[] = [];
      for (const range of ranges) {
        if (closing.endMinute! <= range.startMinute || closing.startMinute! >= range.endMinute) {
          next.push(range);
          continue;
        }
        if (closing.startMinute! > range.startMinute) {
          next.push({ ...range, endMinute: closing.startMinute! });
        }
        if (closing.endMinute! < range.endMinute) {
          next.push({ ...range, startMinute: closing.endMinute! });
        }
      }
      ranges = next;
    }

    return ranges;
  }
}

function overlaps(start: number, end: number, busy: BusyRange[]): boolean {
  return busy.some((range) => start < range.end && range.start < end);
}

function startOfDay(date: Date): Date {
  return new Date(`${date.toISOString().slice(0, 10)}T00:00:00.000Z`);
}
