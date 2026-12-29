import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma.service';
import { RegistryService } from './registry.service';

export interface RevalidationReport {
  checked: number;
  stillValid: number;
  revoked: { userId: string; declaredName: string; reason: string }[];
  skipped: number;
  ranAt: string;
}

/**
 * Contrôle périodique de l'annuaire.
 *
 * Une vérification n'est pas acquise une fois pour toutes : un praticien peut
 * être radié, une structure radiée du registre du commerce. Sans repasse, une
 * plateforme qui promet des « profils vérifiés » ment quelques mois après
 * l'inscription.
 *
 * Toute perte de validité retire immédiatement les fiches de l'annuaire —
 * mais le compte et son contenu sont conservés, pour que l'intéressé puisse
 * régulariser plutôt que tout reperdre.
 */
@Injectable()
export class RevalidationService {
  private readonly logger = new Logger(RevalidationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: RegistryService,
  ) {}

  /** Tous les lundis à 4 h du matin, hors heures d'usage. */
  @Cron(CronExpression.EVERY_WEEK, { name: 'revalidation-annuaire', timeZone: 'Europe/Paris' })
  async weekly(): Promise<void> {
    const report = await this.revalidateAll();
    this.logger.log(
      `Revalidation hebdomadaire : ${report.stillValid}/${report.checked} toujours valides, ` +
        `${report.revoked.length} retrait(s), ${report.skipped} non contrôlable(s).`,
    );
  }

  async revalidateAll(): Promise<RevalidationReport> {
    const approved = await this.prisma.professionalVerification.findMany({
      where: { status: 'APPROVED' },
    });

    const report: RevalidationReport = {
      checked: approved.length,
      stillValid: 0,
      revoked: [],
      skipped: 0,
      ranAt: new Date().toISOString(),
    };

    for (const verification of approved) {
      const reason = await this.findRevocationReason(verification);

      if (reason === 'SKIP') {
        report.skipped += 1;
        continue;
      }
      if (reason === null) {
        report.stillValid += 1;
        continue;
      }

      await this.revoke(verification.userId, reason);
      report.revoked.push({
        userId: verification.userId,
        declaredName: verification.declaredName,
        reason,
      });
    }

    return report;
  }

  /** null = toujours valide · 'SKIP' = non contrôlable · sinon le motif du retrait. */
  private async findRevocationReason(verification: {
    siren: string | null;
    rppsNumber: string | null;
    adeliNumber: string | null;
  }): Promise<string | null | 'SKIP'> {
    const healthId = verification.rppsNumber ?? verification.adeliNumber;

    if (healthId) {
      const populated = await this.prisma.healthProfessional.count();
      // Référentiel absent : on ne retire personne sur la foi d'une table vide.
      if (populated === 0) return 'SKIP';

      const professional = await this.prisma.healthProfessional.findUnique({
        where: { identifier: healthId },
      });
      if (!professional) {
        return `Le numéro ${healthId} ne figure plus au répertoire national des professionnels de santé.`;
      }
    }

    if (verification.siren) {
      const company = await this.registry.lookupCompany(verification.siren);
      // Registre injoignable : on retente la semaine suivante, on ne sanctionne pas.
      if (!company) return 'SKIP';
      if (company.administrativeState !== 'A') {
        return `L'établissement ${verification.siren} est cessé au registre du commerce.`;
      }
    }

    return null;
  }

  private async revoke(userId: string, reason: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.professionalVerification.update({
        where: { userId },
        data: { status: 'REJECTED', rejectionReason: reason, checkedAt: new Date() },
      });
      // Les fiches sortent de l'annuaire, sans être supprimées : la situation
      // peut se régulariser, et le praticien récupère alors son travail.
      await tx.specialist.updateMany({
        where: { ownerId: userId, status: 'ACTIVE' },
        data: { status: 'SUSPENDED' },
      });
    });
    this.logger.warn(`Vérification révoquée pour ${userId} : ${reason}`);
  }
}
