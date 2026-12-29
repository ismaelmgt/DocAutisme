import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  SPECIALIZATION_LABELS,
  requiresManualCredential,
  type CheckOutcome,
  type VerificationCheck,
  type VerificationDecisionInput,
  type VerificationDto,
  type VerificationSubmitInput,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';
import { NotificationsService } from '../notifications/notifications.service';
import { RegistryService } from './registry.service';
import { StorageService } from '../common/storage.service';
import { CryptoService } from '../common/crypto.service';

/** Codes NAF cohérents avec une activité de santé ou d'action sociale. */
const HEALTH_ACTIVITY_PREFIXES = ['86', '87', '88', '85.6'];

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Concordance de noms tolérante : les registres écrivent « MARTIN ELODIE »
 * là où l'intéressée déclare « Dr. Élodie Martin ». On compare les mots, pas
 * les chaînes, et on exige que tous les mots significatifs du registre se
 * retrouvent dans la déclaration (ou l'inverse).
 */
function namesMatch(declared: string, official: string): boolean {
  const strip = new Set(['dr', 'docteur', 'mme', 'mr', 'm', 'madame', 'monsieur', 'sarl', 'sas', 'eurl', 'selarl']);
  const words = (value: string) =>
    normalize(value)
      .split(' ')
      .filter((word) => word.length > 2 && !strip.has(word));

  const a = words(declared);
  const b = words(official);
  if (a.length === 0 || b.length === 0) return false;

  const contains = (haystack: string[], needles: string[]) =>
    needles.every((needle) => haystack.some((word) => word.includes(needle) || needle.includes(word)));

  return contains(a, b) || contains(b, a);
}

@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: RegistryService,
    private readonly storage: StorageService,
    private readonly crypto: CryptoService,
    private readonly notifications: NotificationsService,
  ) {}

  async get(userId: string): Promise<VerificationDto | null> {
    const row = await this.prisma.professionalVerification.findUnique({ where: { userId } });
    return row ? this.toDto(row) : null;
  }

  /**
   * Dépôt du dossier, puis contrôle automatique immédiat.
   *
   * L'automate ne publie jamais : au mieux il accorde un statut provisoire, qui
   * ouvre l'édition de la fiche sans la rendre visible. La publication reste une
   * décision humaine — dans un annuaire de santé, ce n'est pas négociable.
   */
  async submit(userId: string, input: VerificationSubmitInput): Promise<VerificationDto> {
    // Les pièces déjà déposées comptent : un dossier redéposé ne perd pas ses
    // justificatifs.
    const existing = await this.prisma.professionalVerification.findUnique({
      where: { userId },
      select: { id: true },
    });
    const credentialCount = existing
      ? await this.prisma.verificationDocument.count({
          where: { verificationId: existing.id, deletedAt: null },
        })
      : 0;

    const checks = await this.runChecks(input, credentialCount);
    const failed = checks.some((check) => check.outcome === 'FAIL');

    const registryName = checks.find((c) => c.code === 'REGISTRY_NAME')?.detail ?? null;
    const registryState = checks.find((c) => c.code === 'REGISTRY_STATE')?.detail ?? null;

    const row = await this.prisma.professionalVerification.upsert({
      where: { userId },
      create: {
        userId,
        legalForm: input.legalForm,
        specialization: input.specialization,
        declaredName: input.declaredName,
        contactEmail: input.contactEmail,
        phone: input.phone,
        ...(input.siren ? { siren: input.siren } : {}),
        ...(input.rppsNumber ? { rppsNumber: input.rppsNumber } : {}),
        ...(input.adeliNumber ? { adeliNumber: input.adeliNumber } : {}),
        status: failed ? 'REJECTED' : 'PROVISIONAL',
        checks: checks as unknown as Prisma.InputJsonValue,
        checkedAt: new Date(),
        registryName,
        registryState,
        ...(failed ? { rejectionReason: this.summarise(checks) } : {}),
      },
      update: {
        legalForm: input.legalForm,
        specialization: input.specialization,
        declaredName: input.declaredName,
        contactEmail: input.contactEmail,
        phone: input.phone,
        siren: input.siren ?? null,
        rppsNumber: input.rppsNumber ?? null,
        adeliNumber: input.adeliNumber ?? null,
        status: failed ? 'REJECTED' : 'PROVISIONAL',
        checks: checks as unknown as Prisma.InputJsonValue,
        checkedAt: new Date(),
        registryName,
        registryState,
        rejectionReason: failed ? this.summarise(checks) : null,
        // Un nouveau dépôt annule la décision précédente : elle portait sur
        // d'autres pièces.
        reviewedAt: null,
        reviewedById: null,
      },
    });

    return this.toDto(row);
  }

  // ── Contrôles automatiques ─────────────────────────────────────────────────

  private async runChecks(
    input: VerificationSubmitInput,
    credentialCount: number,
  ): Promise<VerificationCheck[]> {
    const checks: VerificationCheck[] = [];
    const add = (code: string, label: string, outcome: CheckOutcome, detail: string) =>
      checks.push({ code, label, outcome, detail });

    if (input.legalForm === 'COMPANY' && input.siren) {
      const company = await this.registry.lookupCompany(input.siren);

      if (!company) {
        // Registre injoignable ou SIREN inconnu : on n'a pas de quoi trancher,
        // donc on alerte sans rejeter. Le modérateur reprend la main.
        add('COMPANY_REGISTRY', 'Immatriculation', 'WARN',
          "Aucune correspondance dans l'annuaire des entreprises, ou registre indisponible.");
      } else {
        add('REGISTRY_NAME', 'Dénomination au registre', 'PASS', company.name);

        if (company.administrativeState === 'A') {
          add('REGISTRY_STATE', 'État administratif', 'PASS', 'Établissement actif');
        } else {
          add('REGISTRY_STATE', 'État administratif', 'FAIL',
            'Établissement cessé au registre du commerce.');
        }

        if (namesMatch(input.declaredName, company.name)) {
          add('NAME_COHERENCE', 'Concordance des noms', 'PASS',
            `« ${input.declaredName} » concorde avec « ${company.name} ».`);
        } else {
          add('NAME_COHERENCE', 'Concordance des noms', 'FAIL',
            `Le nom déclaré « ${input.declaredName} » ne correspond pas au registre « ${company.name} ».`);
        }

        const naf = company.activityCode ?? '';
        if (HEALTH_ACTIVITY_PREFIXES.some((prefix) => naf.startsWith(prefix))) {
          add('ACTIVITY_CODE', "Secteur d'activité", 'PASS', `Code NAF ${naf}`);
        } else {
          add('ACTIVITY_CODE', "Secteur d'activité", 'WARN',
            `Code NAF ${naf || 'inconnu'} : hors santé et action sociale.`);
        }
      }
    }

    // Profession hors répertoire : aucun automate ne peut trancher, on exige
    // une pièce et on la fait lire.
    if (requiresManualCredential(input.specialization)) {
      add('HEALTH_REGISTER', 'Répertoire des professionnels de santé', 'SKIPPED',
        `${SPECIALIZATION_LABELS[input.specialization]} relève du travail social : cette profession ne figure pas au répertoire national.`);

      if (credentialCount > 0) {
        add('MANUAL_CREDENTIAL', 'Pièce justificative', 'PASS',
          `${credentialCount} pièce(s) déposée(s), à examiner par un modérateur.`);
      } else {
        add('MANUAL_CREDENTIAL', 'Pièce justificative', 'FAIL',
          'Un diplôme ou une attestation doit être joint pour cette profession.');
      }
      return checks;
    }

    const healthId = input.rppsNumber ?? input.adeliNumber;
    if (healthId) {
      const professional = await this.prisma.healthProfessional.findUnique({
        where: { identifier: healthId },
      });

      if (!professional) {
        const populated = await this.prisma.healthProfessional.count();
        if (populated === 0) {
          add('HEALTH_REGISTER', 'Répertoire des professionnels de santé', 'SKIPPED',
            "Référentiel non chargé sur ce serveur — contrôle impossible, à instruire manuellement.");
        } else {
          add('HEALTH_REGISTER', 'Répertoire des professionnels de santé', 'FAIL',
            `Le numéro ${healthId} ne figure pas au répertoire national.`);
        }
      } else {
        const official = [professional.firstName, professional.lastName].filter(Boolean).join(' ');
        add('HEALTH_REGISTER', 'Répertoire des professionnels de santé', 'PASS',
          `${official} — ${professional.professionLabel}`);

        if (namesMatch(input.declaredName, official)) {
          add('HEALTH_NAME', 'Concordance avec le répertoire', 'PASS',
            `« ${input.declaredName} » concorde avec « ${official} ».`);
        } else {
          add('HEALTH_NAME', 'Concordance avec le répertoire', 'FAIL',
            `Le nom déclaré ne correspond pas à l'inscrit sous ce numéro (${official}).`);
        }
      }
    }

    return checks;
  }

  private summarise(checks: VerificationCheck[]): string {
    return checks
      .filter((check) => check.outcome === 'FAIL')
      .map((check) => check.detail)
      .join(' ');
  }

  // ── Pièces justificatives ──────────────────────────────────────────────────

  /** Autorisation de dépôt, valable dix minutes. */
  async requestCredentialUpload(
    userId: string,
    input: { filename: string; contentType: string; sizeBytes: number },
  ): Promise<{ uploadUrl: string; storageKey: string; expiresInSeconds: number }> {
    const verification = await this.prisma.professionalVerification.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!verification) {
      throw ApiException.validation('Déposez d’abord votre dossier de vérification.');
    }

    const storageKey = `staging/credentials/${verification.id}/${this.storage
      .buildKey(verification.id, input.filename)
      .split('/')
      .pop()}`;
    const uploadUrl = await this.storage.presignUpload(storageKey, input.contentType, 600);
    return { uploadUrl, storageKey, expiresInSeconds: 600 };
  }

  /** Confirmation : la pièce est chiffrée puis rangée, et le dossier réévalué. */
  async confirmCredential(
    userId: string,
    input: {
      storageKey: string;
      filename: string;
      contentType: string;
      sizeBytes: number;
      kind: 'DIPLOMA' | 'REGISTRATION_CERTIFICATE' | 'INSURANCE' | 'OTHER';
    },
  ): Promise<VerificationDto> {
    const verification = await this.prisma.professionalVerification.findUnique({
      where: { userId },
    });
    if (!verification) throw ApiException.notFound('Aucun dossier de vérification');

    if (!input.storageKey.startsWith(`staging/credentials/${verification.id}/`)) {
      throw ApiException.validation('Référence de fichier invalide');
    }

    let plaintext: Buffer;
    try {
      plaintext = await this.storage.getObject(input.storageKey);
    } catch {
      throw ApiException.validation("Le fichier n'a pas été reçu. Reprenez le dépôt.");
    }
    if (plaintext.byteLength !== input.sizeBytes) {
      await this.storage.remove(input.storageKey).catch(() => undefined);
      throw ApiException.validation('Le fichier reçu ne correspond pas à la déclaration.');
    }

    const sealed = this.crypto.seal(plaintext);
    const sealedKey = this.storage.toSealedKey(input.storageKey);
    await this.storage.putObject(sealedKey, sealed.ciphertext, 'application/octet-stream');
    await this.storage.remove(input.storageKey).catch(() => undefined);

    await this.prisma.verificationDocument.create({
      data: {
        verificationId: verification.id,
        filename: input.filename,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        storageKey: sealedKey,
        kind: input.kind,
        encrypted: true,
        kemCiphertext: new Uint8Array(sealed.kemCiphertext),
        encryptionIv: new Uint8Array(sealed.iv),
        encryptionTag: new Uint8Array(sealed.authTag),
        keyId: sealed.keyId,
      },
    });

    // Une pièce déposée peut débloquer un dossier refusé faute de justificatif :
    // on rejoue les contrôles plutôt que de laisser le praticien coincé.
    const refreshed = await this.prisma.professionalVerification.findUniqueOrThrow({
      where: { userId },
    });
    if (refreshed.specialization && requiresManualCredential(refreshed.specialization)) {
      const updated = await this.prisma.professionalVerification.update({
        where: { userId },
        data: { status: 'PROVISIONAL', rejectionReason: null, checkedAt: new Date() },
      });
      return this.toDto(updated);
    }

    return this.toDto(refreshed);
  }

  async listCredentials(verificationId: string) {
    return this.prisma.verificationDocument.findMany({
      where: { verificationId, deletedAt: null },
      select: { id: true, filename: true, kind: true, sizeBytes: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Lecture par le modérateur : ce sont des pièces d'identité professionnelle. */
  async credentialContent(documentId: string) {
    const document = await this.prisma.verificationDocument.findFirst({
      where: { id: documentId, deletedAt: null },
    });
    if (!document) throw ApiException.notFound('Pièce introuvable');

    const stored = await this.storage.getObject(document.storageKey);
    const content =
      document.encrypted && document.kemCiphertext && document.encryptionIv && document.encryptionTag
        ? this.crypto.open({
            ciphertext: stored,
            kemCiphertext: Buffer.from(document.kemCiphertext),
            iv: Buffer.from(document.encryptionIv),
            authTag: Buffer.from(document.encryptionTag),
          })
        : stored;

    return { content, filename: document.filename, contentType: document.contentType };
  }

  // ── Décision humaine ───────────────────────────────────────────────────────

  async decide(
    userId: string,
    moderatorId: string,
    input: VerificationDecisionInput,
  ): Promise<VerificationDto> {
    const existing = await this.prisma.professionalVerification.findUnique({ where: { userId } });
    if (!existing) throw ApiException.notFound('Aucun dossier de vérification');

    if (input.approve && existing.status === 'REJECTED') {
      throw ApiException.validation(
        'Ce dossier a été écarté par les contrôles automatiques : demandez de nouvelles pièces.',
      );
    }

    const row = await this.prisma.professionalVerification.update({
      where: { userId },
      data: {
        status: input.approve ? 'APPROVED' : 'REJECTED',
        reviewedById: moderatorId,
        reviewedAt: new Date(),
        rejectionReason: input.approve ? null : (input.reason ?? 'Dossier refusé après examen.'),
      },
    });

    // Refuser un praticien retire ses fiches de l'annuaire : les laisser en
    // ligne viderait la décision de son sens.
    if (!input.approve) {
      await this.prisma.specialist.updateMany({
        where: { ownerId: userId, status: 'ACTIVE' },
        data: { status: 'SUSPENDED' },
      });
    }

    await this.notifications.notify(
      input.approve
        ? {
            userId,
            kind: 'VERIFICATION_APPROVED',
            title: 'Votre qualification est vérifiée',
            body: 'Votre dossier est validé : votre fiche peut être publiée dans l’annuaire.',
          }
        : {
            userId,
            kind: 'VERIFICATION_REJECTED',
            title: 'Dossier de vérification refusé',
            body: `Votre dossier n’a pas été retenu. Motif : ${row.rejectionReason ?? 'non précisé'}.`,
          },
    );

    return this.toDto(row);
  }

  async queue() {
    return this.prisma.professionalVerification.findMany({
      where: { status: 'PROVISIONAL' },
      include: { user: { select: { id: true, email: true, displayName: true } } },
      orderBy: { checkedAt: 'asc' },
    });
  }

  /** Une fiche ne peut être publiée que si son propriétaire est vérifié. */
  async isApproved(userId: string): Promise<boolean> {
    const row = await this.prisma.professionalVerification.findUnique({
      where: { userId },
      select: { status: true },
    });
    return row?.status === 'APPROVED';
  }

  private toDto(row: Prisma.ProfessionalVerificationGetPayload<object>): VerificationDto {
    return {
      id: row.id,
      status: row.status,
      legalForm: row.legalForm,
      declaredName: row.declaredName,
      siren: row.siren,
      rppsNumber: row.rppsNumber,
      adeliNumber: row.adeliNumber,
      checks: (row.checks as unknown as VerificationCheck[]) ?? [],
      rejectionReason: row.rejectionReason,
      // Le praticien construit sa fiche dès le feu vert de l'automate ; elle
      // n'apparaît que lorsqu'un modérateur l'a validée.
      canEditProfile: row.status === 'PROVISIONAL' || row.status === 'APPROVED',
      canBePublished: row.status === 'APPROVED',
      checkedAt: row.checkedAt?.toISOString() ?? null,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
