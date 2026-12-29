import { Injectable } from '@nestjs/common';
import type { BannedWordInput, ModerationActionInput } from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';

@Injectable()
export class ModerationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Contrôle des mots proscrits. Le prototype ne vérifiait qu'à la création :
   * ici la même fonction est appelée à la création ET à l'édition, sur tous les
   * champs libres, pour qu'on ne puisse pas publier propre puis modifier sale.
   */
  async assertNoBannedWord(...texts: (string | null | undefined)[]): Promise<void> {
    const haystack = texts.filter(Boolean).join(' ').toLowerCase();
    if (!haystack) return;

    const banned = await this.prisma.bannedWord.findMany({ select: { word: true } });
    const hit = banned.find((entry) => haystack.includes(entry.word));
    if (hit) throw ApiException.bannedWord(hit.word);
  }

  async listBannedWords() {
    return this.prisma.bannedWord.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async addBannedWord(input: BannedWordInput, actorId: string) {
    const existing = await this.prisma.bannedWord.findUnique({ where: { word: input.word } });
    if (existing) {
      throw ApiException.validation('Ce mot est déjà dans la liste noire.');
    }
    return this.prisma.bannedWord.create({ data: { word: input.word, addedById: actorId } });
  }

  async removeBannedWord(id: string): Promise<void> {
    await this.prisma.bannedWord.deleteMany({ where: { id } });
  }

  /** Liste des fiches à instruire : c'est la file d'attente de la modération. */
  async listPendingSpecialists() {
    return this.prisma.specialist.findMany({
      where: { status: 'PENDING', deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: { owner: { select: { id: true, email: true, displayName: true } } },
    });
  }

  async approve(specialistId: string, actorId: string) {
    const specialist = await this.prisma.specialist.update({
      where: { id: specialistId },
      data: { status: 'ACTIVE' },
    });
    await this.prisma.moderationLog.create({
      data: { specialistId, actorId, action: 'APPROVED' },
    });
    return specialist;
  }

  /**
   * Retrait d'une fiche. Le motif est obligatoire et journalisé : il devra être
   * notifié à l'auteur (email/push), ce que le prototype affichait seulement
   * dans un toast à l'admin lui-même.
   */
  async remove(specialistId: string, actorId: string, input: ModerationActionInput) {
    const specialist = await this.prisma.specialist.update({
      where: { id: specialistId },
      data: { status: 'REMOVED', deletedAt: new Date() },
    });
    await this.prisma.moderationLog.create({
      data: {
        specialistId,
        actorId,
        action: 'REMOVED',
        reason: input.reason,
        ...(input.note ? { note: input.note } : {}),
      },
    });
    return specialist;
  }

  async suspend(specialistId: string, actorId: string, input: ModerationActionInput) {
    const specialist = await this.prisma.specialist.update({
      where: { id: specialistId },
      data: { status: 'SUSPENDED' },
    });
    await this.prisma.moderationLog.create({
      data: {
        specialistId,
        actorId,
        action: 'SUSPENDED',
        reason: input.reason,
        ...(input.note ? { note: input.note } : {}),
      },
    });
    return specialist;
  }
}
