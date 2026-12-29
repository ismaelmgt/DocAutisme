import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  WEEKDAY_LABELS,
  formatMinuteOfDay,
  type AvailabilityExceptionDto,
  type AvailabilityExceptionInput,
  type AvailabilityRuleDto,
  type AvailabilityRuleInput,
  type Weekday,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';
import { formatDayLabel, localDateKey } from './paris-time';

/**
 * Grille de disponibilités d'un praticien.
 *
 * Le praticien décrit quand il reçoit, pas quels créneaux il propose : les
 * créneaux se déduisent (voir `SlotsService`).
 */
@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  /** Fiche du praticien connecté — un compte pro peut en porter plusieurs. */
  async specialistOf(ownerId: string): Promise<string> {
    const specialist = await this.prisma.specialist.findFirst({
      where: { ownerId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!specialist) throw ApiException.notFound('Aucune fiche praticien rattachée à ce compte');
    return specialist.id;
  }

  async listRules(specialistId: string): Promise<AvailabilityRuleDto[]> {
    const rules = await this.prisma.availabilityRule.findMany({
      where: { specialistId },
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
    });
    return rules.map(toRuleDto);
  }

  async createRule(specialistId: string, input: AvailabilityRuleInput): Promise<AvailabilityRuleDto> {
    await this.assertNoOverlap(specialistId, input);
    const rule = await this.prisma.availabilityRule.create({
      data: {
        specialistId,
        weekday: input.weekday,
        startMinute: input.startMinute,
        endMinute: input.endMinute,
        consultationType: input.consultationType,
        slotMinutes: input.slotMinutes,
        breakMinutes: input.breakMinutes,
        validFrom: input.validFrom ?? null,
        validUntil: input.validUntil ?? null,
      },
    });
    return toRuleDto(rule);
  }

  async deleteRule(specialistId: string, ruleId: string): Promise<void> {
    const deleted = await this.prisma.availabilityRule.deleteMany({
      where: { id: ruleId, specialistId },
    });
    if (deleted.count === 0) throw ApiException.notFound('Plage introuvable');
  }

  async listExceptions(specialistId: string): Promise<AvailabilityExceptionDto[]> {
    // Le passé n'intéresse personne : on ne remonte que ce qui reste à venir.
    const today = new Date(`${localDateKey(new Date())}T00:00:00.000Z`);
    const rows = await this.prisma.availabilityException.findMany({
      where: { specialistId, date: { gte: today } },
      orderBy: { date: 'asc' },
    });

    // Un lot ne rend qu'une entrée : afficher vingt-trois lignes de congés
    // noierait les fermetures isolées, et le praticien n'a posé qu'un geste.
    const vus = new Set<string>();
    const dto: AvailabilityExceptionDto[] = [];
    for (const row of rows) {
      if (!row.groupId) {
        dto.push(toExceptionDto(row, 1, row.date));
        continue;
      }
      if (vus.has(row.groupId)) continue;
      vus.add(row.groupId);
      const lot = rows.filter((autre) => autre.groupId === row.groupId);
      dto.push(toExceptionDto(row, lot.length, lot[lot.length - 1]!.date));
    }
    return dto;
  }

  /**
   * Journées couvertes par une fermeture.
   *
   * Sans `until`, c'est la seule date. Avec, c'est l'intervalle — restreint
   * aux jours de semaine demandés quand `weekdays` est fourni, ce qui donne
   * « tous les mercredis jusqu'au 31 décembre ».
   */
  private static datesCouvertes(input: AvailabilityExceptionInput): Date[] {
    const debut = new Date(`${localDateKey(input.date)}T00:00:00.000Z`);
    if (!input.until) return [debut];

    const fin = new Date(`${localDateKey(input.until)}T00:00:00.000Z`);
    const jours: Date[] = [];
    for (const curseur = new Date(debut); curseur <= fin; curseur.setUTCDate(curseur.getUTCDate() + 1)) {
      // getUTCDay rend 0 pour dimanche ; la grille du projet compte 1 à 7,
      // lundi en tête.
      const jourSemaine = ((curseur.getUTCDay() + 6) % 7) + 1;
      if (!input.weekdays || input.weekdays.includes(jourSemaine as 1 | 2 | 3 | 4 | 5 | 6 | 7)) {
        jours.push(new Date(curseur));
      }
    }
    return jours;
  }

  async createException(
    specialistId: string,
    input: AvailabilityExceptionInput,
  ): Promise<AvailabilityExceptionDto> {
    const dates = AvailabilityService.datesCouvertes(input);
    if (dates.length === 0) {
      throw ApiException.validation('Aucune journée ne correspond à ces jours de la semaine.', {
        weekdays: ['Aucune date concernée'],
      });
    }

    // Une seule date reste une ligne sans lot : rien ne change pour le cas
    // courant, et l'affichage n'a pas à distinguer deux formes.
    const groupId = dates.length > 1 ? randomUUID() : null;
    const commun = {
      specialistId,
      startMinute: input.startMinute ?? null,
      endMinute: input.endMinute ?? null,
      isOpening: input.isOpening,
      consultationType: input.consultationType ?? null,
      slotMinutes: input.slotMinutes ?? null,
      reason: input.reason ?? null,
      groupId,
    };

    await this.prisma.availabilityException.createMany({
      data: dates.map((date) => ({ ...commun, date })),
      skipDuplicates: true,
    });

    const posees = await this.prisma.availabilityException.findMany({
      where: groupId ? { groupId } : { specialistId, date: dates[0], groupId: null },
      orderBy: { date: 'asc' },
    });
    return toExceptionDto(posees[0]!, posees.length, posees[posees.length - 1]!.date);
  }

  async deleteException(specialistId: string, exceptionId: string): Promise<void> {
    const cible = await this.prisma.availabilityException.findFirst({
      where: { id: exceptionId, specialistId },
      select: { id: true, groupId: true },
    });
    if (!cible) throw ApiException.notFound('Exception introuvable');

    // Le praticien a posé une fermeture, pas vingt-trois journées séparées :
    // la retirer les retire toutes.
    await this.prisma.availabilityException.deleteMany({
      where: cible.groupId ? { specialistId, groupId: cible.groupId } : { id: cible.id },
    });
  }

  /** Confirmation automatique ou validation manuelle des réservations. */
  async setAutoConfirm(specialistId: string, autoConfirm: boolean): Promise<boolean> {
    const updated = await this.prisma.specialist.update({
      where: { id: specialistId },
      data: { autoConfirmBookings: autoConfirm },
      select: { autoConfirmBookings: true },
    });
    return updated.autoConfirmBookings;
  }

  /**
   * Deux plages qui se chevauchent le même jour produiraient des créneaux en
   * double, parfois avec des durées différentes. Refusé à la saisie.
   */
  private async assertNoOverlap(specialistId: string, input: AvailabilityRuleInput): Promise<void> {
    const sameDay = await this.prisma.availabilityRule.findMany({
      where: { specialistId, weekday: input.weekday },
    });
    const clash = sameDay.find(
      (rule) => input.startMinute < rule.endMinute && rule.startMinute < input.endMinute,
    );
    if (clash) {
      throw ApiException.validation(
        `Cette plage en chevauche une autre le ${WEEKDAY_LABELS[input.weekday as Weekday].toLowerCase()} ` +
          `(${formatMinuteOfDay(clash.startMinute)} – ${formatMinuteOfDay(clash.endMinute)}).`,
        { startMinute: ['Chevauchement'] },
      );
    }
  }
}

function toRuleDto(rule: {
  id: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  consultationType: AvailabilityRuleDto['consultationType'];
  slotMinutes: number;
  breakMinutes: number;
  validFrom: Date | null;
  validUntil: Date | null;
}): AvailabilityRuleDto {
  const step = rule.slotMinutes + rule.breakMinutes;
  return {
    id: rule.id,
    weekday: rule.weekday,
    weekdayLabel: WEEKDAY_LABELS[rule.weekday as Weekday] ?? '',
    startMinute: rule.startMinute,
    endMinute: rule.endMinute,
    rangeLabel: `${formatMinuteOfDay(rule.startMinute)} – ${formatMinuteOfDay(rule.endMinute)}`,
    consultationType: rule.consultationType,
    slotMinutes: rule.slotMinutes,
    breakMinutes: rule.breakMinutes,
    validFrom: rule.validFrom ? rule.validFrom.toISOString().slice(0, 10) : null,
    validUntil: rule.validUntil ? rule.validUntil.toISOString().slice(0, 10) : null,
    // Le dernier créneau doit tenir en entier : c'est un plancher, pas un arrondi.
    slotsPerWeek: Math.max(
      0,
      Math.floor((rule.endMinute - rule.startMinute - rule.slotMinutes) / step) + 1,
    ),
  };
}

function toExceptionDto(row: {
  id: string;
  date: Date;
  startMinute: number | null;
  endMinute: number | null;
  isOpening: boolean;
  consultationType: AvailabilityExceptionDto['consultationType'];
  slotMinutes: number | null;
  reason: string | null;
  groupId?: string | null;
}, dayCount = 1, lastDate?: Date): AvailabilityExceptionDto {
  const dateKey = row.date.toISOString().slice(0, 10);
  const finKey = (lastDate ?? row.date).toISOString().slice(0, 10);
  const day = formatDayLabel(dateKey);
  const range =
    row.startMinute !== null && row.endMinute !== null
      ? ` de ${formatMinuteOfDay(row.startMinute)} à ${formatMinuteOfDay(row.endMinute)}`
      : '';
  const nature = row.isOpening ? 'Ouverture' : 'Fermeture';

  // Un lot se dit par son étendue, pas par sa première date : « du 20 au 27 »
  // ou « 8 journées jusqu'au 31 décembre » se lisent d'un coup d'œil, alors
  // que la seule date de début ne dirait rien de ce qui est fermé.
  const label =
    dayCount > 1
      ? `${nature} — ${dayCount} journées, du ${formatDayLabel(dateKey)} au ${formatDayLabel(finKey)}${range}`
      : `${nature} ${day}${range}`;

  return {
    id: row.id,
    date: dateKey,
    groupId: row.groupId ?? null,
    dayCount,
    lastDate: finKey,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    isOpening: row.isOpening,
    consultationType: row.consultationType,
    slotMinutes: row.slotMinutes,
    reason: row.reason,
    label,
  };
}
