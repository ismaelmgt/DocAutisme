import { Injectable } from '@nestjs/common';
import type { Child } from '@prisma/client';
import { PRIVACY_VERSION } from '@paps/shared';
import type { ChildDto, ChildInput, ChildUpdateInput } from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';

/** Au-delà de deux ans on parle en années ; avant, les mois font la différence. */
function ageLabelFrom(months: number): string {
  if (months < 24) return `${months} mois`;
  const years = Math.floor(months / 12);
  return `${years} ans`;
}

function monthsSince(birthDate: Date): number {
  const now = new Date();
  const months =
    (now.getFullYear() - birthDate.getFullYear()) * 12 + (now.getMonth() - birthDate.getMonth());
  return Math.max(0, now.getDate() < birthDate.getDate() ? months - 1 : months);
}

/** « 18 mois » ou « 5 ans » — seule règle d'affichage de l'âge du projet. */
export function ageLabel(birthDate: Date): string {
  return ageLabelFrom(monthsSince(birthDate));
}

export function toChildDto(row: Child): ChildDto {
  const ageMonths = monthsSince(row.birthDate);
  return {
    id: row.id,
    firstName: row.firstName,
    birthDate: row.birthDate.toISOString().slice(0, 10),
    ageLabel: ageLabelFrom(ageMonths),
    ageMonths,
    diagnosisStatus: row.diagnosisStatus,
    needs: row.needs,
    approachesTried: row.approachesTried,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Profils des enfants d'un parent.
 *
 * Toutes les méthodes filtrent sur `parentId` : un parent ne peut lire ni
 * modifier l'enfant d'un autre, même en connaissant son identifiant. C'est une
 * donnée de santé, la garde ne se délègue pas à l'appelant.
 */
@Injectable()
export class ChildrenService {
  constructor(private readonly prisma: PrismaService) {}

  async list(parentId: string): Promise<ChildDto[]> {
    const rows = await this.prisma.child.findMany({
      where: { parentId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toChildDto);
  }

  async create(parentId: string, input: ChildInput): Promise<ChildDto> {
    const row = await this.prisma.child.create({
      data: {
        parentId,
        firstName: input.firstName,
        birthDate: input.birthDate,
        diagnosisStatus: input.diagnosisStatus,
        needs: input.needs,
        approachesTried: input.approachesTried ?? [],
        ...(input.notes ? { notes: input.notes } : {}),
        // Le schéma exige déjà l'accord ; on consigne quand il a été donné et
        // sur quelle version du texte, faute de quoi il serait indémontrable
        // (RGPD art. 7.1).
        healthConsentAt: new Date(),
        healthConsentVersion: PRIVACY_VERSION,
      },
    });
    return toChildDto(row);
  }

  async update(id: string, parentId: string, input: ChildUpdateInput): Promise<ChildDto> {
    await this.assertOwned(id, parentId);
    const row = await this.prisma.child.update({
      where: { id },
      data: {
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.birthDate !== undefined ? { birthDate: input.birthDate } : {}),
        ...(input.diagnosisStatus !== undefined ? { diagnosisStatus: input.diagnosisStatus } : {}),
        ...(input.needs !== undefined ? { needs: input.needs } : {}),
        ...(input.approachesTried !== undefined ? { approachesTried: input.approachesTried } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
    return toChildDto(row);
  }

  /** Effacement doux : les demandes de rendez-vous déjà envoyées gardent leur sens. */
  /**
   * Supprimer une fiche enfant, c'est retirer le consentement de l'article 9.
   *
   * La ligne survit, mais vidée : l'historique des rendez-vous du praticien n'a
   * besoin que du prénom, et les parcours de soin de la date de naissance. Le
   * reste — besoins, approches suivies, notes libres — ne sert plus à personne
   * et n'a donc aucune raison de rester en base. Le masquer aurait suffi à le
   * faire disparaître des écrans ; ce n'est pas la même chose que l'effacer.
   */
  async remove(id: string, parentId: string): Promise<void> {
    await this.assertOwned(id, parentId);
    await this.prisma.child.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        needs: [],
        approachesTried: [],
        notes: null,
      },
    });
  }

  private async assertOwned(id: string, parentId: string): Promise<void> {
    const found = await this.prisma.child.findFirst({
      where: { id, parentId, deletedAt: null },
      select: { id: true },
    });
    if (!found) throw ApiException.notFound('Profil enfant introuvable');
  }
}
