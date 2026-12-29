import { Injectable } from '@nestjs/common';
import {
  PRACTITIONER_PLAN_DEFINITIONS,
  type SpecialistPlan,
  type SpecialistSubscriptionDto,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';

/** Un plan payant court trente jours, renouvelables. */
const PERIOD_DAYS = 30;

/**
 * Abonnement du praticien.
 *
 * ⚠️ Aucun encaissement ici. Changer de plan pose l'abonnement en base, rien
 * de plus : le branchement d'un prestataire de paiement est une décision à
 * part, et prétendre facturer sans le faire serait pire que ne rien facturer.
 *
 * Le plan pilote `Specialist.isPremium`, qui ouvre les outils du praticien
 * (agenda, patients, rappels). Il n'influence ni le classement de l'annuaire
 * ni l'affichage de la fiche : aucune place ne s'achète.
 */
@Injectable()
export class PractitionerSubscriptionService {
  constructor(private readonly prisma: PrismaService) {}

  /** Fiche du praticien connecté — dupliquer une jointure évite ici de coupler
   *  le module des fiches à celui de la réservation. */
  async specialistOf(ownerId: string): Promise<string> {
    const specialist = await this.prisma.specialist.findFirst({
      where: { ownerId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!specialist) throw ApiException.notFound('Aucune fiche praticien rattachée à ce compte');
    return specialist.id;
  }

  async current(specialistId: string): Promise<SpecialistSubscriptionDto> {
    const row = await this.prisma.specialistSubscription.findUnique({
      where: { specialistId },
    });
    // Pas de ligne = plan gratuit : c'est l'état par défaut, pas une anomalie.
    if (!row) return toDto('FREE', null, true);
    const active =
      row.status === 'ACTIVE' &&
      (row.currentPeriodEnd === null || row.currentPeriodEnd.getTime() > Date.now());
    return toDto(row.plan, row.currentPeriodEnd, active);
  }

  async setPlan(specialistId: string, plan: SpecialistPlan): Promise<SpecialistSubscriptionDto> {
    const specialist = await this.prisma.specialist.findFirst({
      where: { id: specialistId, deletedAt: null },
      select: { id: true },
    });
    if (!specialist) throw ApiException.notFound('Fiche introuvable');

    const premium = plan === 'PREMIUM';
    const currentPeriodEnd = premium ? new Date(Date.now() + PERIOD_DAYS * 86_400_000) : null;

    const [, row] = await this.prisma.$transaction([
      // La mise en avant suit le plan : une fiche ne peut pas rester Premium
      // après un retour au gratuit.
      this.prisma.specialist.update({
        where: { id: specialistId },
        data: { isPremium: premium, premiumUntil: currentPeriodEnd },
      }),
      this.prisma.specialistSubscription.upsert({
        where: { specialistId },
        create: { specialistId, plan, currentPeriodEnd },
        update: { plan, currentPeriodEnd, status: 'ACTIVE', cancelledAt: null },
      }),
    ]);

    return toDto(row.plan, row.currentPeriodEnd, true);
  }
}

function toDto(
  plan: SpecialistPlan,
  currentPeriodEnd: Date | null,
  active: boolean,
): SpecialistSubscriptionDto {
  const definition = PRACTITIONER_PLAN_DEFINITIONS[plan];
  return {
    plan,
    label: definition.label,
    active,
    currentPeriodEnd: currentPeriodEnd?.toISOString() ?? null,
    features: [...definition.features],
  };
}
