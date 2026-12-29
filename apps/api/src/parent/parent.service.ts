import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEPARTMENTS,
  departmentCodeFromPostalCode,
  type AppointmentSummaryDto,
  type ParentAgendaDto,
  type ParentProfileDto,
  type ParentProfileInput,
  type ParentProfileUpdateInput,
} from '@paps/shared';
import { APPOINTMENT_INCLUDE, toSummary } from '../booking/appointment.serializer';
import { ApiException } from '../common/api-error';
import { PrismaService } from '../common/prisma.service';
import { mediaBaseUrl } from '../common/media-url';

/** Nombre de rendez-vous rapatriés : au-delà, l'agenda n'est plus consultable à l'œil. */
const AGENDA_LIMIT = 200;

@Injectable()
export class ParentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Champs à écrire en base à partir d'une saisie validée.
   * Le département n'est jamais saisi : il se déduit du code postal.
   */
  static toRecord(input: ParentProfileInput) {
    return {
      firstName: input.firstName,
      lastName: input.lastName,
      birthDate: input.birthDate,
      relationship: input.relationship,
      addressLine: input.addressLine,
      postalCode: input.postalCode,
      city: input.city,
      department: departmentCodeFromPostalCode(input.postalCode),
    };
  }

  async getProfile(userId: string): Promise<ParentProfileDto | null> {
    const profile = await this.prisma.parentProfile.findUnique({ where: { userId } });
    return profile ? ParentService.toDto(profile) : null;
  }

  /**
   * Création ou correction de la fiche.
   *
   * Un compte ouvert avant l'obligation de fiche n'en a pas : la première
   * écriture doit donc être complète, les suivantes peuvent être partielles.
   */
  async saveProfile(userId: string, input: ParentProfileUpdateInput): Promise<ParentProfileDto> {
    const existing = await this.prisma.parentProfile.findUnique({ where: { userId } });

    if (!existing) {
      const required = [
        'firstName',
        'lastName',
        'birthDate',
        'relationship',
        'addressLine',
        'postalCode',
        'city',
      ] as const;
      const missing = required.filter((field) => input[field] === undefined);
      if (missing.length > 0) {
        throw ApiException.validation('Fiche incomplète', {
          profile: [`Champs manquants : ${missing.join(', ')}`],
        });
      }
      const created = await this.prisma.parentProfile.create({
        data: { userId, ...ParentService.toRecord(input as ParentProfileInput) },
      });
      return ParentService.toDto(created);
    }

    const postalCode = input.postalCode ?? existing.postalCode;
    const updated = await this.prisma.parentProfile.update({
      where: { userId },
      data: {
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.birthDate !== undefined ? { birthDate: input.birthDate } : {}),
        ...(input.relationship !== undefined ? { relationship: input.relationship } : {}),
        ...(input.addressLine !== undefined ? { addressLine: input.addressLine } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.postalCode !== undefined
          ? { postalCode, department: departmentCodeFromPostalCode(postalCode) }
          : {}),
      },
    });
    return ParentService.toDto(updated);
  }

  /**
   * Agenda du parent.
   *
   * Le partage à venir / passé est fait ici et non dans l'app : le serveur est
   * seul à connaître l'heure de référence, et deux appareils mal réglés ne
   * doivent pas afficher deux agendas différents.
   */
  async agenda(userId: string): Promise<ParentAgendaDto> {
    const rows = await this.prisma.appointment.findMany({
      where: { parentId: userId },
      orderBy: { startsAt: 'desc' },
      take: AGENDA_LIMIT,
      include: APPOINTMENT_INCLUDE,
    });

    const media = mediaBaseUrl(this.config);
    const now = Date.now();
    const upcoming: AppointmentSummaryDto[] = [];
    const past: AppointmentSummaryDto[] = [];

    for (const row of rows) {
      const dto = toSummary(row, media);
      // Un refus ou une annulation appartient à l'historique quelle que soit
      // la date ; sinon c'est l'heure du créneau qui tranche.
      const live = row.status === 'PENDING' || row.status === 'CONFIRMED';
      if (live && row.startsAt.getTime() >= now) upcoming.push(dto);
      else past.push(dto);
    }

    // À venir : le plus proche en tête. Historique : le plus récent en tête.
    upcoming.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    past.sort((a, b) => b.startsAt.localeCompare(a.startsAt));

    return { upcoming, past };
  }

  private static toDto(profile: {
    firstName: string;
    lastName: string;
    birthDate: Date;
    relationship: ParentProfileDto['relationship'];
    addressLine: string;
    postalCode: string;
    city: string;
    department: string;
    updatedAt: Date;
  }): ParentProfileDto {
    return {
      firstName: profile.firstName,
      lastName: profile.lastName,
      birthDate: profile.birthDate.toISOString().slice(0, 10),
      relationship: profile.relationship,
      addressLine: profile.addressLine,
      postalCode: profile.postalCode,
      city: profile.city,
      department: profile.department,
      departmentLabel: DEPARTMENTS[profile.department] ?? profile.department,
      updatedAt: profile.updatedAt.toISOString(),
    };
  }
}
