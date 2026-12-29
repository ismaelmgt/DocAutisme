import { Injectable } from '@nestjs/common';
import type { Role } from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';

/**
 * Qui peut voir des coordonnées et réserver.
 *
 * Un parent inscrit parcourt tout l'annuaire : recherche, fiches, avis,
 * méthodes, disponibilités. Deux gestes seulement demandent un droit — lire un
 * téléphone, et prendre rendez-vous. Le reste de l'application ne se ferme
 * jamais : une famille qui cherche de l'aide doit pouvoir regarder.
 *
 * Le droit se lit dans `ContactUnlock`, que l'encaissement écrira demain et que
 * le staff écrit aujourd'hui. Un praticien et un administrateur ne sont jamais
 * concernés : ils ne sont pas les clients de cette barrière.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async maySeeContact(
    specialistId: string,
    viewer?: { id: string; role: Role },
  ): Promise<boolean> {
    if (!viewer) return false;

    // L'administration voit tout : elle modère les fiches et dépanne les comptes.
    if (viewer.role === 'ADMIN') return true;

    // Un praticien n'est pas client de l'annuaire : il n'a pas à lire les
    // coordonnées de ses confrères, pas plus qu'un visiteur. Il voit en
    // revanche les siennes, sur sa propre fiche — les lui masquer n'aurait
    // aucun sens et laisserait croire à une anomalie.
    if (viewer.role === 'PRO') {
      const sienne = await this.prisma.specialist.findFirst({
        where: { id: specialistId, ownerId: viewer.id },
        select: { id: true },
      });
      return sienne !== null;
    }

    const now = new Date();
    const found = await this.prisma.contactUnlock.findFirst({
      where: {
        userId: viewer.id,
        OR: [
          // Abonnement : tous les praticiens, tant qu'il court.
          { scope: 'ALL', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          // Achat unique : ce praticien, sans échéance.
          { scope: 'SPECIALIST', specialistId },
        ],
      },
      select: { id: true },
    });
    return found !== null;
  }

  /** Même droit pour réserver : voir le praticien et le rencontrer vont ensemble. */
  async assertMayBook(
    specialistId: string,
    viewer: { id: string; role: Role },
  ): Promise<void> {
    if (await this.maySeeContact(specialistId, viewer)) return;
    throw ApiException.contactLocked(
      'Débloquez ce praticien pour prendre rendez-vous.',
    );
  }

  /**
   * Accorde un droit. Écrit par le staff aujourd'hui, par l'encaissement
   * demain : une seule table, donc une seule vérité sur qui a payé.
   */
  async grant(input: {
    userId: string;
    scope: 'SPECIALIST' | 'ALL';
    specialistId?: string;
    expiresAt?: Date;
    source?: string;
  }): Promise<{ id: string }> {
    if (input.scope === 'SPECIALIST' && !input.specialistId) {
      throw ApiException.validation('Un déblocage à l’unité vise un praticien.', {
        specialistId: ['Praticien requis'],
      });
    }

    const data = {
      userId: input.userId,
      scope: input.scope,
      specialistId: input.scope === 'SPECIALIST' ? (input.specialistId ?? null) : null,
      expiresAt: input.expiresAt ?? null,
      source: input.source ?? 'staff',
    };

    if (input.scope === 'SPECIALIST') {
      // Redébloquer le même praticien ne crée pas de doublon.
      const existing = await this.prisma.contactUnlock.findFirst({
        where: { userId: input.userId, specialistId: input.specialistId },
        select: { id: true },
      });
      if (existing) return existing;
    }

    return this.prisma.contactUnlock.create({ data, select: { id: true } });
  }

  /** Ce que l'application affiche au parent : son droit en cours, s'il existe. */
  async statusFor(userId: string): Promise<{
    subscribed: boolean;
    subscriptionEndsAt: string | null;
    unlockedSpecialistIds: string[];
  }> {
    const now = new Date();
    const rows = await this.prisma.contactUnlock.findMany({
      where: { userId },
      select: { scope: true, specialistId: true, expiresAt: true },
    });

    const subscription = rows.find(
      (row) => row.scope === 'ALL' && (row.expiresAt === null || row.expiresAt > now),
    );
    return {
      subscribed: subscription !== undefined,
      subscriptionEndsAt: subscription?.expiresAt?.toISOString() ?? null,
      unlockedSpecialistIds: rows
        .filter((row) => row.scope === 'SPECIALIST' && row.specialistId !== null)
        .map((row) => row.specialistId as string),
    };
  }
}
