import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';
import { SmsService } from './sms.service';

const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
/** Délai minimal entre deux envois, pour ne pas servir de robot à SMS. */
const RESEND_COOLDOWN_SECONDS = 60;

@Injectable()
export class PhoneVerificationService {
  private readonly logger = new Logger(PhoneVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
  ) {}

  /**
   * Émet un code à six chiffres et l'envoie par SMS.
   *
   * Le code est tiré avec `randomInt`, qui puise dans le générateur
   * cryptographique : un `Math.random()` serait prédictible, donc inutile.
   */
  async sendCode(userId: string, phone: string): Promise<{ expiresInSeconds: number }> {
    const recent = await this.prisma.phoneCode.findFirst({
      where: { userId, createdAt: { gt: new Date(Date.now() - RESEND_COOLDOWN_SECONDS * 1000) } },
      orderBy: { createdAt: 'desc' },
    });
    if (recent) {
      const wait = Math.ceil(
        (recent.createdAt.getTime() + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000,
      );
      throw ApiException.validation(`Patientez ${wait} secondes avant un nouvel envoi.`);
    }

    // Les codes précédents sont brûlés : un seul code vivant à la fois.
    await this.prisma.phoneCode.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: new Date() },
    });

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.phoneCode.create({
      data: {
        userId,
        phone,
        codeHash: this.hash(code),
        expiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60_000),
      },
    });

    await this.sms.send(
      phone,
      `Doc Autiste : votre code de vérification est ${code}. Il expire dans ${CODE_TTL_MINUTES} minutes.`,
    );

    return { expiresInSeconds: CODE_TTL_MINUTES * 60 };
  }

  /** Vérifie le code et marque le numéro comme confirmé. */
  async verify(userId: string, code: string): Promise<{ verified: true }> {
    const pending = await this.prisma.phoneCode.findFirst({
      where: { userId, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!pending) throw ApiException.validation('Aucun code en attente. Demandez-en un nouveau.');
    if (pending.expiresAt < new Date()) {
      throw ApiException.validation('Ce code a expiré. Demandez-en un nouveau.');
    }
    if (pending.attempts >= MAX_ATTEMPTS) {
      // Le code est brûlé : sans cela, six chiffres tombent par force brute.
      await this.prisma.phoneCode.update({
        where: { id: pending.id },
        data: { consumedAt: new Date() },
      });
      throw ApiException.validation('Trop de tentatives. Demandez un nouveau code.');
    }

    if (pending.codeHash !== this.hash(code)) {
      await this.prisma.phoneCode.update({
        where: { id: pending.id },
        data: { attempts: { increment: 1 } },
      });
      throw ApiException.validation('Code incorrect.');
    }

    await this.prisma.$transaction([
      this.prisma.phoneCode.update({
        where: { id: pending.id },
        data: { consumedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: { phone: pending.phone, phoneVerifiedAt: new Date() },
      }),
    ]);

    return { verified: true };
  }

  async isVerified(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phoneVerifiedAt: true },
    });
    return user?.phoneVerifiedAt !== null && user?.phoneVerifiedAt !== undefined;
  }

  private hash(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }
}
